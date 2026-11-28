import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useLogMeal } from '../../hooks/useLogMeal';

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
    <View style={{ flex: 1, padding: 16, gap: 12, justifyContent: 'center' }}>
      <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '600' }}>Log a meal</Text>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setMode('photo')}>
          <Text style={{ fontWeight: mode === 'photo' ? '700' : '400' }}>Photo</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setMode('text')}>
          <Text style={{ fontWeight: mode === 'text' ? '700' : '400' }}>Text</Text>
        </Pressable>
      </View>

      {mode === 'text' && (
        <TextInput
          accessibilityLabel="Meal description"
          placeholder="e.g. 2 slices toast with kaya and a kopi"
          multiline
          value={text}
          onChangeText={setText}
          maxLength={2000}
          editable={!busy}
          style={{ borderWidth: 1, borderRadius: 8, padding: 8, minHeight: 80 }}
        />
      )}
      <TextInput
        accessibilityLabel="Hint"
        placeholder="Optional hint (e.g. less rice)"
        value={hint}
        onChangeText={setHint}
        maxLength={2000}
        editable={!busy}
        style={{ borderWidth: 1, borderRadius: 8, padding: 8 }}
      />

      {mode === 'photo' ? (
        <View style={{ gap: 8 }}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => pick('camera')}>
            <Text>Take photo</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => pick('gallery')}>
            <Text>Choose from gallery</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => { setLocalError(null); void log.startText(text, hint); }}
        >
          <Text>Estimate</Text>
        </Pressable>
      )}

      {busy && (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <ActivityIndicator accessibilityLabel="Working" />
          <Text>{log.state === 'uploading' ? 'Uploading photo…' : 'Estimating…'}</Text>
        </View>
      )}
      {errorMessage && <Text accessibilityRole="alert">{errorMessage}</Text>}
      {log.canRetry && !localError && (
        <Pressable accessibilityRole="button" onPress={() => void log.retry()}>
          <Text>Retry</Text>
        </Pressable>
      )}
    </View>
  );
}
