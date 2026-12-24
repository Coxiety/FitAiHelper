/**
 * Modal xem mô hình 3D động tác trên Mobile qua WebView trỏ tới trang /embed/exercise-3d của bản Web.
 * Nếu trang Web chưa chạy hoặc WebView lỗi → hiện thông báo và nút dự phòng mở video YouTube.
 */
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Modal, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";

import { extraPalette, type CuratedExercise } from "@/api/training-extras";
import { apiConfig } from "@/config";
import { colors } from "@/components/ui";
import { safeHttpUrl } from "@/lib/markdown";

interface Exercise3DModalProps {
  exercise: CuratedExercise | null;
  onClose: () => void;
}

export function Exercise3DModal({ exercise, onClose }: Exercise3DModalProps) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoading(true);
    setFailed(false);
  }, [exercise?.id]);

  if (!exercise) return null;

  const webBase = apiConfig.ok ? apiConfig.webUrl : "";
  const embedUrl = webBase
    ? `${webBase}/embed/exercise-3d?id=${encodeURIComponent(exercise.id)}&name=${encodeURIComponent(exercise.name)}`
    : "";
  const videoHref = exercise.video_url ? safeHttpUrl(exercise.video_url) : null;

  const openVideo = async () => {
    if (!videoHref) return;
    try {
      await Linking.openURL(videoHref);
    } catch {
      Alert.alert("Không mở được liên kết.");
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>
            Mô hình 3D: {exercise.name}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng mô hình 3D"
            onPress={onClose}
            hitSlop={8}
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={20} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.body}>
          {!embedUrl || failed ? (
            <View style={styles.fallback}>
              <Ionicons name="cube-outline" size={36} color={colors.muted} />
              <Text style={styles.fallbackTitle}>Không tải được mô hình 3D</Text>
              <Text style={styles.fallbackText}>
                Kiểm tra trang web ({webBase || "chưa cấu hình EXPO_PUBLIC_WEB_URL"}) hoặc cổng adb reverse 3100.
              </Text>
              {videoHref ? (
                <Pressable accessibilityRole="link" onPress={() => void openVideo()} style={styles.ytBtn}>
                  <Ionicons name="play-circle" size={16} color="#ffffff" />
                  <Text style={styles.ytText}>Xem hướng dẫn trên YouTube</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <>
              <WebView
                source={{ uri: embedUrl }}
                style={styles.webview}
                onLoadStart={() => setLoading(true)}
                onLoadEnd={() => setLoading(false)}
                onError={() => {
                  setLoading(false);
                  setFailed(true);
                }}
                onHttpError={() => {
                  setLoading(false);
                  setFailed(true);
                }}
                javaScriptEnabled
                domStorageEnabled
                originWhitelist={["*"]}
              />
              {loading ? (
                <View style={styles.loadingOverlay} pointerEvents="none">
                  <ActivityIndicator size="small" color={colors.brand} />
                  <Text style={styles.loadingText}>Đang tải mô hình 3D…</Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: extraPalette.pureWhite,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: extraPalette.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: extraPalette.surfaceMuted,
  },
  body: {
    flex: 1,
    backgroundColor: "#f5f3f0",
  },
  webview: {
    flex: 1,
    backgroundColor: "#f5f3f0",
  },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#f5f3f0",
  },
  loadingText: {
    fontSize: 13,
    color: colors.muted,
  },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 10,
  },
  fallbackTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  fallbackText: {
    fontSize: 13,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 19,
  },
  ytBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 10,
    backgroundColor: colors.brand,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
  },
  ytText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
});
