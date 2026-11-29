import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { color, font, radius, size, space, text } from './theme';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

export function Button({
  label, onPress, variant = 'primary', disabled, busy, style, accessibilityLabel, icon,
}: {
  label: string;
  onPress?: PressableProps['onPress'];
  variant?: Variant;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  icon?: ReactNode;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        pressed && !off && styles.pressed,
        off && styles.off,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={variant === 'primary' ? color.onPandan : color.pandan} /> : icon}
      <Text style={[styles.buttonText, styles[`${variant}Text`]]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label, selected, onPress, disabled, style,
}: { label: string; selected: boolean; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipOn, disabled && styles.off, style]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function Tag({ label, tone }: { label: string; tone: 'pandan' | 'outline' | 'kaya' }) {
  return (
    <View style={[styles.tag, styles[`tag_${tone}`]]}>
      <Text style={[styles.tagText, tone === 'pandan' && { color: color.pandan }]}>{label}</Text>
    </View>
  );
}

export function Bar({ value, max, thin }: { value: number; max: number; thin?: boolean }) {
  const ratio = max > 0 ? Math.min(value / max, 1) : 0;
  const over = max > 0 && value > max;
  return (
    <View style={[styles.track, thin && styles.trackThin]}>
      <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: over ? color.chilli : color.pandan }]} />
    </View>
  );
}

export function Field({
  label, error, style, ...input
}: { label: string; error?: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.muted}
        {...input}
        style={[styles.input, !!error && styles.inputError, style]}
      />
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={color.muted} {...props} style={[styles.input, props.style]} />;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="alert" style={styles.error}>{children}</Text>;
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48, borderRadius: radius.pill, paddingHorizontal: space.xl,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
  },
  primary: { backgroundColor: color.pandan },
  secondary: { backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.pandan },
  quiet: { backgroundColor: 'transparent', paddingHorizontal: space.md },
  danger: { backgroundColor: 'transparent', paddingHorizontal: space.md },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  off: { opacity: 0.4 },
  buttonText: { fontFamily: font.bold, fontSize: size.sm },
  primaryText: { color: color.onPandan },
  secondaryText: { color: color.pandan },
  quietText: { color: color.pandan },
  dangerText: { color: color.chilli },
  chip: {
    minHeight: 40, paddingHorizontal: space.lg, borderRadius: radius.pill, justifyContent: 'center', alignItems: 'center',
    backgroundColor: color.surface, borderWidth: 1, borderColor: color.marble,
  },
  chipOn: { backgroundColor: color.kaya, borderColor: color.kaya },
  chipText: { fontFamily: font.medium, fontSize: size.sm, color: color.ink },
  chipTextOn: { fontFamily: font.bold },
  tag: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.sm },
  tag_pandan: { backgroundColor: color.pandanSoft },
  tag_outline: { borderWidth: 1, borderColor: color.marble },
  tag_kaya: { backgroundColor: color.kayaSoft },
  tagText: { fontFamily: font.semibold, fontSize: size.xs, color: color.muted },
  track: { height: 10, borderRadius: radius.pill, backgroundColor: color.marble, overflow: 'hidden' },
  trackThin: { height: 5 },
  fill: { height: '100%', borderRadius: radius.pill },
  field: { gap: space.xs },
  fieldLabel: { ...text.bodyStrong },
  input: {
    minHeight: 48, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.sm,
    backgroundColor: color.surface, borderWidth: 1, borderColor: color.marble,
    fontFamily: font.regular, fontSize: size.md, color: color.ink,
  },
  inputError: { borderColor: color.chilli },
  error: { fontFamily: font.medium, fontSize: size.sm, color: color.chilli },
  centered: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl,
    backgroundColor: color.porcelain,
  },
});
