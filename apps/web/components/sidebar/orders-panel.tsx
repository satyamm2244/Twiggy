'use client';

import { useState } from 'react';
import { Loader2, PackageCheck, XCircle } from 'lucide-react';
import type { OrderResponse, OrderStatus } from '@twiggy-genie/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatInr } from '@/lib/session';

const LIFECYCLE_STEPS: OrderStatus[] = [
  'placed',
  'accepted',
  'preparing',
  'out_for_delivery',
  'delivered',
];

function formatStatusLabel(status: OrderStatus): string {
  return status.replace(/_/g, ' ');
}

export function OrdersPanel({
  orders,
  loading,
  error,
  onCancelOrder,
}: {
  orders: OrderResponse[];
  loading: boolean;
  error: string | null;
  onCancelOrder: (orderId: string) => Promise<void>;
}) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleCancel(orderId: string) {
    setActionError(null);
    setCancellingId(orderId);
    try {
      await onCancelOrder(orderId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setCancellingId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border-2 border-ink bg-cream py-12 text-xs font-bold text-ink">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading orders…
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-2xl border-2 border-ink bg-peach p-3.5 text-xs font-bold text-ink neo-shadow-sm"
      >
        {error}
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-ink bg-cream px-4 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-ink bg-blue neo-shadow-sm">
          <PackageCheck className="h-6 w-6 text-ink" />
        </div>
        <p className="font-display text-lg font-bold text-ink">No orders yet</p>
        <p className="mt-1 text-xs font-medium text-muted-foreground">
          Confirmed orders appear here with live status tracking.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-ink">Your orders</h2>
        <p className="text-xs font-medium text-muted-foreground">
          Auto-updates every 4 seconds while active.
        </p>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="rounded-2xl border-2 border-ink bg-peach px-3 py-2 text-xs font-bold text-ink"
        >
          {actionError}
        </div>
      ) : null}

      {orders.map((order) => {
        const canCancel = order.status === 'placed' || order.status === 'accepted';
        const stepIdx = LIFECYCLE_STEPS.indexOf(order.status);

        return (
          <article
            key={order.id}
            className="animate-genie-pop rounded-2xl border-2 border-ink bg-background p-3.5 text-xs neo-shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-display text-base font-bold text-ink">
                  {order.restaurant.name}
                </p>
                <p className="font-mono text-[11px] font-semibold text-muted-foreground">
                  #{order.id.slice(0, 8)} • {formatInr(order.pricing.totalInr)}
                </p>
              </div>
              <Badge
                variant={
                  order.status === 'cancelled'
                    ? 'peach'
                    : order.status === 'delivered'
                      ? 'blueStrong'
                      : 'default'
                }
                className="shrink-0 capitalize"
              >
                {formatStatusLabel(order.status)}
              </Badge>
            </div>

            {order.status !== 'cancelled' ? (
              <div className="mt-3 flex items-center gap-1.5" aria-label="Order progress">
                {LIFECYCLE_STEPS.map((step, i) => (
                  <div
                    key={step}
                    title={formatStatusLabel(step)}
                    className={`h-2.5 flex-1 rounded-full border-2 border-ink ${
                      i <= stepIdx ? 'bg-primary' : 'bg-oat'
                    }`}
                  />
                ))}
              </div>
            ) : null}

            <ul className="mt-3 space-y-1 rounded-xl border border-ink/20 bg-cream p-2.5 text-[11px] font-semibold text-ink">
              {order.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    {item.quantity} × {item.dishName}
                  </span>
                  <span className="shrink-0 font-bold">{formatInr(item.lineTotalInr)}</span>
                </li>
              ))}
            </ul>

            <details className="mt-2.5">
              <summary className="cursor-pointer text-[11px] font-extrabold text-ink">
                Status history ({order.statusHistory.length})
              </summary>
              <ol className="mt-2 space-y-1.5 border-l-2 border-ink pl-3 text-[11px] font-medium text-muted-foreground">
                {order.statusHistory.map((entry) => (
                  <li key={entry.id}>
                    <span className="font-bold capitalize text-ink">
                      {formatStatusLabel(entry.toStatus)}
                    </span>{' '}
                    ({entry.actor}) —{' '}
                    {new Date(entry.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </li>
                ))}
              </ol>
            </details>

            {canCancel ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 h-9 w-full"
                disabled={cancellingId === order.id}
                onClick={() => handleCancel(order.id)}
              >
                {cancellingId === order.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                Cancel Order
              </Button>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
