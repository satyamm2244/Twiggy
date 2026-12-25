'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Server,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { ToolTraceEntry } from '@twiggy-genie/shared';
import { Badge } from '@/components/ui/badge';

export type LiveToolActivity =
  | {
      status: 'running';
      callId: string;
      toolName: string;
      source: 'mcp' | 'rest_cart';
      args: Record<string, unknown>;
    }
  | {
      status: 'done';
      trace: ToolTraceEntry;
    };

export function ToolTraceCard({ item }: { item: LiveToolActivity }) {
  const [expanded, setExpanded] = useState(false);

  const isRunning = item.status === 'running';
  const toolName = isRunning ? item.toolName : item.trace.toolName;
  const source = isRunning ? item.source : item.trace.source;
  const ok = isRunning ? true : item.trace.ok;
  const args = isRunning ? item.args : item.trace.args;
  const summary = isRunning ? 'Running…' : item.trace.summary;
  const durationMs = isRunning ? undefined : item.trace.durationMs;

  return (
    <div className="animate-genie-pop overflow-hidden rounded-2xl border-2 border-ink bg-background text-xs neo-shadow-sm">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className={`flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors ${
          source === 'mcp' ? 'hover:bg-blue-soft' : 'hover:bg-peach-soft'
        }`}
      >
        {isRunning ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-ink" />
        ) : ok ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ink" />
        ) : (
          <XCircle className="h-3.5 w-3.5 shrink-0 text-ink" />
        )}

        <Badge
          variant={source === 'mcp' ? 'blueStrong' : 'peach'}
          className="shrink-0 px-2 py-0.5 text-[10px]"
        >
          {source === 'mcp' ? (
            <Wrench className="h-2.5 w-2.5" />
          ) : (
            <Server className="h-2.5 w-2.5" />
          )}
          {source === 'mcp' ? 'MCP' : 'REST Cart'}
        </Badge>

        <span className="truncate font-mono font-bold text-ink">{toolName}</span>
        <span className="ml-auto hidden truncate text-muted-foreground sm:inline">{summary}</span>
        {durationMs !== undefined ? (
          <span className="shrink-0 rounded-full border border-ink bg-oat px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
            {durationMs}ms
          </span>
        ) : null}
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink" />
        )}
      </button>

      <div className="border-t border-ink/15 px-3 py-1.5 text-[11px] font-medium text-muted-foreground sm:hidden">
        {summary}
      </div>

      {expanded ? (
        <div
          className={`border-t-2 border-ink px-3 py-2.5 font-mono text-[11px] text-ink ${
            source === 'mcp' ? 'bg-blue-soft' : 'bg-peach-soft'
          }`}
        >
          <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-ink">
            Arguments ({source === 'mcp' ? 'Streamable HTTP /mcp' : 'Authenticated REST API'})
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xl border border-ink bg-background p-2">
            {JSON.stringify(args, null, 2)}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
