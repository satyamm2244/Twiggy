'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Loader2, MapPinOff, ShieldAlert } from 'lucide-react';
import type { BudgetCheckWarning, OrderPreviewResponse } from '@twiggy-genie/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatInr } from '@/lib/session';

export function OrderPreviewCard({
  preview,
  warnings,
  onApproveHighValue,
  onConfirmOrder,
  disabled,
}: {
  preview: OrderPreviewResponse;
  warnings: BudgetCheckWarning[];
  onApproveHighValue: (confirmationId: string) => Promise<string>;
  onConfirmOrder: (confirmationId: string, highValueApprovalToken?: string) => Promise<void>;
  disabled?: boolean;
}) {
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [approvalToken, setApprovalToken] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const explicitBudgetBlocked = warnings.some((w) => w.kind === 'explicit_budget_exceeded');
  const needsApproval = preview.requiresHighValueApproval && !approvalToken;

  async function handleApprove() {
    setError(null);
    setApproving(true);
    try {
      const token = await onApproveHighValue(preview.confirmationId);
      setApprovalToken(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'High-value approval failed.');
    } finally {
      setApproving(false);
    }
  }

  async function handleConfirm() {
    setError(null);
    setConfirming(true);
    try {
      await onConfirmOrder(preview.confirmationId, approvalToken ?? undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="animate-genie-pop rounded-[22px] border-2 border-ink bg-background p-4 neo-shadow sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b-2 border-ink pb-3">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
            Order Preview
          </p>
          <h3 className="font-display text-xl font-bold leading-tight text-ink">
            {preview.restaurant.name}
          </h3>
          <p className="mt-0.5 text-xs font-semibold text-muted-foreground">
            {preview.restaurant.cuisine} • {preview.restaurant.city} • Cart v{preview.cartVersion}
          </p>
        </div>
        <Badge variant="oat" className="text-[11px]">
          <Clock className="h-3 w-3" />
          Expires{' '}
          {new Date(preview.expiresAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </Badge>
      </div>

      <ul className="mt-3 space-y-2 text-sm">
        {preview.items.map((item) => (
          <li
            key={item.dishId}
            className="flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-cream px-3 py-2"
          >
            <span className="truncate font-bold text-ink">
              {item.quantity} × {item.dishName}{' '}
              <span className="font-mono text-[11px] font-medium text-muted-foreground">
                ({item.dishId})
              </span>
            </span>
            <span className="shrink-0 font-extrabold text-ink">{formatInr(item.lineTotalInr)}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 space-y-1.5 rounded-2xl border-2 border-ink bg-oat/50 p-3.5 text-xs font-semibold">
        <div className="flex justify-between text-muted-foreground">
          <span>Subtotal</span>
          <span className="text-ink">{formatInr(preview.pricing.subtotalInr)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>GST / Taxes</span>
          <span className="text-ink">{formatInr(preview.pricing.taxesInr)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Delivery fee</span>
          <span className="text-ink">{formatInr(preview.pricing.deliveryFeeInr)}</span>
        </div>
        <div className="mt-2 flex justify-between border-t-2 border-ink pt-2 font-display text-lg font-bold text-ink">
          <span>Total</span>
          <span>{formatInr(preview.pricing.totalInr)}</span>
        </div>
      </div>

      <div className="mt-3 rounded-2xl border-2 border-ink bg-blue-soft px-3.5 py-2.5 text-xs font-bold text-ink">
        {preview.deliveryEta.status === 'estimated' ? (
          <span className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0" />
            <span>
              Estimated ETA: <strong>{preview.deliveryEta.totalMinutes} min</strong> (
              {preview.deliveryEta.distanceKm} km, prep {preview.deliveryEta.prepMinutes}m + travel{' '}
              {preview.deliveryEta.travelMinutes}m)
            </span>
          </span>
        ) : (
          <span className="flex items-center gap-2">
            <MapPinOff className="h-4 w-4 shrink-0" />
            <span>
              Delivery ETA unavailable — add an address with coordinates in Addresses to estimate
              travel time.
            </span>
          </span>
        )}
      </div>

      {warnings.map((warning, idx) => (
        <div
          key={`${warning.kind}-${idx}`}
          className={`mt-3 flex items-start gap-2 rounded-2xl border-2 border-ink px-3.5 py-2.5 text-xs font-bold text-ink neo-shadow-sm ${
            warning.kind === 'explicit_budget_exceeded' ? 'bg-peach' : 'bg-peach-soft'
          }`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{warning.message}</span>
        </div>
      ))}

      {preview.requiresHighValueApproval ? (
        <div className="mt-3 rounded-2xl border-2 border-ink bg-peach p-4 text-xs text-ink neo-shadow-sm">
          <div className="flex items-center gap-2 font-extrabold">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            High-value order protection (above {formatInr(preview.highValueThresholdInr)})
          </div>
          {approvalToken ? (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-blue px-3 py-1 font-bold text-ink">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Separate human approval granted. Confirm placement below.
            </div>
          ) : (
            <>
              <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 font-semibold">
                <input
                  type="checkbox"
                  checked={highValueChecked}
                  onChange={(e) => setHighValueChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span>
                  I explicitly approve this high-value order of{' '}
                  <strong>{formatInr(preview.pricing.totalInr)}</strong>.
                </span>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                disabled={!highValueChecked || approving || disabled}
                onClick={handleApprove}
              >
                {approving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Step 1: Approve High-Value Order
              </Button>
            </>
          )}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mt-3 rounded-2xl border-2 border-ink bg-peach px-3.5 py-2.5 text-xs font-bold text-ink"
        >
          {error}
        </div>
      ) : null}

      <div className="mt-4 flex justify-end">
        <Button
          type="button"
          size="lg"
          className="w-full sm:w-auto"
          onClick={handleConfirm}
          disabled={disabled || confirming || needsApproval || explicitBudgetBlocked}
        >
          {confirming ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {preview.requiresHighValueApproval
            ? 'Step 2: Confirm & Place Order'
            : 'Confirm & Place Order'}
        </Button>
      </div>
    </div>
  );
}
