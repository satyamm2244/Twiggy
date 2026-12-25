'use client';

import { useState, type FormEvent } from 'react';
import { Loader2, ShieldCheck, Sparkles, UtensilsCrossed } from 'lucide-react';
import { APP_NAME, USER_DIETS, type UserDiet, type UserProfile } from '@twiggy-genie/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiClientError, twiggyApi } from '@/lib/api';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
const COMMON_ALLERGENS = ['peanut', 'dairy', 'gluten', 'egg', 'shellfish', 'soy', 'tree_nut'];

type AuthMode = 'eval' | 'login' | 'signup';

export function AuthPanel({
  onAuthenticated,
}: {
  onAuthenticated: (token: string, user: UserProfile) => void;
}) {
  const [mode, setMode] = useState<AuthMode>('eval');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [diet, setDiet] = useState<UserDiet>('veg');
  const [city, setCity] = useState<string>('Bengaluru');
  const [budget, setBudget] = useState<string>('500');
  const [allergens, setAllergens] = useState<string[]>([]);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  function toggleAllergen(allergen: string) {
    setAllergens((prev) =>
      prev.includes(allergen) ? prev.filter((item) => item !== allergen) : [...prev, allergen],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'eval') {
        const parsedBudget = Number(budget);
        if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
          setError('Please enter a valid positive budget in INR.');
          return;
        }
        const { token } = await twiggyApi.createEvalToken({
          diet,
          allergens,
          city,
          budget: parsedBudget,
        });
        const profile = await twiggyApi.getMe(token);
        onAuthenticated(token, profile);
      } else if (mode === 'login') {
        const res = await twiggyApi.login({ email, password });
        onAuthenticated(res.accessToken, res.user);
      } else {
        const parsedBudget = Number(budget);
        const res = await twiggyApi.signup({
          name,
          email,
          password,
          diet,
          allergens,
          city,
          ...(Number.isFinite(parsedBudget) && parsedBudget > 0 ? { budget: parsedBudget } : {}),
        });
        onAuthenticated(res.accessToken, res.user);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach the Twiggy Genie server. Ensure it is running on port 4000.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center px-4 py-10 sm:px-6 lg:py-14">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
        {/* Editorial Left Column */}
        <section className="animate-genie-pop space-y-5 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-peach px-3.5 py-1.5 text-xs font-extrabold tracking-wide text-ink neo-shadow-sm">
            <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
            <span>MCP-powered food concierge</span>
          </div>

          <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight text-ink sm:text-5xl lg:text-6xl">
            {APP_NAME}
          </h1>

          <p className="mx-auto max-w-lg text-base font-medium leading-relaxed text-muted-foreground lg:mx-0">
            Order boldly, never accidentally. Chat naturally with real dietary &amp; allergen
            guardrails, transparent tool calls, and human-approved checkout.
          </p>

          <div className="flex flex-wrap justify-center gap-2.5 pt-1 lg:justify-start">
            <Badge variant="blueStrong" className="px-3 py-1 text-xs">
              <ShieldCheck className="h-3.5 w-3.5" /> 8 Strict MCP Tools
            </Badge>
            <Badge variant="secondary" className="px-3 py-1 text-xs">
              Allergen &amp; Diet Locked
            </Badge>
            <Badge variant="outline" className="px-3 py-1 text-xs">
              Human Approval &gt; ₹2,000
            </Badge>
          </div>
        </section>

        {/* Neo-Brutalist Auth Card */}
        <Card tone="canvas" className="animate-genie-pop w-full p-5 sm:p-7">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mb-6 grid grid-cols-3 gap-1.5 rounded-2xl border-2 border-ink bg-oat p-1.5"
          >
            {(
              [
                ['eval', 'Demo Profile'],
                ['login', 'Sign In'],
                ['signup', 'Sign Up'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={mode === id}
                onClick={() => {
                  setMode(id);
                  setError(null);
                }}
                className={`rounded-xl px-2 py-2 text-xs font-extrabold transition-all sm:text-sm ${
                  mode === id
                    ? 'border-2 border-ink bg-primary text-ink neo-shadow-sm'
                    : 'border-2 border-transparent text-ink/70 hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' ? (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="text-xs font-extrabold text-ink">
                  Full name
                </label>
                <Input
                  id="auth-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  required
                  minLength={2}
                />
              </div>
            ) : null}

            {mode !== 'eval' ? (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="text-xs font-extrabold text-ink">
                    Email
                  </label>
                  <Input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-password" className="text-xs font-extrabold text-ink">
                    Password
                  </label>
                  <Input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter password'}
                    required
                    minLength={mode === 'signup' ? 8 : 1}
                  />
                </div>
              </>
            ) : null}

            {mode !== 'login' ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="profile-diet" className="text-xs font-extrabold text-ink">
                      Diet
                    </label>
                    <select
                      id="profile-diet"
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as UserDiet)}
                      className="flex h-10 w-full rounded-xl border-2 border-ink bg-background px-3 text-sm font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {USER_DIETS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="profile-city" className="text-xs font-extrabold text-ink">
                      City
                    </label>
                    <select
                      id="profile-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="flex h-10 w-full rounded-xl border-2 border-ink bg-background px-3 text-sm font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-budget" className="text-xs font-extrabold text-ink">
                    Default budget preference (INR)
                  </label>
                  <Input
                    id="profile-budget"
                    type="number"
                    min={1}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="500"
                  />
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-extrabold text-ink">Allergens to block</span>
                  <div className="flex flex-wrap gap-2">
                    {COMMON_ALLERGENS.map((allergen) => {
                      const selected = allergens.includes(allergen);
                      return (
                        <button
                          key={allergen}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleAllergen(allergen)}
                          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:rounded-full"
                        >
                          <Badge
                            variant={selected ? 'default' : 'outline'}
                            className={`cursor-pointer px-3 py-1 text-xs capitalize neo-press-sm ${
                              selected ? 'neo-shadow-sm' : 'bg-cream hover:bg-peach-soft'
                            }`}
                          >
                            {allergen.replace('_', ' ')}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="rounded-2xl border-2 border-ink bg-peach px-3.5 py-2.5 text-xs font-bold text-ink neo-shadow-sm"
              >
                {error}
              </div>
            ) : null}

            <Button type="submit" size="lg" className="mt-2 w-full" disabled={loading}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {mode === 'eval'
                ? 'Launch Demo Session'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </Button>
          </form>
        </Card>
      </div>
    </main>
  );
}
