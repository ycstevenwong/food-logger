import { Stack, useRouter } from 'expo-router';
import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Text } from 'react-native';
import { decideRoute } from '../core/route';
import * as api from '../lib/api';
import { GateContext } from '../lib/gate';
import { supabase } from '../lib/supabase';
import { Button, Centered } from '../ui/kit';
import { color, fontAssets, text } from '../ui/theme';

interface Gate {
  allowed: boolean;
  hasProfile: boolean;
  hasWeight: boolean;
}

export default function RootLayout() {
  const router = useRouter();
  const [fontsLoaded, fontError] = useFonts(fontAssets);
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
  const onboarded = !!gate?.hasProfile && !!gate?.hasWeight;
  const ctx = useMemo(() => ({ markOnboarded, onboarded }), [markOnboarded, onboarded]);

  const ready = session !== undefined && (session === null || gate !== null);
  const target = ready
    ? decideRoute({ session, allowed: gate?.allowed ?? false, hasProfile: !!gate?.hasProfile, hasWeight: !!gate?.hasWeight })
    : null;

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (error) {
    return (
      <Centered>
        <Text style={[text.body, { textAlign: 'center' }]}>Could not load your account: {error}</Text>
        <Button label="Retry" variant="secondary" onPress={() => setAttempt((n) => n + 1)} />
      </Centered>
    );
  }

  // A font that fails to load falls back to the system font rather than blocking the app.
  if (!ready || (!fontsLoaded && !fontError)) {
    return (
      <Centered>
        <ActivityIndicator accessibilityLabel="Loading" color={color.pandan} />
      </Centered>
    );
  }

  const signedIn = !!session;
  const allowed = signedIn && !!gate?.allowed;
  return (
    <GateContext.Provider value={ctx}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.porcelain } }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !allowed}>
          <Stack.Screen name="not-allowed" />
        </Stack.Protected>
        <Stack.Protected guard={allowed}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="log/capture" />
          <Stack.Screen name="log/confirm/[mealId]" />
          <Stack.Screen name="about" />
        </Stack.Protected>
      </Stack>
    </GateContext.Provider>
  );
}
