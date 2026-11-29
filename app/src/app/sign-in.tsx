import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { Button, ErrorText } from '../ui/kit';
import { color, font, radius, size, space } from '../ui/theme';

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
      <View style={styles.brand}>
        <View style={styles.plate}><Text style={styles.plateText}>Makan</Text></View>
        <Text style={styles.title}>Food Logger</Text>
        <Text style={styles.lede}>Snap what you eat. See what's left for today.</Text>
      </View>
      <Button
        label="Sign in with Google"
        onPress={signIn}
        icon={<MaterialCommunityIcons name="google" size={20} color={color.onPandan} />}
      />
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'flex-end', gap: space.xl, padding: space.xl, paddingBottom: 64, backgroundColor: color.porcelain },
  brand: { flex: 1, justifyContent: 'center', gap: space.md },
  plate: { alignSelf: 'flex-start', backgroundColor: color.kaya, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.xs },
  plateText: { fontFamily: font.heavy, fontSize: size.sm, color: color.ink },
  title: { fontFamily: font.heavy, fontSize: 52, lineHeight: 56, color: color.ink, letterSpacing: -1.5 },
  lede: { fontFamily: font.regular, fontSize: size.md, color: color.muted },
});
