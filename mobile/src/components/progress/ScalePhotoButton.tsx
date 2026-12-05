/**
 * Nút chụp / chọn ảnh mặt cân để tự điền cân nặng vào ô nhập (dùng chung endpoint smart_vision).
 */
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";

import { apiClient, ApiError } from "@/api/client";
import { colors, styles } from "@/components/ui";

interface SmartPhotoResult {
  photo_type?: string;
  scale_reading?: {
    weight_kg: number;
    unit: string;
    raw_value: number;
  } | null;
}

export function ScalePhotoButton({
  disabled = false,
  onDetected,
}: {
  disabled?: boolean;
  onDetected: (weightText: string, message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const scan = async (source: "camera" | "library") => {
    setNotice("");
    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          source === "camera" ? "Cần quyền Camera" : "Cần quyền Thư viện ảnh",
          "Vui lòng cấp quyền để đọc số cân từ ảnh cái cân.",
        );
        return;
      }
      const picked =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setBusy(true);
      const form = new FormData();
      form.append("file", {
        uri: asset.uri,
        type: asset.mimeType || "image/jpeg",
        name: asset.fileName || `scale_${Date.now()}.jpg`,
      } as unknown as Blob);
      const res = await apiClient.postForm<SmartPhotoResult>("/meals/analyze-smart", form, 70_000);
      if (res.photo_type === "weight_scale" && res.scale_reading) {
        const formatted = String(res.scale_reading.weight_kg).replace(".", ",");
        const msg =
          res.scale_reading.unit === "lb"
            ? `Đã đọc ${res.scale_reading.raw_value} lb (quy đổi ${formatted} kg) — kiểm tra lại rồi bấm Ghi số đo.`
            : `Đã đọc từ ảnh cái cân: ${formatted} kg — kiểm tra lại rồi bấm Ghi số đo.`;
        setNotice(msg);
        onDetected(formatted, msg);
      } else {
        setNotice("Không thấy số cân rõ trên ảnh. Bạn thử chụp gần màn hình cái cân hoặc nhập tay.");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setNotice("Không đọc được ảnh cái cân lúc này. Bạn có thể nhập cân nặng bằng tay.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable
          disabled={disabled || busy}
          onPress={() => void scan("camera")}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.bg,
            paddingVertical: 9,
          }}
        >
          {busy ? <ActivityIndicator size="small" color={colors.brand} /> : <Ionicons name="camera-outline" size={16} color={colors.brand} />}
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.brand }}>Chụp ảnh cái cân</Text>
        </Pressable>
        <Pressable
          disabled={disabled || busy}
          onPress={() => void scan("library")}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.bg,
            paddingVertical: 9,
          }}
        >
          <Ionicons name="image-outline" size={16} color={colors.text} />
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.text }}>Chọn ảnh cân</Text>
        </Pressable>
      </View>
      {notice ? <Text style={[styles.muted, { fontSize: 12 }]}>{notice}</Text> : null}
    </View>
  );
}
