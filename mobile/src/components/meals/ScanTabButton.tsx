/**
 * Nút camera trung tâm trên thanh tab & lối tắt Quét ảnh AI (độc lập với UI gốc của duytanjr).
 */
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";

import { colors } from "@/components/ui";

export function ScanTabButton({
  style,
  accessibilityState,
}: {
  style?: StyleProp<ViewStyle>;
  accessibilityState?: { selected?: boolean };
  onPress?: (e: GestureResponderEvent) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Chụp hoặc quét ảnh thông minh"
      accessibilityState={accessibilityState}
      onPress={() => {
        router.push({ pathname: "/scan-meal", params: { auto: "camera" } });
      }}
      style={({ pressed }) => [
        style,
        {
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View
        style={{
          width: 54,
          height: 54,
          borderRadius: 27,
          marginTop: -18,
          backgroundColor: colors.brand,
          borderWidth: 3,
          borderColor: colors.white,
          alignItems: "center",
          justifyContent: "center",
          shadowColor: "#14532d",
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.25,
          shadowRadius: 6,
          elevation: 5,
        }}
      >
        <Ionicons name="camera" size={23} color="#ffffff" />
      </View>
    </Pressable>
  );
}

export function QuickScanShortcut({ date, disabled = false }: { date: string; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={() => router.push({ pathname: "/scan-meal", params: { date, auto: "camera" } })}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.brand,
        backgroundColor: "#f0fdf4",
        paddingVertical: 11,
        paddingHorizontal: 14,
        opacity: pressed || disabled ? 0.7 : 1,
      })}
    >
      <Ionicons name="camera-outline" size={18} color={colors.brand} />
      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.brand }}>
        Chụp / Quét ảnh AI (Món ăn · Nhãn · Cân)
      </Text>
    </Pressable>
  );
}
