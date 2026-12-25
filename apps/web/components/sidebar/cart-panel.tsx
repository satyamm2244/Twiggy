'use client';

import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Loader2,
  MapPin,
  MapPinOff,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type { Address, CartResponse } from '@twiggy-genie/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatInr } from '@/lib/session';

export function CartPanel({
  cart,
  loading,
  error,
  deliveryAddress,
  onEditAddress,
  onBrowseMenus,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onPreviewOrder,
}: {
  cart: CartResponse | null;
  loading: boolean;
  error: string | null;
  deliveryAddress?: Address | null;
  onEditAddress?: () => void;
  onBrowseMenus?: () => void;
  onUpdateQty: (itemId: string, quantity: number) => Promise<void>;
  onRemoveItem: (itemId: string) => Promise<void>;
  onClearCart: () => Promise<void>;
  onPreviewOrder: () => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function runAction(key: string, fn: () => Promise<void>) {
    setActionError(null);
    setBusyId(key);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update cart.');
    } finally {
      setBusyId(null);
    }
  }

  const hasCoords =
    deliveryAddress?.lat !== null &&
    deliveryAddress?.lat !== undefined &&
    deliveryAddress?.lng !== null &&
    deliveryAddress?.lng !== undefined;

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border-2 border-ink bg-cream py-12 text-xs font-bold text-ink">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading basket…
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

  return (
    <div className="flex min-h-full flex-col gap-4">
      {/* Top Back Navigation & Basket Count */}
      <div className="flex items-center justify-between gap-2">
        {onBrowseMenus ? (
          <button
            type="button"
            onClick={onBrowseMenus}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-background px-3 py-1 text-xs font-bold text-ink neo-shadow-sm neo-press-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Browse menus
          </button>
        ) : (
          <span />
        )}
        <Badge variant="oat" className="px-3 py-1 text-xs">
          <ShoppingBag className="h-3.5 w-3.5" /> {cart?.itemCount ?? 0} item
          {(cart?.itemCount ?? 0) === 1 ? '' : 's'}
        </Badge>
      </div>

      {/* Fraunces Headline */}
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-3xl font-bold leading-none tracking-tight text-ink">
            Your basket
          </h2>
          {cart && cart.items.length > 0 ? (
            <p className="mt-1.5 text-xs font-semibold text-muted-foreground">
              {cart.restaurantName ?? cart.restaurantId} • v{cart.version}
            </p>
          ) : null}
        </div>
        {cart && cart.items.length > 0 ? (
          <Badge variant={cart.restaurantIsOpen ? 'blueStrong' : 'peach'}>
            {cart.restaurantIsOpen ? 'Open' : 'Closed'}
          </Badge>
        ) : null}
      </div>

      {/* Delivery Address Banner */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-ink bg-blue-soft px-3.5 py-3 neo-shadow-sm">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-background">
            {hasCoords ? (
              <MapPin className="h-4 w-4 text-ink" />
            ) : (
              <MapPinOff className="h-4 w-4 text-ink" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
              Delivering to
            </p>
            <p className="truncate text-xs font-bold text-ink">
              {deliveryAddress
                ? `${deliveryAddress.label} — ${deliveryAddress.line1}, ${deliveryAddress.city}`
                : 'No saved address yet'}
            </p>
          </div>
        </div>
        {onEditAddress ? (
          <button
            type="button"
            onClick={onEditAddress}
            className="shrink-0 rounded-xl border-2 border-ink bg-background px-2.5 py-1 text-xs font-extrabold text-ink neo-press-sm"
          >
            {deliveryAddress ? 'Edit' : 'Add'}
          </button>
        ) : null}
      </div>

      {/* Honest ETA & Delivery Fee Pills */}
      <div className="flex flex-wrap gap-2">
        <Badge variant="outline" className="bg-cream px-3 py-1 text-[11px]">
          {hasCoords ? (
            <>
              <Clock className="h-3 w-3" /> ETA calculated in preview
            </>
          ) : (
            <>
              <MapPinOff className="h-3 w-3" /> ETA unavailable (no GPS)
            </>
          )}
        </Badge>
        <Badge variant="secondary" className="px-3 py-1 text-[11px]">
          GST &amp; fee verified in preview
        </Badge>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="rounded-2xl border-2 border-ink bg-peach px-3.5 py-2.5 text-xs font-bold text-ink"
        >
          {actionError}
        </div>
      ) : null}

      {!cart || cart.items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-ink bg-peach-soft px-4 py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-ink bg-background neo-shadow-sm">
            <ShoppingBag className="h-6 w-6 text-ink" />
          </div>
          <p className="font-display text-xl font-bold text-ink">Basket is empty</p>
          <p className="mt-1 max-w-[220px] text-xs font-medium text-muted-foreground">
            Ask Genie for dishes or explore restaurant menus to add items.
          </p>
        </div>
      ) : (
        <>
          <ul className="space-y-3">
            {cart.items.map((item) => (
              <li
                key={item.id}
                className="animate-genie-pop rounded-2xl border-2 border-ink bg-background p-3.5 neo-shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-bold leading-snug text-ink">
                      {item.dishName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
                      {item.dishId} • {formatInr(item.unitPriceInr)} each
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {item.vegType}
                      </Badge>
                      {item.jainFriendly ? (
                        <Badge variant="blue" className="text-[10px]">
                          jain
                        </Badge>
                      ) : null}
                      {item.allergenInfoStatus === 'unknown' ? (
                        <Badge variant="peach" className="text-[10px]">
                          <AlertCircle className="h-2.5 w-2.5" /> Unknown allergens
                        </Badge>
                      ) : item.allergens && item.allergens.length > 0 ? (
                        <Badge variant="secondary" className="text-[10px]">
                          {item.allergens.join(', ')}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-ink">
                    {formatInr(item.lineTotalInr)}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 rounded-xl border-2 border-ink bg-cream p-1">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      aria-label={`Decrease quantity for ${item.dishName}`}
                      onClick={() =>
                        runAction(item.id, () =>
                          item.quantity > 1
                            ? onUpdateQty(item.id, item.quantity - 1)
                            : onRemoveItem(item.id),
                        )
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-ink bg-background text-ink neo-press-sm disabled:opacity-50"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-7 text-center text-sm font-extrabold text-ink">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busyId !== null || item.quantity >= 50}
                      aria-label={`Increase quantity for ${item.dishName}`}
                      onClick={() =>
                        runAction(item.id, () => onUpdateQty(item.id, item.quantity + 1))
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-ink bg-background text-ink neo-press-sm disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => runAction(item.id, () => onRemoveItem(item.id))}
                    className="inline-flex h-8 items-center gap-1 rounded-xl border-2 border-ink bg-peach-soft px-2.5 text-xs font-bold text-ink neo-press-sm disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {/* Itemized Server Pricing Summary */}
          <div className="mt-auto space-y-2 rounded-2xl border-2 border-ink bg-cream p-4 text-xs font-semibold neo-shadow-sm">
            <div className="flex justify-between text-muted-foreground">
              <span>Items subtotal ({cart.itemCount})</span>
              <span className="font-bold text-ink">{formatInr(cart.pricing.subtotalInr)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>GST &amp; delivery fee</span>
              <span className="text-ink">Calculated in preview</span>
            </div>
            <div className="flex justify-between border-t-2 border-ink pt-2 font-display text-xl font-bold text-ink">
              <span>Basket subtotal</span>
              <span>{formatInr(cart.pricing.subtotalInr)}</span>
            </div>
          </div>

          <div className="sticky bottom-0 flex flex-col gap-2 bg-background pb-1 pt-1">
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={busyId !== null || !cart.restaurantIsOpen}
              onClick={() => runAction('preview', onPreviewOrder)}
            >
              {busyId === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Preview Order &amp; Checkout
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 w-full"
              disabled={busyId !== null}
              onClick={() => runAction('clear', onClearCart)}
            >
              Clear Basket
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
