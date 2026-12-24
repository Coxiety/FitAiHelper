/**
 * Khung 3D nhúng trong StepMobilityPlayer trên Mobile (WebView trỏ tới /embed/guided-3d của bản Web).
 * Phủ PoseIllustration SVG ở trên cho tới khi 3D báo "ready"; lỗi tải hoặc chưa bật Web → giữ nguyên hình 2D.
 */
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { extraPalette } from "@/api/training-extras";
import { PoseIllustration } from "@/components/training/GuidedPoseIllustration";
import { apiConfig } from "@/config";
import { colors } from "@/components/ui";
import type { PoseKey } from "@/data/guidedRoutines";

interface GuidedStep3DWebProps {
  pose: PoseKey;
  running: boolean;
  elapsedSec: number;
  nextPose?: PoseKey;
  accent: string;
}

export function GuidedStep3DWeb({ pose, running, elapsedSec, nextPose, accent }: GuidedStep3DWebProps) {
  const webRef = useRef<ComponentRef<typeof WebView>>(null);
  const [status3d, setStatus3d] = useState<"loading" | "ready" | "error">("loading");
  const initialUri = useMemo(() => {
    if (!apiConfig.ok) return "";
    const qs = new URLSearchParams({
      pose,
      running: running ? "1" : "0",
      elapsed: String(elapsedSec),
      ...(nextPose ? { nextPose } : {}),
    });
    return `${apiConfig.webUrl}/embed/guided-3d?${qs.toString()}`;
    // Giữ nguyên URI khởi tạo suốt vòng đời trình phát để WebView không nạp lại khi đổi bước.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!webRef.current || status3d === "error") return;
    const payload = JSON.stringify({
      pose,
      running,
      elapsed: elapsedSec,
      nextPose: nextPose ?? "",
    });
    webRef.current.injectJavaScript(
      `window.__FITAI_UPDATE_GUIDED_3D__&&window.__FITAI_UPDATE_GUIDED_3D__(${payload});true;`,
    );
  }, [pose, running, elapsedSec, nextPose, status3d]);

  const handleMessage = (ev: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(ev.nativeEvent.data);
      if (msg?.type === "guided3d_status" && (msg.status === "loading" || msg.status === "ready" || msg.status === "error")) {
        setStatus3d(msg.status);
      }
    } catch {
      // Bỏ qua thông điệp không hợp lệ từ WebView
    }
  };

  if (!initialUri || status3d === "error") {
    return <PoseIllustration pose={pose} active={running} />;
  }

  const show3d = status3d === "ready";

  return (
    <View style={{ gap: 6 }}>
      <View style={styles.frame}>
        <WebView
          ref={webRef}
          source={{ uri: initialUri }}
          style={[styles.webview, { opacity: show3d ? 1 : 0 }]}
          onMessage={handleMessage}
          onError={() => setStatus3d("error")}
          onHttpError={() => setStatus3d("error")}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={["*"]}
          scrollEnabled={false}
        />
        {!show3d ? (
          <View style={styles.overlay} pointerEvents="none">
            <PoseIllustration pose={pose} active={running} />
          </View>
        ) : null}
      </View>
      <View style={styles.captionRow}>
        <View style={[styles.dot, { backgroundColor: accent }]} />
        <Text style={styles.captionText}>
          {!show3d
            ? "Đang tải mô hình 3D…"
            : running
            ? "Đang mô phỏng nhịp tập (3D)"
            : "Mô phỏng 3D · chạm giữ kéo để xoay"}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    height: 210,
    width: "100%",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: extraPalette.line,
    backgroundColor: "#fafaf9",
    overflow: "hidden",
  },
  webview: {
    flex: 1,
    backgroundColor: "#fafaf9",
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: extraPalette.pureWhite,
  },
  captionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  captionText: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
  },
});
