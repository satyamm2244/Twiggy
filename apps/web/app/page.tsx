'use client';

import { useEffect, useState } from 'react';
import { Loader2, UtensilsCrossed } from 'lucide-react';
import type { UserProfile } from '@twiggy-genie/shared';
import { AuthPanel } from '@/components/auth/auth-panel';
import { GenieWorkspace } from '@/components/genie-workspace';
import { twiggyApi } from '@/lib/api';
import { readStoredToken, writeStoredToken } from '@/lib/session';

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);

  useEffect(() => {
    const saved = readStoredToken();
    if (!saved) {
      setBootstrapping(false);
      return;
    }

    twiggyApi
      .getMe(saved)
      .then((profile) => {
        setToken(saved);
        setUser(profile);
      })
      .catch(() => {
        writeStoredToken(null);
      })
      .finally(() => {
        setBootstrapping(false);
      });
  }, []);

  if (bootstrapping) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4">
        <div className="neo-border neo-shadow flex h-14 w-14 items-center justify-center rounded-2xl bg-peach">
          <UtensilsCrossed className="h-7 w-7 text-ink" aria-hidden="true" />
        </div>
        <div className="neo-border neo-shadow-sm inline-flex items-center gap-2 rounded-full bg-background px-4 py-2 text-sm font-semibold text-ink">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Twiggy Genie…
        </div>
      </main>
    );
  }

  if (!token || !user) {
    return (
      <AuthPanel
        onAuthenticated={(newToken, profile) => {
          writeStoredToken(newToken);
          setToken(newToken);
          setUser(profile);
        }}
      />
    );
  }

  return (
    <GenieWorkspace
      token={token}
      user={user}
      onLogout={() => {
        writeStoredToken(null);
        setToken(null);
        setUser(null);
      }}
    />
  );
}
