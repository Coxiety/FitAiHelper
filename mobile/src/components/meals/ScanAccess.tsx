/**
 * Phần DÙNG CHUNG của thẻ "Quét ảnh" (PhotoScan) và "Quét nhãn" (LabelScan), lát H5 — giống
 * frontend/src/components/meals/ScanAccess.tsx:
 * - useScanStatus: đồng ý gửi ảnh + lượt còn lại (GET/PUT/DELETE /meals/photo-consent). Màn add-meal giữ MỘT trạng
 *   thái cho cả hai thẻ, nên số lượt luôn khớp (10 lượt/ngày dùng chung hai loại quét).
 * - ScanGate: đang tải / lỗi / chức năng tắt / chưa đồng ý (câu thông báo của server, hiện nguyên văn) / dòng lượt
 *   còn lại / hết lượt / "Rút lại đồng ý gửi ảnh".
 * - PhotoPicker: "Chụp ảnh" (xin quyền camera khi cần) hoặc "Chọn từ thư viện" (bộ chọn của hệ thống, không cần quyền
 *   thư viện) bằng expo-image-picker: chỉ ảnh, quality 0.7, exif: false, iOS trả JPEG tương thích. Ảnh tạm của bộ
 *   chọn nằm trong bộ nhớ đệm của app; app không lưu ảnh ở đâu khác và không hiện lại ảnh. Tên tệp gửi đi cố định.
 */
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { ApiError } from "@/api/client";
import { photoApi } from "@/api/meals";
import type { PhotoScanStatus } from "@/api/types/meals";
import { Button, colors, ErrorRetry, Notice, SmallButton, styles } from "@/components/ui";

/** Câu lỗi của server cho các mã đã biết (đều là câu chung, không chứa chi tiết nội bộ); lỗi mạng giữ câu của client. */
const SERVER_TEXT_STATUSES = new Set([0, 403, 413, 415, 422, 429, 503]);

export function scanErrorText(err: unknown, fallback: string): string {
  return err instanceof ApiError && SERVER_TEXT_STATUSES.has(err.status) && err.message ? err.message : fallback;
}

/** 401: client đã đăng xuất, màn hình tự chuyển — không hiện lỗi. */
export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  quality: 0.7,
  exif: false,
  allowsEditing: false,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

function mb(bytes: number): string {
  return (bytes / (1024 * 1024)).toLocaleString("vi-VN");
}

export interface PickedPhoto {
  uri: string;
  mimeType: string;
  name: string;
}

export interface ScanStatusState {
  status: PhotoScanStatus | null;
  statusError: string;
  busy: boolean;
  loadStatus: () => void;
  consent: () => Promise<void>;
  /** Rút lại đồng ý; true khi thành công (thẻ đang mở tự xoá kết quả) */
  revoke: () => Promise<boolean>;
  /** Cập nhật lượt còn lại theo phản hồi quét (remaining_today) */
  setRemaining: (remaining: number) => void;
}

