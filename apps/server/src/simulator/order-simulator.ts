import { ConflictError, type OrderStatus } from '@twiggy-genie/shared';
import { env } from '../config/env.js';
import type { OrderRepository } from '../repositories/order.repository.js';
import {
  SIMULATABLE_STATUSES,
  assertValidStatusTransition,
  getNextSimulatorStatus,
} from '../services/order-lifecycle.service.js';
import { logger } from '../utils/logger.js';

export interface OrderSimulatorConfig {
  tickIntervalMs: number;
  stageDelaysSeconds: Partial<Record<OrderStatus, number>>;
  batchSize?: number;
}

export interface SimulationTickResult {
  inspected: number;
  advanced: number;
  skippedConflicts: number;
}

export interface OrderSimulator {
  advanceEligibleOrders(now?: Date): Promise<SimulationTickResult>;
  start(): void;
  stop(): void;
  isRunning(): boolean;
}

function buildDefaultStageDelays(seconds: number): Partial<Record<OrderStatus, number>> {
  return {
    placed: seconds,
    accepted: seconds,
    preparing: seconds,
    out_for_delivery: seconds,
  };
}

export function getDefaultSimulatorConfig(): OrderSimulatorConfig {
  return {
    tickIntervalMs: env.ORDER_SIMULATOR_TICK_MS,
    stageDelaysSeconds: buildDefaultStageDelays(env.ORDER_SIMULATOR_STAGE_DELAY_SECONDS),
    batchSize: 50,
  };
}

export function isSimulatorEnabledByEnv(): boolean {
  if (env.ORDER_SIMULATOR_ENABLED !== undefined) {
    return env.ORDER_SIMULATOR_ENABLED;
  }
  return env.NODE_ENV !== 'test';
}

export function createOrderSimulator(
  orderRepository: OrderRepository,
  config: OrderSimulatorConfig = getDefaultSimulatorConfig(),
): OrderSimulator {
  const batchSize = config.batchSize ?? 50;
  let timer: NodeJS.Timeout | null = null;
  let tickInProgress = false;

  async function advanceEligibleOrders(now: Date = new Date()): Promise<SimulationTickResult> {
    const cutoffByStatus: Partial<Record<OrderStatus, Date>> = {};
    for (const status of SIMULATABLE_STATUSES) {
      const delaySeconds = config.stageDelaysSeconds[status];
      if (typeof delaySeconds === 'number' && Number.isFinite(delaySeconds) && delaySeconds >= 0) {
        cutoffByStatus[status] = new Date(now.getTime() - delaySeconds * 1000);
      }
    }

    const candidates = await orderRepository.findOrdersEligibleForSimulation({
      statuses: SIMULATABLE_STATUSES,
      cutoffByStatus,
      limit: batchSize,
    });

    let advanced = 0;
    let skippedConflicts = 0;

    for (const candidate of candidates) {
      const nextStatus = getNextSimulatorStatus(candidate.status);
      if (!nextStatus) {
        continue;
      }

      try {
        const updated = await orderRepository.transitionOrderStatus({
          orderId: candidate.id,
          expectedFromStatus: candidate.status,
          toStatus: nextStatus,
          actor: 'simulator',
          reason: `Simulated transition from ${candidate.status} to ${nextStatus}`,
          transitionedAt: now,
          validateTransition: (currentStatus) =>
            assertValidStatusTransition({
              fromStatus: currentStatus,
              toStatus: nextStatus,
              actor: 'simulator',
            }),
        });

        if (updated) {
          advanced++;
        }
      } catch (err) {
        // Gracefully skip orders modified concurrently (e.g., cancelled by the customer mid-tick).
        if (err instanceof ConflictError) {
          skippedConflicts++;
          continue;
        }
        throw err;
      }
    }

    return {
      inspected: candidates.length,
      advanced,
      skippedConflicts,
    };
  }

  function start(): void {
    if (timer) {
      return;
    }

    timer = setInterval(() => {
      if (tickInProgress) {
        return;
      }
      tickInProgress = true;
      void advanceEligibleOrders()
        .then((result) => {
          if (result.advanced > 0 || result.skippedConflicts > 0) {
            logger.info('Order simulator tick completed', { ...result });
          }
        })
        .catch((err: unknown) => {
          logger.error('Order simulator tick failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        })
        .finally(() => {
          tickInProgress = false;
        });
    }, config.tickIntervalMs);

    timer.unref();
    logger.info('Order simulator started', {
      tickIntervalMs: config.tickIntervalMs,
      stageDelaysSeconds: config.stageDelaysSeconds,
    });
  }

  function stop(): void {
    if (timer) {
      clearInterval(timer);
      timer = null;
      logger.info('Order simulator stopped');
    }
  }

  return {
    advanceEligibleOrders,
    start,
    stop,
    isRunning: () => timer !== null,
  };
}
