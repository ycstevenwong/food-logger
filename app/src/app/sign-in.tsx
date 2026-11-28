import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';

export default function SignIn() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID });
  }, []);

  async function signIn() {
    setError(null);
    try {
      await GoogleSignin.hasPlayServices();
      const res = await GoogleSignin.signIn();
      const token = res.type === 'success' ? res.data.idToken : null;
      if (!token) return; // cancelled
      const { error: e } = await supabase.auth.signInWithIdToken({ provider: 'google', token });
      if (e) setError(e.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed');
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Food Logger</Text>
      <Pressable accessibilityRole="button" onPress={signIn} style={styles.button}>
        <Text style={styles.buttonText}>Sign in with Google</Text>
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  title: { fontSize: 28, fontWeight: '600' },
  button: { backgroundColor: '#208AEF', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8 },
  buttonText: { color: 'white', fontWeight: '600' },
  error: { color: '#B00020' },
});