/** Trạng thái quét dùng chung; chỉ tải khi `enabled` (thẻ quét đã được mở ít nhất một lần). */
export function useScanStatus(enabled: boolean): ScanStatusState {
  const [status, setStatus] = useState<PhotoScanStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  const loadStatus = useCallback(() => {
    setStatusError("");
    photoApi
      .status()
      .then(setStatus)
      .catch((err) => {
        if (!isUnauthorized(err)) setStatusError(scanErrorText(err, "Không tải được trạng thái quét ảnh lúc này."));
      });
  }, []);

  useEffect(() => {
    if (enabled && !loaded.current) {
      loaded.current = true;
      loadStatus();
    }
  }, [enabled, loadStatus]);

  const consent = async () => {
    setBusy(true);
    try {
      setStatus(await photoApi.consent());
    } catch (err) {
      if (!isUnauthorized(err)) setStatusError(scanErrorText(err, "Không ghi nhận được đồng ý lúc này. Vui lòng thử lại."));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    setBusy(true);
    try {
      setStatus(await photoApi.revoke());
      return true;
    } catch (err) {
      if (!isUnauthorized(err)) setStatusError(scanErrorText(err, "Không rút lại được đồng ý lúc này. Vui lòng thử lại."));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const setRemaining = (remaining: number) =>
    setStatus((s) => (s ? { ...s, remaining_today: remaining, used_today: s.daily_limit - remaining } : s));

  return { status, statusError, busy, loadStatus, consent, revoke, setRemaining };
}

function Checkbox({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onToggle}
      hitSlop={6}
      style={{
        width: 22,
        height: 22,
        borderRadius: 5,
        borderWidth: 2,
        borderColor: colors.brand,
        backgroundColor: checked ? colors.brand : colors.white,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked ? <Text style={{ color: colors.white, fontSize: 14, fontWeight: "700" }}>✓</Text> : null}
    </Pressable>
  );
}

function ConsentBox({ status, busy, onConsent }: { status: PhotoScanStatus; busy: boolean; onConsent: () => void }) {
  const [checked, setChecked] = useState(false);
  const label = `Tôi đã đọc và đồng ý gửi ảnh bữa ăn hoặc nhãn dinh dưỡng tới ${status.provider} để nhận diện.`;
  return (
    <View style={[styles.card, { gap: 10, backgroundColor: "#f0f9ff", borderColor: "#bae6fd" }]}>
      <Text style={[styles.text, { fontWeight: "600", color: colors.text }]}>Trước khi quét ảnh</Text>
      <Text style={[styles.text, { lineHeight: 20 }]}>{status.notice}</Text>
      <Text style={styles.muted}>
        Mỗi ngày {status.daily_limit} lượt quét (dùng chung quét ảnh và quét nhãn), ảnh tối đa {mb(status.max_bytes)} MB
        (JPEG, PNG, WebP).
      </Text>
      <Pressable onPress={() => setChecked((c) => !c)} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <Checkbox checked={checked} label={label} onToggle={() => setChecked((c) => !c)} />
        <Text style={[styles.text, { flex: 1 }]}>{label}</Text>
      </Pressable>
      <Button title="Đồng ý" onPress={onConsent} loading={busy} disabled={!checked} />
    </View>
  );
}

/** Bọc nội dung một thẻ quét: chỉ hiện `children` khi đã đồng ý. `working` = đang quét / lưu (khoá rút lại đồng ý). */
export function ScanGate({
  scan,
  working,
  onRevoked,
  children,
}: {
  scan: ScanStatusState;
  working: boolean;
  onRevoked: () => void;
  children: (status: PhotoScanStatus) => ReactNode;
}) {
  const { status, statusError, busy } = scan;
  if (statusError && !status) return <ErrorRetry message={statusError} onRetry={scan.loadStatus} />;
  if (!status) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ActivityIndicator color={colors.brand} />
        <Text style={styles.muted}>Đang tải…</Text>
      </View>
    );
  }
  if (status.daily_limit === 0) {
    return <Text style={styles.muted}>Chức năng quét ảnh đang tắt. Bạn vẫn có thể tìm hoặc duyệt danh mục.</Text>;
  }
  if (!status.consented) {
    return (
      <View style={{ gap: 8 }}>
        <ConsentBox status={status} busy={busy} onConsent={scan.consent} />
        {statusError ? <Notice kind="error">{statusError}</Notice> : null}
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.muted}>
        Còn {status.remaining_today}/{status.daily_limit} lượt hôm nay (dùng chung quét ảnh và quét nhãn) · ảnh gửi tới{" "}
        {status.provider}, không lưu trên FitAI
      </Text>
      {status.remaining_today === 0 ? (
        <Notice kind="warn">Bạn đã dùng hết lượt quét hôm nay. Lượt mới được tính lại lúc 0 giờ (giờ Việt Nam).</Notice>
      ) : null}
      {statusError ? <Notice kind="error">{statusError}</Notice> : null}
      {children(status)}
      <View style={{ alignItems: "flex-start" }}>
        <SmallButton
          title="Rút lại đồng ý gửi ảnh"
          tone="muted"
          disabled={busy || working}
          onPress={async () => {
            if (await scan.revoke()) onRevoked();
          }}
        />
      </View>
    </View>
  );
}

/**
 * Nút "Chụp ảnh" / "Chọn từ thư viện": kiểm loại và cỡ ảnh rồi gọi onPhoto với tên tệp cố định (`fileBase`.jpg …,
 * không gửi tên gốc trong máy). Lỗi → onError. `busyText` hiện khi đang gửi.
 */
export function PhotoPicker({
  status,
  scanning,
  disabled,
  fileBase,
  busyText,
  onPhoto,
  onError,
}: {
  status: PhotoScanStatus;
  scanning: boolean;
  disabled: boolean;
  fileBase: string;
  busyText: string;
  onPhoto: (photo: PickedPhoto) => Promise<void>;
  onError: (message: string) => void;
}) {
  const blocked = disabled || scanning || status.remaining_today === 0;

  const pick = async (source: "camera" | "library") => {
    onError("");
    if (source === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        onError("Chưa có quyền dùng camera. Bật quyền camera cho FitAI trong Cài đặt, hoặc chọn ảnh từ thư viện.");
        return;
      }
    }
    let picked: ImagePicker.ImagePickerResult;
    try {
      picked =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS)
          : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
    } catch {
      onError("Không mở được camera hoặc thư viện ảnh.");
      return;
    }
    if (picked.canceled || !picked.assets?.length) return;
    const asset = picked.assets[0];
    const mimeType = asset.mimeType ?? "image/jpeg";
    if (!status.accepted_types.includes(mimeType)) {
      onError("Chỉ nhận ảnh JPEG, PNG hoặc WebP. Hãy chọn ảnh khác.");
      return;
    }
    if (asset.fileSize && asset.fileSize > status.max_bytes) {
      onError(`Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn ${mb(status.max_bytes)} MB.`);
      return;
    }
    const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
    await onPhoto({ uri: asset.uri, mimeType, name: `${fileBase}.${ext}` });
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button title="Chụp ảnh" onPress={() => void pick("camera")} disabled={blocked} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Chọn từ thư viện" variant="secondary" onPress={() => void pick("library")} disabled={blocked} />
        </View>
      </View>
      {scanning ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.muted}>{busyText}</Text>
        </View>
      ) : null}
    </View>
  );
}
