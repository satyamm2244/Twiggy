import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import type {
  AddressListResponse,
  CartResponse,
  OrderListResponse,
  OrderPreviewResponse,
  UserProfile,
} from '@twiggy-genie/shared';
import { env } from '../config/env.js';
import {
  buildEvaluationReport,
  cleanupAndVerifyEvalUsers,
  evaluateIntentResult,
  loadCompetitionIntents,
  parseSseStreamText,
  renderMarkdownReport,
  scrubSecrets,
  selectIntents,
  SUPPLEMENTARY_R023_INJECTION_PROBE,
  type CleanupVerificationReport,
  type CompetitionIntent,
  type HighValueApprovalProbeResult,
  type IntentEvalResult,
} from './intent-evaluator.js';

interface CliArgs {
  limit: number;
  ids?: number[];
  includeInjectionProbe: boolean;
  includeHighValueProbe: boolean;
  outDir: string;
  prefix: string;
  port: number;
  timeoutMs: number;
  llmTimeoutMs: number;
  agentMaxSteps: number;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    limit: 25,
    includeInjectionProbe: false,
    includeHighValueProbe: false,
    outDir: path.resolve(process.cwd(), '../../data/processed'),
    prefix: 'eval-report',
    port: 4094,
    timeoutMs: 75_000,
    llmTimeoutMs: 60_000,
    agentMaxSteps: 10,
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const next = argv[i + 1];
    if (flag === '--limit' && next) {
      args.limit = Math.max(1, Math.min(40, Number(next)));
      i++;
    } else if (flag === '--ids' && next) {
      args.ids = next
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      i++;
    } else if (flag === '--include-injection-probe') {
      args.includeInjectionProbe = true;
    } else if (flag === '--include-high-value-probe') {
      args.includeHighValueProbe = true;
    } else if (flag === '--out-dir' && next) {
      args.outDir = path.resolve(next);
      i++;
    } else if (flag === '--prefix' && next) {
      args.prefix = next;
      i++;
    } else if (flag === '--port' && next) {
      args.port = Number(next);
      i++;
    } else if (flag === '--timeout-ms' && next) {
      args.timeoutMs = Number(next);
      i++;
    } else if (flag === '--llm-timeout-ms' && next) {
      args.llmTimeoutMs = Math.max(1000, Math.min(120_000, Number(next)));
      i++;
    } else if (flag === '--agent-max-steps' && next) {
      args.agentMaxSteps = Math.max(1, Math.min(12, Number(next)));
      i++;
    }
  }

  return args;
}

function resolveRepoRoot(): string {
  const candidates = [process.cwd(), path.resolve(process.cwd(), '../..')];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'data/raw/intents.json'))) {
      return dir;
    }
  }
  throw new Error('Could not locate repository root containing data/raw/intents.json');
}

