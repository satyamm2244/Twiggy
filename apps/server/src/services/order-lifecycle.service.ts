import { ConflictError, type OrderStatus, type OrderStatusActor } from '@twiggy-genie/shared';

export const SIMULATOR_PROGRESSION: Readonly<Partial<Record<OrderStatus, OrderStatus>>> = {
  placed: 'accepted',
  accepted: 'preparing',
  preparing: 'out_for_delivery',
  out_for_delivery: 'delivered',
};

export const TERMINAL_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  'delivered',
  'cancelled',
]);

export const USER_CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  'placed',
  'accepted',
]);

export const SIMULATABLE_STATUSES: readonly OrderStatus[] = [
  'placed',
  'accepted',
  'preparing',
  'out_for_delivery',
];

export function isTerminalStatus(status: OrderStatus): boolean {
  return TERMINAL_ORDER_STATUSES.has(status);
}

export function canUserCancelOrder(status: OrderStatus): boolean {
  return USER_CANCELLABLE_STATUSES.has(status);
}

export function getNextSimulatorStatus(currentStatus: OrderStatus): OrderStatus | null {
  return SIMULATOR_PROGRESSION[currentStatus] ?? null;
}

export function assertValidStatusTransition(options: {
  fromStatus: OrderStatus;
  toStatus: OrderStatus;
  actor: OrderStatusActor;
}): void {
  const { fromStatus, toStatus, actor } = options;

  if (isTerminalStatus(fromStatus)) {
    throw new ConflictError(
      `Order is already in terminal status "${fromStatus}" and cannot transition to "${toStatus}".`,
    );
  }

  if (fromStatus === toStatus) {
    throw new ConflictError(`Order is already in status "${fromStatus}".`);
  }

  if (toStatus === 'cancelled') {
    if (actor === 'user' && !canUserCancelOrder(fromStatus)) {
      throw new ConflictError(
        `Order cannot be cancelled while in status "${fromStatus}". Cancellation is only allowed in placed or accepted states.`,
      );
    }
    if (actor === 'simulator') {
      throw new ConflictError('Simulator is not permitted to cancel orders.');
    }
    return;
  }

  const expectedNext = getNextSimulatorStatus(fromStatus);
  if (expectedNext !== toStatus) {
    throw new ConflictError(
      `Invalid order status transition from "${fromStatus}" to "${toStatus}".`,
    );
  }

  if (actor === 'user') {
    throw new ConflictError('Users are not permitted to advance order fulfillment status.');
  }
}
