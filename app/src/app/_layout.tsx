import { Stack, useRouter } from 'expo-router';
import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { decideRoute } from '../core/route';
import * as api from '../lib/api';
import { GateContext } from '../lib/gate';
import { supabase } from '../lib/supabase';

interface Gate {
  allowed: boolean;
  hasProfile: boolean;
  hasWeight: boolean;
}

export default function RootLayout() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [gate, setGate] = useState<Gate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setGate(null);
      return;
    }
    let cancelled = false;
    setError(null);
    (async () => {
      try {
        const allowed = await api.isAllowed();
        if (!allowed) return !cancelled && setGate({ allowed, hasProfile: false, hasWeight: false });
        const [profile, weight] = await Promise.all([api.getProfile(), api.latestWeight()]);
        if (!cancelled) setGate({ allowed, hasProfile: profile !== null, hasWeight: weight !== null });
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Something went wrong');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session, attempt]);

  const markOnboarded = useCallback(
    () => setGate((g) => (g ? { ...g, hasProfile: true, hasWeight: true } : g)),
    [],
  );
  const ctx = useMemo(() => ({ markOnboarded }), [markOnboarded]);

  const ready = session !== undefined && (session === null || gate !== null);
  const target = ready
    ? decideRoute({ session, allowed: gate?.allowed ?? false, hasProfile: !!gate?.hasProfile, hasWeight: !!gate?.hasWeight })
    : null;

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <Text>Could not load your account: {error}</Text>
        <Pressable onPress={() => setAttempt((n) => n + 1)}>
          <Text>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <GateContext.Provider value={ctx}>
      <Stack screenOptions={{ headerShown: false }} />
    </GateContext.Provider>
  );
}