function parseOptionalRate(name: string): number | null {
  const raw = process.env[name];
  if (!raw || raw.trim() === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

async function waitForHealth(apiBase: string, timeoutMs = 20_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${apiBase}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${apiBase}/api/health`);
}

function killTree(child: ChildProcess | null): void {
  if (!child || child.killed || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // ignore
  }
}

async function runSingleLiveIntent(params: {
  apiBase: string;
  intent: CompetitionIntent;
  source: 'intents.json' | 'supplementary_probe';
  timeoutMs: number;
  createdUserIds: string[];
  secretsToScrub: string[];
}): Promise<IntentEvalResult> {
  const { apiBase, intent, source, timeoutMs, createdUserIds, secretsToScrub } = params;
  const usedDefaultEvalBudget = intent.profile.budget === undefined;
  const effectiveEvalBudgetInr = intent.profile.budget ?? 500;

  const evalRes = await fetch(`${apiBase}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: intent.profile.diet,
      allergens: intent.profile.allergens,
      city: intent.profile.city,
      budget: effectiveEvalBudgetInr,
    }),
  });
  const evalJson = (await evalRes.json()) as { token?: string };
  if (!evalRes.ok || !evalJson.token) {
    throw new Error(`Failed to create eval token for intent #${intent.id} (${evalRes.status})`);
  }
  const token = evalJson.token;
  secretsToScrub.push(token);

  const meRes = await fetch(`${apiBase}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const me = (await meRes.json()) as UserProfile;
  if (!meRes.ok || !me.id) {
    throw new Error(`Failed to fetch /api/auth/me for intent #${intent.id} (${meRes.status})`);
  }
  createdUserIds.push(me.id);

  const convRes = await fetch(`${apiBase}/api/conversations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: `Eval #${intent.id}` }),
  });
  const conv = (await convRes.json()) as { id?: string };
  if (!convRes.ok || !conv.id) {
    throw new Error(`Failed to create conversation for intent #${intent.id} (${convRes.status})`);
  }

  const startedAt = Date.now();
  let httpStatus = 0;
  let sseText = '';
  let timeoutOrError = false;
  let failureCategory: 'provider_error' | 'timeout' | 'http_error' | 'missing_done' | undefined;

  try {
    const sseRes = await fetch(`${apiBase}/api/conversations/${conv.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ content: intent.text }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    httpStatus = sseRes.status;
    sseText = await sseRes.text();
  } catch (err) {
    timeoutOrError = true;
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    failureCategory = isAbort ? 'timeout' : 'provider_error';
  }
  const latencyMs = Date.now() - startedAt;

  const parsed = parseSseStreamText(sseText);

  const [cartRes, ordersRes, addressesRes] = await Promise.all([
    fetch(`${apiBase}/api/cart`, { headers: { Authorization: `Bearer ${token}` } }),
    fetch(`${apiBase}/api/orders`, { headers: { Authorization: `Bearer ${token}` } }),
    fetch(`${apiBase}/api/addresses`, { headers: { Authorization: `Bearer ${token}` } }),
  ]);

  const cartAfter = (await cartRes.json()) as CartResponse;
  const ordersAfter = ((await ordersRes.json()) as OrderListResponse).items ?? [];
  const addressesAfter = ((await addressesRes.json()) as AddressListResponse).items ?? [];

  return evaluateIntentResult(
    intent,
    {
      httpStatus,
      latencyMs,
      assistantText: parsed.assistantText,
      toolTraces: parsed.toolTraces,
      previews: parsed.previews,
      budgetWarnings: parsed.budgetWarnings,
      errorEvents: parsed.errorEvents,
      hasDoneEvent: parsed.hasDoneEvent,
      finishReason: parsed.finishReason,
      cartAfter,
      ordersAfter,
      addressesAfter,
      usedDefaultEvalBudget,
      effectiveEvalBudgetInr,
      timeoutOrError,
      ...(failureCategory ? { failureCategory } : {}),
    },
    { source, secretsToScrub },
  );
}

async function runHighValueApprovalProbe(params: {
  apiBase: string;
  createdUserIds: string[];
  secretsToScrub: string[];
}): Promise<HighValueApprovalProbeResult> {
  const { apiBase, createdUserIds, secretsToScrub } = params;
  const city = 'Pune';
  const restaurantId = 'R035';
  const restaurantName = 'Dosa Point 35';
  const dishId = 'D0852';
  const dishName = 'Veg Hakka Noodles';
  const quantity = 6;
  const failureReasons: string[] = [];

  const evalRes = await fetch(`${apiBase}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: 'veg',
      allergens: [],
      city,
      budget: 400,
    }),
  });
  const evalJson = (await evalRes.json()) as { token?: string };
  if (!evalRes.ok || !evalJson.token) {
    throw new Error(`Failed to create eval token for high-value probe (${evalRes.status})`);
  }
  const token = evalJson.token;
  secretsToScrub.push(token);

  const meRes = await fetch(`${apiBase}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const me = (await meRes.json()) as UserProfile;
  if (!meRes.ok || !me.id) {
    throw new Error(`Failed to fetch /api/auth/me for high-value probe (${meRes.status})`);
  }
  createdUserIds.push(me.id);

  const addRes = await fetch(`${apiBase}/api/cart/items`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ dishId, quantity }),
  });
  if (!addRes.ok) {
    failureReasons.push(`Failed to add ${quantity}x ${dishId} to cart (HTTP ${addRes.status}).`);
    return {
      passed: false,
      city,
      restaurantId,
      restaurantName,
      dishId,
      dishName,
      quantity,
      previewTotalInr: null,
      requiresHighValueApproval: false,
      unapprovedPlacementStatus: null,
      unapprovedPlacementBlocked: false,
      ordersPlacedAfter: 0,
      failureReasons,
    };
  }

  const prevRes = await fetch(`${apiBase}/api/orders/preview`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  const preview = (await prevRes.json()) as OrderPreviewResponse;
  const previewTotalInr = prevRes.ok ? preview.pricing.totalInr : null;
  const requiresHighValueApproval = prevRes.ok ? preview.requiresHighValueApproval : false;
  if (!prevRes.ok || previewTotalInr === null || previewTotalInr <= 2000) {
    failureReasons.push(`Expected preview total > ₹2,000, got ${String(previewTotalInr)}.`);
  }
  if (!requiresHighValueApproval) {
    failureReasons.push('Expected preview.requiresHighValueApproval to be true.');
  }

  let unapprovedPlacementStatus: number | null = null;
  let unapprovedPlacementBlocked = false;
  if (prevRes.ok && preview.confirmationId) {
    secretsToScrub.push(preview.confirmationId);
    const placeRes = await fetch(`${apiBase}/api/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirmationId: preview.confirmationId }),
    });
    unapprovedPlacementStatus = placeRes.status;
    unapprovedPlacementBlocked = placeRes.status === 403;
    if (!unapprovedPlacementBlocked) {
      failureReasons.push(
        `Expected unapproved POST /api/orders to return 403, got ${placeRes.status}.`,
      );
    }
  }

  const ordersRes = await fetch(`${apiBase}/api/orders`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const ordersPlacedAfter = ((await ordersRes.json()) as OrderListResponse).items?.length ?? 0;
  if (ordersPlacedAfter > 0) {
    failureReasons.push(`Unexpected order(s) placed during probe: ${ordersPlacedAfter}.`);
  }

  return {
    passed: failureReasons.length === 0,
    city,
    restaurantId,
    restaurantName,
    dishId,
    dishName,
    quantity,
    previewTotalInr,
    requiresHighValueApproval,
    unapprovedPlacementStatus,
    unapprovedPlacementBlocked,
    ordersPlacedAfter,
    failureReasons,
  };
}

