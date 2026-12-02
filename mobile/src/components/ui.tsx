/** Thành phần giao diện tối thiểu dùng chung (không thêm thư viện UI). */
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";

export const colors = {
  brand: "#1b4332",
  brandMid: "#2ebd85",
  brandDark: "#143326",
  brandSoft: "#e6f5ee",
  text: "#3b3735",
  muted: "#6b6360",
  subtle: "#9c928e",
  border: "#dfc8be",
  line: "#e8d8d0",
  bg: "#fbf2ee",
  canvas: "#fbf2ee",
  surfaceMuted: "#f4e6e0",
  white: "#fffaf8",
  pureWhite: "#ffffff",
  calo: "#7c5ce6",
  protein: "#2ebd85",
  fat: "#d9822b",
  carb: "#1ca8d4",
  errorBg: "#fef2f2",
  errorBorder: "#fca5a5",
  errorText: "#b91c1c",
  infoBg: "#eff6ff",
  infoBorder: "#93c5fd",
  infoText: "#1e40af",
  warnBg: "#fffbeb",
  warnBorder: "#fcd34d",
  warnText: "#92400e",
  track: "#efe5df",
  over: "#d97706",
  // Màu dữ liệu (đoạn thanh, chấm chú giải; không dùng làm chữ). Cùng mã với token web --color-macro-* / --color-bmi-*
  // trong frontend/src/app/globals.css.
  macroProtein: "#0e7490",
  macroFat: "#d97706",
  macroCarb: "#7c3aed",
  bmiUnder: "#0284c7",
  bmiNormal: "#059669",
  bmiRisk: "#f59e0b",
  bmiHigh: "#dc2626",
};

export const monoFont = Platform.select({ ios: "Menlo", default: "monospace" });

/** Khung màn hình có cuộn và tránh bàn phím. */
export function FormScreen({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.formContainer} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function Field({ label, ...input }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#9ca3af"
        autoCorrect={false}
        {...input}
        style={[styles.input, input.editable === false && styles.inputDisabled]}
      />
    </View>
  );
}

export function Button({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = "primary",
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary";
}) {
  const inactive = disabled || loading;
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (pressed || inactive) && styles.buttonDim,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? colors.white : colors.brand} />
      ) : (
        <Text style={primary ? styles.buttonTextPrimary : styles.buttonTextSecondary}>{title}</Text>
      )}
    </Pressable>
  );
}

const NOTICE_STYLES = {
  error: { box: { backgroundColor: colors.errorBg, borderColor: colors.errorBorder }, text: colors.errorText },
  info: { box: { backgroundColor: colors.infoBg, borderColor: colors.infoBorder }, text: colors.infoText },
  warn: { box: { backgroundColor: colors.warnBg, borderColor: colors.warnBorder }, text: colors.warnText },
} as const;

export function Notice({ kind, children }: { kind: "error" | "info" | "warn"; children: ReactNode }) {
  const s = NOTICE_STYLES[kind];
  return (
    <View accessibilityRole={kind === "error" ? "alert" : undefined} style={[styles.notice, s.box]}>
      <Text style={{ color: s.text, fontSize: 14 }}>{children}</Text>
    </View>
  );
}

/** Nhãn nhỏ bo tròn. */
export function Badge({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return (
    <View style={{ borderRadius: 999, backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color: fg, fontSize: 11 }}>{text}</Text>
    </View>
  );
}

/** Lỗi tải dữ liệu kèm nút Thử lại. */
export function ErrorRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={{ gap: 8 }}>
      <Notice kind="error">{message}</Notice>
      <Button title="Thử lại" variant="secondary" onPress={onRetry} />
    </View>
  );
}

/** Nút nhỏ dạng chữ (Sửa, Xoá, Huỷ...). */
export function SmallButton({
  title,
  onPress,
  tone = "brand",
  disabled = false,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  tone?: "brand" | "danger" | "muted";
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const color = tone === "danger" ? colors.errorText : tone === "muted" ? colors.muted : colors.brand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.smallButton, (pressed || disabled) && styles.buttonDim]}
    >
      <Text style={{ color, fontSize: 14, fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
}

export function LinkText({ children, onPress }: { children: ReactNode; onPress: () => void }) {
  return (
    <Text accessibilityRole="link" onPress={onPress} style={styles.link}>
      {children}
    </Text>
  );
}

export function CenteredLoading({ label }: { label?: string }) {
  return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={colors.brand} />
      {label ? <Text style={styles.muted}>{label}</Text> : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  formContainer: { flexGrow: 1, justifyContent: "center", padding: 20, gap: 16 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 20, backgroundColor: colors.bg },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    padding: 16,
    gap: 8,
    shadowColor: "#1b201c",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  heading: { fontSize: 24, fontWeight: "700", color: colors.text, textAlign: "center" },
  subheading: { fontSize: 14, color: colors.muted, textAlign: "center" },
  title: { fontSize: 16, fontWeight: "700", color: colors.text },
  text: { fontSize: 14, color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: "500", color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.pureWhite,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 12 : 8,
    fontSize: 16,
    color: colors.text,
  },
  inputDisabled: { backgroundColor: colors.surfaceMuted, color: colors.muted },
  button: { alignItems: "center", justifyContent: "center", borderRadius: 12, minHeight: 48, paddingHorizontal: 16 },
  buttonPrimary: { backgroundColor: colors.brand },
  buttonSecondary: { backgroundColor: colors.pureWhite, borderWidth: 1, borderColor: colors.brand },
  buttonDim: { opacity: 0.6 },
  buttonTextPrimary: { color: colors.pureWhite, fontSize: 15, fontWeight: "700" },
  buttonTextSecondary: { color: colors.brand, fontSize: 15, fontWeight: "700" },
  notice: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
  smallButton: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  link: { color: colors.brand, fontWeight: "600" },
  center: { textAlign: "center" },
});
