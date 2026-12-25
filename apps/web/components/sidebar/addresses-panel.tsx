'use client';

import { useState, type FormEvent } from 'react';
import { Loader2, MapPin, MapPinOff, Plus } from 'lucide-react';
import type { Address, CreateAddressRequest } from '@twiggy-genie/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function AddressesPanel({
  addresses,
  loading,
  defaultCity,
  selectedAddressId,
  onSelectAddress,
  onCreateAddress,
}: {
  addresses: Address[];
  loading: boolean;
  defaultCity?: string;
  selectedAddressId?: string | null;
  onSelectAddress?: (addressId: string) => void;
  onCreateAddress: (input: CreateAddressRequest) => Promise<void>;
}) {
  const [label, setLabel] = useState('Home');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState(defaultCity ?? 'Bengaluru');
  const [state, setState] = useState('Karnataka');
  const [postalCode, setPostalCode] = useState('560001');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [isDefault, setIsDefault] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const hasLat = lat.trim() !== '';
    const hasLng = lng.trim() !== '';
    if (hasLat !== hasLng) {
      setError('Provide both latitude and longitude, or leave both empty.');
      return;
    }

    const parsedLat = hasLat ? Number(lat) : undefined;
    const parsedLng = hasLng ? Number(lng) : undefined;
    if (
      hasLat &&
      (parsedLat === undefined ||
        parsedLng === undefined ||
        !Number.isFinite(parsedLat) ||
        !Number.isFinite(parsedLng))
    ) {
      setError('Latitude and longitude must be valid numbers.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateAddress({
        label,
        line1,
        city,
        state,
        postalCode,
        ...(hasLat ? { lat: parsedLat, lng: parsedLng } : {}),
        isDefault,
      });
      setLine1('');
      setLat('');
      setLng('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save address.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-ink">Addresses</h2>
        <p className="text-xs font-medium text-muted-foreground">
          Add optional GPS coordinates for real Haversine delivery ETAs.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border-2 border-ink bg-cream py-8 text-xs font-bold text-ink">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading addresses…
        </div>
      ) : addresses.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-ink bg-blue-soft p-4 text-center text-xs font-semibold text-ink">
          No saved addresses yet. Without coordinates, delivery ETA is honestly shown as
          unavailable.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {addresses.map((addr) => {
            const hasCoords =
              addr.lat !== null &&
              addr.lat !== undefined &&
              addr.lng !== null &&
              addr.lng !== undefined;
            const isSelected = selectedAddressId === addr.id;
            return (
              <li
                key={addr.id}
                className={`rounded-2xl border-2 border-ink p-3.5 text-xs neo-shadow-sm ${
                  isSelected ? 'bg-blue-soft' : 'bg-background'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-ink">{addr.label}</span>
                  <div className="flex items-center gap-1.5">
                    {addr.isDefault ? <Badge variant="secondary">Default</Badge> : null}
                    {isSelected ? <Badge variant="default">Selected</Badge> : null}
                  </div>
                </div>
                <p className="mt-1 font-medium text-muted-foreground">
                  {addr.line1}, {addr.city}, {addr.state} {addr.postalCode}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  {hasCoords ? (
                    <Badge variant="blueStrong" className="text-[10px]">
                      <MapPin className="h-3 w-3" /> {addr.lat?.toFixed(4)}, {addr.lng?.toFixed(4)}
                    </Badge>
                  ) : (
                    <Badge variant="peach" className="text-[10px]">
                      <MapPinOff className="h-3 w-3" /> No coordinates (ETA unavailable)
                    </Badge>
                  )}
                  {onSelectAddress && !isSelected ? (
                    <button
                      type="button"
                      onClick={() => onSelectAddress(addr.id)}
                      className="rounded-xl border-2 border-ink bg-background px-2.5 py-1 text-[11px] font-extrabold text-ink neo-press-sm"
                    >
                      Use for delivery
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-2.5 rounded-2xl border-2 border-ink bg-cream p-3.5 neo-shadow-sm"
      >
        <p className="text-xs font-extrabold uppercase tracking-wider text-ink">
          Add delivery address
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label"
            aria-label="Address label"
            required
          />
          <Input
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            placeholder="PIN (6 digits)"
            aria-label="Postal code"
            pattern="\d{6}"
            required
          />
        </div>
        <Input
          value={line1}
          onChange={(e) => setLine1(e.target.value)}
          placeholder="Street address"
          aria-label="Street address"
          required
        />
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City"
            aria-label="City"
            required
          />
          <Input
            value={state}
            onChange={(e) => setState(e.target.value)}
            placeholder="State"
            aria-label="State"
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            placeholder="Lat (optional)"
            aria-label="Latitude"
          />
          <Input
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            placeholder="Lng (optional)"
            aria-label="Longitude"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          Set as default address
        </label>
        {error ? (
          <div
            role="alert"
            className="rounded-xl border-2 border-ink bg-peach px-3 py-2 text-xs font-bold text-ink"
          >
            {error}
          </div>
        ) : null}
        <Button type="submit" size="sm" className="w-full" disabled={submitting}>
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5" />
          )}
          Save Address
        </Button>
      </form>
    </div>
  );
}
