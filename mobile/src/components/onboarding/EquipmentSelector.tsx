import { Pressable, Text, View } from "react-native";

import { colors, styles } from "@/components/ui";

export const EQUIPMENT_OPTIONS = [
  { code: "bodyweight", label: "Không dụng cụ" },
  { code: "mat", label: "Thảm tập" },
  { code: "dumbbells", label: "Tạ đơn" },
  { code: "resistance_bands", label: "Dây kháng lực" },
  { code: "pullup_bar", label: "Xà đơn" },
  { code: "kettlebell", label: "Tạ ấm" },
  { code: "bench", label: "Ghế tập" },
  { code: "gym_full", label: "Phòng Gym" },
] as const;

export function EquipmentSelector({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (code: string) => {
    onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);
  };

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>Thiết bị tập luyện hiện có</Text>
      <Text style={styles.muted}>Để AI gợi ý bài tập &amp; thay thế phù hợp tại nhà hoặc phòng gym.</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {EQUIPMENT_OPTIONS.map((item) => {
          const active = value.includes(item.code);
          return (
            <Pressable
              key={item.code}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active }}
              onPress={() => toggle(item.code)}
              style={{
                borderWidth: 1,
                borderColor: active ? colors.brand : colors.border,
                backgroundColor: active ? "#dcfce7" : colors.white,
                borderRadius: 999,
                paddingHorizontal: 12,
                paddingVertical: 7,
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: active ? "600" : "400",
                  color: active ? colors.brand : colors.text,
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