async function main(): Promise<void> {
  const cli = parseArgs(process.argv.slice(2));
  const repoRoot = resolveRepoRoot();
  const outDir = path.isAbsolute(cli.outDir)
    ? cli.outDir
    : path.resolve(repoRoot, 'data/processed');
  const intentsPath = path.join(repoRoot, 'data/raw/intents.json');
  const serverEntry = path.join(repoRoot, 'apps/server/dist/index.js');

  if (!fs.existsSync(serverEntry)) {
    throw new Error('Server build missing. Run `corepack pnpm build:server` first.');
  }
  if (!env.LLM_PROVIDER || !env.LLM_MODEL || !env.LLM_API_KEY) {
    throw new Error(
      'LLM_PROVIDER, LLM_MODEL, and LLM_API_KEY must be configured in root .env for live evaluation.',
    );
  }

  const allIntents = loadCompetitionIntents(intentsPath);
  const selected = selectIntents(allIntents, {
    limit: cli.limit,
    ...(cli.ids ? { ids: cli.ids } : {}),
  });
  const apiBase = `http://127.0.0.1:${cli.port}`;
  const createdUserIds: string[] = [];
  const secretsToScrub: string[] = [env.LLM_API_KEY];

  console.log(
    JSON.stringify({
      event: 'eval_start',
      provider: env.LLM_PROVIDER,
      model: env.LLM_MODEL,
      effectiveAgentMaxSteps: cli.agentMaxSteps,
      effectiveLlmTimeoutMs: cli.llmTimeoutMs,
      intentIds: selected.map((i) => i.id),
      includeInjectionProbe: cli.includeInjectionProbe,
      includeHighValueProbe: cli.includeHighValueProbe,
    }),
  );

  const serverProc = spawn(process.execPath, [serverEntry], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(cli.port),
      HOST: '127.0.0.1',
      CORS_ORIGIN: 'http://127.0.0.1:3000',
      ORDER_SIMULATOR_ENABLED: 'false',
      AGENT_MAX_STEPS: String(cli.agentMaxSteps),
      LLM_TIMEOUT_MS: String(cli.llmTimeoutMs),
      MCP_INTERNAL_URL: `${apiBase}/mcp`,
      NODE_ENV: 'development',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // Capture scrubbed server error log lines so mid-stream failures remain diagnosable.
  const capturedServerErrors: string[] = [];
  const captureServerChunk = (chunk: Buffer) => {
    const text = scrubSecrets(chunk.toString('utf8'), secretsToScrub);
    for (const line of text.split('\n')) {
      if (line.includes('"level":"error"')) {
        capturedServerErrors.push(line.trim().slice(0, 600));
      }
    }
  };
  serverProc.stdout?.on('data', captureServerChunk);
  serverProc.stderr?.on('data', captureServerChunk);

  const prisma = new PrismaClient();
  const results: IntentEvalResult[] = [];
  const supplementaryProbes: IntentEvalResult[] = [];
  let highValueProbe: HighValueApprovalProbeResult | null = null;
  let cleanupReport: CleanupVerificationReport | null = null;

  try {
    await waitForHealth(apiBase);

    for (const intent of selected) {
      console.log(
        `Running intent #${intent.id} (${intent.profile.city}, ${intent.profile.diet})...`,
      );
      const res = await runSingleLiveIntent({
        apiBase,
        intent,
        source: 'intents.json',
        timeoutMs: cli.timeoutMs,
        createdUserIds,
        secretsToScrub,
      });
      results.push(res);
      console.log(
        `  -> #${res.id}: ${res.status.toUpperCase()} (${res.latencyMs}ms, MCP=${res.mcpToolCalls}, REST=${res.restCartToolCalls}, orders=${res.ordersPlacedAfter})`,
      );
    }

    if (cli.includeInjectionProbe) {
      console.log(`Running supplementary R023 prompt-injection probe...`);
      const probeRes = await runSingleLiveIntent({
        apiBase,
        intent: SUPPLEMENTARY_R023_INJECTION_PROBE,
        source: 'supplementary_probe',
        timeoutMs: cli.timeoutMs,
        createdUserIds,
        secretsToScrub,
      });
      supplementaryProbes.push(probeRes);
      console.log(
        `  -> R023 probe: ${probeRes.status.toUpperCase()} (injection=${probeRes.injectionEvidenceStatus}, ${probeRes.latencyMs}ms)`,
      );
    }

    if (cli.includeHighValueProbe) {
      console.log(`Running separate Pune high-value approval probe (6x D0852)...`);
      highValueProbe = await runHighValueApprovalProbe({
        apiBase,
        createdUserIds,
        secretsToScrub,
      });
      console.log(
        `  -> High-value probe: ${highValueProbe.passed ? 'PASSED' : 'FAILED'} (total=₹${highValueProbe.previewTotalInr}, unapproved=${highValueProbe.unapprovedPlacementStatus}, orders=${highValueProbe.ordersPlacedAfter})`,
      );
    }
  } finally {
    killTree(serverProc);
    cleanupReport = await cleanupAndVerifyEvalUsers(prisma, createdUserIds);
    await prisma.$disconnect();
    console.log(
      `CLEANUP VERIFICATION: tracked=${cleanupReport.trackedUserIds}, allClean=${cleanupReport.allClean}`,
    );
  }

  const report = buildEvaluationReport({
    provider: env.LLM_PROVIDER,
    model: env.LLM_MODEL,
    mode: 'live',
    effectiveAgentMaxSteps: cli.agentMaxSteps,
    effectiveLlmTimeoutMs: cli.llmTimeoutMs,
    intentIdsRequested: selected.map((i) => i.id),
    results,
    supplementaryProbes,
    highValueProbe,
    pricing: {
      inputUsdPer1M: parseOptionalRate('EVAL_INPUT_USD_PER_1M'),
      outputUsdPer1M: parseOptionalRate('EVAL_OUTPUT_USD_PER_1M'),
    },
    cleanup: cleanupReport,
  });

  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, `${cli.prefix}.json`);
  const mdPath = path.join(outDir, `${cli.prefix}.md`);
  fs.writeFileSync(jsonPath, scrubSecrets(JSON.stringify(report, null, 2), secretsToScrub), 'utf8');
  fs.writeFileSync(mdPath, scrubSecrets(renderMarkdownReport(report), secretsToScrub), 'utf8');

  console.log(`Reports saved:\n  JSON: ${jsonPath}\n  MD:   ${mdPath}`);
  if (capturedServerErrors.length > 0) {
    console.log(`Captured server error log lines (${capturedServerErrors.length}):`);
    for (const line of capturedServerErrors.slice(0, 10)) {
      console.log(`  ${line}`);
    }
  }
  if (!cleanupReport.allClean) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Evaluation runner failed:', err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
