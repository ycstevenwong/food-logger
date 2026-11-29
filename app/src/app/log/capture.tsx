import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLogMeal } from '../../hooks/useLogMeal';
import { Button, ErrorText, Field, Input } from '../../ui/kit';
import { color, font, radius, size, space, text as type } from '../../ui/theme';

const MESSAGES: Record<string, string> = {
  daily_cap: "You've reached today's limit of 30 estimates. Try again tomorrow.",
  not_allowed: 'This account is not allowed to use estimates.',
  model_failed: 'The estimator could not read this meal. Please try again.',
  meal_or_photo_not_found: 'The photo was not found. Please try again.',
  bad_request: 'That request was not valid. Please try again.',
  network: 'No connection. Check your network and retry.',
  empty_text: 'Describe what you ate first.',
  permission_denied: 'Camera permission is needed to take a photo. You can enable it in Settings, or pick from the gallery.',
};

export default function Capture() {
  const router = useRouter();
  const log = useLogMeal();
  const [mode, setMode] = useState<'photo' | 'text'>('photo');
  const [hint, setHint] = useState('');
  const [text, setText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (log.state === 'ready' && log.mealId) router.replace(`/log/confirm/${log.mealId}`);
  }, [log.state, log.mealId, router]);

  const busy = log.state === 'uploading' || log.state === 'estimating';

  const pick = async (source: 'camera' | 'gallery') => {
    setLocalError(null);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return setLocalError(MESSAGES.permission_denied);
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const res = source === 'camera'
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled || !res.assets[0]) return;
      await log.startPhoto(res.assets[0].uri, hint);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Could not open the picker.');
    }
  };

  const errorMessage = localError
    ?? (log.error ? (MESSAGES[log.error.code] ?? `Something went wrong: ${log.error.message}`) : null);

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => router.back()} style={styles.close}>
            <MaterialCommunityIcons name="close" size={26} color={color.ink} />
          </Pressable>
          <Text accessibilityRole="header" style={type.title}>Log a meal</Text>

          {mode === 'photo' && (
            <Field
            label="Hint (optional)"
            placeholder="e.g. less rice, no gravy"
            value={hint}
            onChangeText={setHint}
            maxLength={2000}
            editable={!busy}
            />
          )}

          {mode === 'photo' ? (
            <View style={styles.tiles}>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => pick('camera')}
                style={({ pressed }) => [styles.tile, styles.tilePrimary, (pressed || busy) && { opacity: busy ? 0.4 : 0.85 }]}
              >
                <MaterialCommunityIcons name="camera-outline" size={36} color={color.onPandan} />
                <Text style={[styles.tileText, { color: color.onPandan }]}>Take photo</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => pick('gallery')}
                style={({ pressed }) => [styles.tile, styles.tileSecondary, (pressed || busy) && { opacity: busy ? 0.4 : 0.85 }]}
              >
                <MaterialCommunityIcons name="image-outline" size={36} color={color.pandan} />
                <Text style={[styles.tileText, { color: color.pandan }]}>Choose from gallery</Text>
              </Pressable>
            </View>
          ) : (
            <Input
              accessibilityLabel="Meal description"
              placeholder="e.g. 2 slices toast with kaya and a kopi"
              multiline
              value={text}
              onChangeText={setText}
              maxLength={2000}
              editable={!busy}
              style={{ minHeight: 120, textAlignVertical: 'top' }}
            />
          )}

          {mode === 'text' && (
            <Field
              label="Hint (optional)"
              placeholder="e.g. less rice, no gravy"
              value={hint}
              onChangeText={setHint}
              maxLength={2000}
              editable={!busy}
            />
          )}
          {mode === 'text' && (
            <Button label="Estimate" busy={busy} onPress={() => { setLocalError(null); void log.startText(text, hint); }} />
          )}

          {busy && (
            <View style={styles.status}>
              <ActivityIndicator accessibilityLabel="Working" color={color.pandan} />
              <Text style={type.body}>{log.state === 'uploading' ? 'Uploading photo…' : 'Estimating…'}</Text>
            </View>
          )}
          {errorMessage && <ErrorText>{errorMessage}</ErrorText>}
          {log.canRetry && !localError && (
            <Button label="Retry" variant="secondary" onPress={() => void log.retry()} />
          )}

          <Button
            variant="quiet"
            disabled={busy}
            label={mode === 'photo' ? 'Describe it in words instead' : 'Use a photo instead'}
            onPress={() => setMode(mode === 'photo' ? 'text' : 'photo')}
            style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.porcelain },
  content: { padding: space.lg, gap: space.lg },
  close: { width: 44, height: 44, marginLeft: -space.sm, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', gap: space.md },
  tile: {
    flex: 1, aspectRatio: 1.15, borderRadius: radius.md, padding: space.lg,
    justifyContent: 'space-between',
  },
  tilePrimary: { backgroundColor: color.pandan },
  tileSecondary: { backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.pandan },
  tileText: { fontFamily: font.bold, fontSize: size.md },
  status: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
});
