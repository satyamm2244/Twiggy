'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Flame,
  Loader2,
  MapPinOff,
  Minus,
  Plus,
  Search,
  Star,
  Store,
} from 'lucide-react';
import type {
  CartResponse,
  MenuDishResponse,
  RestaurantDiscoveryItem,
  RestaurantMenuResponse,
} from '@twiggy-genie/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiClientError, twiggyApi } from '@/lib/api';
import { formatInr } from '@/lib/session';

const CITIES = ['', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
const CARD_TONES = ['bg-peach-soft', 'bg-blue-soft', 'bg-cream'] as const;

export function RestaurantsPanel({
  token,
  defaultCity,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onRemoveCartItem,
}: {
  token: string;
  defaultCity?: string;
  cart: CartResponse | null;
  onAddToCart: (dishId: string, quantity: number) => Promise<void>;
  onUpdateCartQty: (itemId: string, quantity: number) => Promise<void>;
  onRemoveCartItem: (itemId: string) => Promise<void>;
}) {
  const [restaurants, setRestaurants] = useState<RestaurantDiscoveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [city, setCity] = useState<string>(defaultCity ?? '');
  const [search, setSearch] = useState('');
  const [vegOnly, setVegOnly] = useState(false);

  const [selectedRestaurant, setSelectedRestaurant] = useState<RestaurantDiscoveryItem | null>(
    null,
  );
  const [menu, setMenu] = useState<RestaurantMenuResponse | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [dishSearch, setDishSearch] = useState('');
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  const loadRestaurants = useCallback(
    async (overrides?: { city?: string; search?: string; veg?: boolean }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await twiggyApi.listRestaurants(token, {
          city: (overrides?.city ?? city) || undefined,
          search: (overrides?.search ?? search).trim() || undefined,
          veg: overrides?.veg ?? (vegOnly ? true : undefined),
          limit: 24,
        });
        setRestaurants(res.items);
      } catch (err) {
        setError(
          err instanceof ApiClientError ? err.message : 'Unable to load restaurants right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [city, search, token, vegOnly],
  );

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  async function openRestaurant(rest: RestaurantDiscoveryItem) {
    setSelectedRestaurant(rest);
    setMenu(null);
    setMenuError(null);
    setCartNotice(null);
    setDishSearch('');
    setMenuLoading(true);
    try {
      const data = await twiggyApi.getMenu(token, rest.id);
      setMenu(data);
    } catch (err) {
      setMenuError(err instanceof ApiClientError ? err.message : 'Unable to load menu.');
    } finally {
      setMenuLoading(false);
    }
  }

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    void loadRestaurants();
  }

  async function handleDishAction(dishId: string, action: () => Promise<void>) {
    setCartNotice(null);
    setBusyDishId(dishId);
    try {
      await action();
    } catch (err) {
      setCartNotice(err instanceof Error ? err.message : 'Unable to update basket.');
    } finally {
      setBusyDishId(null);
    }
  }

  if (selectedRestaurant) {
    const filteredItems: MenuDishResponse[] = (menu?.items ?? []).filter((dish) => {
      if (!dishSearch.trim()) return true;
      return dish.name.toLowerCase().includes(dishSearch.trim().toLowerCase());
    });

    return (
      <div className="animate-genie-pop space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedRestaurant(null);
              setMenu(null);
              setCartNotice(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-background px-3.5 py-1.5 text-xs font-extrabold text-ink neo-shadow-sm neo-press-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All restaurants
          </button>
          <Badge variant={selectedRestaurant.isOpen ? 'blueStrong' : 'peach'}>
            {selectedRestaurant.isOpen ? 'Open for ordering' : 'Closed right now'}
          </Badge>
        </div>

        <div className="rounded-[22px] border-2 border-ink bg-peach-soft p-5 neo-shadow">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl font-bold leading-tight text-ink">
                {selectedRestaurant.name}
              </h2>
              <p className="mt-1 text-sm font-semibold text-muted-foreground">
                {selectedRestaurant.cuisine} • {selectedRestaurant.city} •{' '}
                {'₹'.repeat(selectedRestaurant.priceBand)}
              </p>
            </div>
            <Badge variant="outline" className="bg-background px-3 py-1 text-xs">
              <Star className="h-3.5 w-3.5 fill-ink text-ink" />{' '}
              {selectedRestaurant.rating.toFixed(1)}
            </Badge>
          </div>
          <p className="mt-3 text-xs font-medium leading-relaxed text-ink/80">
            {selectedRestaurant.description}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge variant="blue" className="text-[11px]">
              {selectedRestaurant.deliveryEta.status === 'estimated' ? (
                <>
                  <Clock className="h-3 w-3" /> {selectedRestaurant.deliveryEta.totalMinutes} min
                  ETA
                </>
              ) : (
                <>
                  <MapPinOff className="h-3 w-3" /> ETA unavailable (no GPS)
                </>
              )}
            </Badge>
            <Badge variant="outline" className="bg-background text-[11px]">
              Hours: {selectedRestaurant.openHours}
            </Badge>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={dishSearch}
            onChange={(e) => setDishSearch(e.target.value)}
            placeholder="Filter dishes on this menu…"
            aria-label="Filter menu dishes"
            className="pl-10"
          />
        </div>

        {cartNotice ? (
          <div
            role="alert"
            className="rounded-2xl border-2 border-ink bg-peach px-4 py-3 text-xs font-bold text-ink neo-shadow-sm"
          >
            {cartNotice}
          </div>
        ) : null}

        {menuLoading ? (
          <div className="flex items-center justify-center rounded-2xl border-2 border-ink bg-cream py-12 text-xs font-bold text-ink">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading menu…
          </div>
        ) : menuError ? (
          <div
            role="alert"
            className="rounded-2xl border-2 border-ink bg-peach p-4 text-xs font-bold text-ink"
          >
            {menuError}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-ink bg-cream p-8 text-center text-sm font-semibold text-muted-foreground">
            No matching dishes found on this menu.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {filteredItems.map((dish) => {
              const cartItem = cart?.items.find((ci) => ci.dishId === dish.id);
              const isBusy = busyDishId === dish.id;
              const disabled = isBusy || !selectedRestaurant.canOrder || !dish.isAvailable;

              return (
                <article
                  key={dish.id}
                  className="flex flex-col justify-between rounded-2xl border-2 border-ink bg-background p-4 neo-shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-lg font-bold leading-snug text-ink">
                        {dish.name}
                      </h3>
                      <span className="shrink-0 text-sm font-extrabold text-ink">
                        {formatInr(dish.priceInr)}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
                      {dish.id} • {dish.prepMinutes}m prep • ★ {dish.rating.toFixed(1)}
                    </p>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <Badge
                        variant={dish.vegType === 'veg' ? 'blue' : 'secondary'}
                        className="text-[10px] capitalize"
                      >
                        {dish.vegType}
                      </Badge>
                      {dish.jainFriendly ? (
                        <Badge variant="blueStrong" className="text-[10px]">
                          jain
                        </Badge>
                      ) : null}
                      {dish.spiceLevel > 0 ? (
                        <Badge variant="oat" className="text-[10px]">
                          <Flame className="h-2.5 w-2.5" /> Spice {dish.spiceLevel}/5
                        </Badge>
                      ) : null}
                      {!dish.isAvailable ? (
                        <Badge variant="peach" className="text-[10px]">
                          Unavailable
                        </Badge>
                      ) : null}
                      {dish.allergenInfoStatus === 'unknown' ? (
                        <Badge variant="peach" className="text-[10px]">
                          <AlertCircle className="h-2.5 w-2.5" /> Unknown allergens
                        </Badge>
                      ) : dish.allergens && dish.allergens.length > 0 ? (
                        <Badge variant="outline" className="bg-cream text-[10px]">
                          Contains: {dish.allergens.join(', ')}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px]">
                          No listed allergens
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-ink/15 pt-3">
                    {cartItem ? (
                      <div className="inline-flex items-center gap-1 rounded-xl border-2 border-ink bg-cream p-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={`Decrease quantity for ${dish.name}`}
                          onClick={() =>
                            handleDishAction(dish.id, () =>
                              cartItem.quantity > 1
                                ? onUpdateCartQty(cartItem.id, cartItem.quantity - 1)
                                : onRemoveCartItem(cartItem.id),
                            )
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-ink bg-background text-ink neo-press-sm disabled:opacity-50"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center text-sm font-extrabold text-ink">
                          {cartItem.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={disabled || cartItem.quantity >= 50}
                          aria-label={`Increase quantity for ${dish.name}`}
                          onClick={() =>
                            handleDishAction(dish.id, () =>
                              onUpdateCartQty(cartItem.id, cartItem.quantity + 1),
                            )
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-ink bg-background text-ink neo-press-sm disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={disabled}
                        onClick={() => handleDishAction(dish.id, () => onAddToCart(dish.id, 1))}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        Add to basket
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div>
        <h2 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          Explore restaurants
        </h2>
        <p className="mt-1 text-sm font-medium text-muted-foreground">
          Live PostgreSQL catalog with honest availability, ETA, and allergen tags.
        </p>
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center gap-2.5 rounded-2xl border-2 border-ink bg-background p-3 neo-shadow-sm"
      >
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search restaurant or cuisine…"
            aria-label="Search restaurants"
            className="pl-9"
          />
        </div>

        <select
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            void loadRestaurants({ city: e.target.value });
          }}
          aria-label="Filter by city"
          className="h-10 rounded-xl border-2 border-ink bg-cream px-3 text-xs font-extrabold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {CITIES.map((c) => (
            <option key={c || 'all'} value={c}>
              {c || 'All cities'}
            </option>
          ))}
        </select>

        <button
          type="button"
          aria-pressed={vegOnly}
          onClick={() => {
            const next = !vegOnly;
            setVegOnly(next);
            void loadRestaurants({ veg: next ? true : undefined });
          }}
          className={`h-10 rounded-xl border-2 border-ink px-3 text-xs font-extrabold transition-all neo-press-sm ${
            vegOnly ? 'bg-primary text-ink neo-shadow-sm' : 'bg-blue-soft text-ink'
          }`}
        >
          Veg only
        </button>

        <Button type="submit" size="sm" className="h-10 px-4">
          Search
        </Button>
      </form>

      {loading ? (
        <div className="flex items-center justify-center rounded-[20px] border-2 border-ink bg-cream py-14 text-sm font-bold text-ink">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Finding restaurants…
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-2xl border-2 border-ink bg-peach p-4 text-xs font-bold text-ink neo-shadow-sm"
        >
          {error}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-ink bg-cream p-10 text-center">
          <Store className="h-8 w-8 text-ink" />
          <p className="mt-2 font-display text-xl font-bold text-ink">No matching restaurants</p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">
            Try clearing your search or choosing another city.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {restaurants.map((rest, idx) => (
            <button
              key={rest.id}
              type="button"
              onClick={() => void openRestaurant(rest)}
              className={`animate-genie-pop flex flex-col justify-between rounded-[20px] border-2 border-ink p-4 text-left neo-shadow neo-press ${CARD_TONES[idx % CARD_TONES.length]}`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-xl font-bold leading-tight text-ink">
                    {rest.name}
                  </h3>
                  <Badge variant="outline" className="shrink-0 bg-background text-[11px]">
                    <Star className="h-3 w-3 fill-ink text-ink" /> {rest.rating.toFixed(1)}
                  </Badge>
                </div>
                <p className="mt-1 text-xs font-bold text-muted-foreground">
                  {rest.cuisine} • {rest.city} • {'₹'.repeat(rest.priceBand)}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <Badge variant={rest.isOpen ? 'blueStrong' : 'peach'} className="text-[10px]">
                  {rest.isOpen ? 'Open' : 'Closed'}
                </Badge>
                <Badge variant="outline" className="bg-background text-[10px]">
                  {rest.deliveryEta.status === 'estimated' ? (
                    <>
                      <Clock className="h-2.5 w-2.5" /> {rest.deliveryEta.totalMinutes} min
                    </>
                  ) : (
                    <>
                      <MapPinOff className="h-2.5 w-2.5" /> ETA unavailable
                    </>
                  )}
                </Badge>
                <Badge variant="oat" className="text-[10px]">
                  {rest.menuSummary.availableDishes} dishes
                </Badge>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
