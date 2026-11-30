"use client";

/**
 * Phần DÙNG CHUNG của "Quét ảnh" (PhotoScan) và "Quét nhãn" (LabelScan), lát H4:
 * - useScanStatus: trạng thái đồng ý gửi ảnh + lượt còn lại (GET/PUT/DELETE /meals/photo-consent). AddMealForm giữ
 *   MỘT trạng thái cho cả hai thẻ, nên số lượt luôn khớp (10 lượt/ngày dùng chung hai loại quét).
 * - ScanGate: đang tải / lỗi / chức năng tắt / chưa đồng ý (câu thông báo của server, hiện nguyên văn) / dòng lượt
 *   còn lại + "Rút lại đồng ý" / hết lượt.
 * - PhotoPicker: chọn ảnh → thu nhỏ bằng canvas (JPEG mới, không mang EXIF/GPS) → trả Blob. Ô chọn được xoá sau mỗi
 *   lần; ảnh không được lưu hay hiện lại ở trình duyệt.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { photoApi, photoTargetSize, type PhotoScanStatus } from "@/lib/meals";

/** Câu lỗi của server cho các mã đã biết (đều là câu chung, không chứa chi tiết nội bộ). */
const SERVER_TEXT_STATUSES = new Set([403, 413, 415, 422, 429, 503]);

export function scanErrorText(err: any, fallback: string): string {
  const message = err?.message;
  if (SERVER_TEXT_STATUSES.has(err?.status) && typeof message === "string" && !message.startsWith("[object")) {
    return message;
  }
  return fallback;
}

/** Thu nhỏ ảnh bằng canvas (xoay theo EXIF khi trình duyệt hỗ trợ); JPEG mới không mang siêu dữ liệu. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = photoTargetSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.fillStyle = "#ffffff"; // ảnh PNG trong suốt → nền trắng
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.85)
    );
  } finally {
    bitmap.close();
  }
}

export interface ScanStatusState {
  status: PhotoScanStatus | null;
  statusError: string;
  busy: boolean;
  loadStatus: () => void;
  consent: () => Promise<void>;
  /** Rút lại đồng ý; trả true khi thành công (thẻ đang mở tự xoá kết quả) */
  revoke: () => Promise<boolean>;
  /** Cập nhật lượt còn lại theo phản hồi quét (remaining_today) */
  setRemaining: (remaining: number) => void;
}

/** Trạng thái quét dùng chung; chỉ tải khi `enabled` (thẻ quét đã được mở ít nhất một lần). */
export function useScanStatus(onUnauthorized: () => void, enabled: boolean): ScanStatusState {
  const [status, setStatus] = useState<PhotoScanStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  const fail = useCallback(
    (err: any, fallback: string) => {
      if (err?.status === 401) return onUnauthorized();
      setStatusError(scanErrorText(err, fallback));
    },
    [onUnauthorized]
  );

  const loadStatus = useCallback(() => {
    setStatusError("");
    photoApi
      .status()
      .then(setStatus)
      .catch((err) => fail(err, "Không tải được trạng thái quét ảnh lúc này."));
  }, [fail]);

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
      fail(err, "Không ghi nhận được đồng ý lúc này. Vui lòng thử lại.");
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
      fail(err, "Không rút lại được đồng ý lúc này. Vui lòng thử lại.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const setRemaining = (remaining: number) =>
    setStatus((s) => (s ? { ...s, remaining_today: remaining, used_today: s.daily_limit - remaining } : s));

  return { status, statusError, busy, loadStatus, consent, revoke, setRemaining };
}

function ConsentBox({ status, busy, onConsent }: { status: PhotoScanStatus; busy: boolean; onConsent: () => void }) {
  const [checked, setChecked] = useState(false);
  return (
    <div className="space-y-3 rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-950 ring-1 ring-inset ring-sky-200">
      <p className="font-medium">Trước khi quét ảnh</p>
      <p className="leading-relaxed">{status.notice}</p>
      <p className="text-xs text-sky-800">
        Mỗi ngày {status.daily_limit} lượt quét (dùng chung quét ảnh và quét nhãn), ảnh tối đa{" "}
        {(status.max_bytes / (1024 * 1024)).toLocaleString("vi-VN")} MB (JPEG, PNG, WebP).
      </p>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>Tôi đã đọc và đồng ý gửi ảnh bữa ăn hoặc nhãn dinh dưỡng tới {status.provider} để nhận diện.</span>
      </label>
      <div className="flex justify-end">
        <Button size="sm" onClick={onConsent} loading={busy} disabled={!checked}>
          Đồng ý
        </Button>
      </div>
    </div>
  );
}

/**
 * Bọc nội dung của một thẻ quét: chỉ hiện `children` khi đã đồng ý. `working` = đang quét / đang lưu (khoá nút rút
 * lại đồng ý); `onRevoked` = xoá kết quả đang xem.
 */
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
  if (statusError && !status) {
    return (
      <p className="flex items-center gap-2 text-sm text-red-600">
        {statusError}
        <Button size="sm" variant="ghost" onClick={scan.loadStatus}>
          Thử lại
        </Button>
      </p>
    );
  }
  if (!status) return <p className="text-sm text-gray-400">Đang tải…</p>;
  if (status.daily_limit === 0) {
    return <p className="text-sm text-gray-500">Chức năng quét ảnh đang tắt. Bạn vẫn có thể tìm hoặc duyệt danh mục.</p>;
  }
  if (!status.consented) {
    return (
      <div className="space-y-2">
        <ConsentBox status={status} busy={busy} onConsent={scan.consent} />
        {statusError && <p className="text-sm text-red-600">{statusError}</p>}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
        <span>
          Còn {status.remaining_today}/{status.daily_limit} lượt hôm nay (dùng chung quét ảnh và quét nhãn) · ảnh gửi
          tới {status.provider}, không lưu trên FitAI
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy || working}
          onClick={async () => {
            if (await scan.revoke()) onRevoked();
          }}
        >
          Rút lại đồng ý
        </Button>
      </div>
      {statusError && <p className="text-sm text-red-600">{statusError}</p>}
      {children(status)}
      {status.remaining_today === 0 && (
        <p className="text-sm text-amber-700">
          Bạn đã dùng hết lượt quét hôm nay. Lượt mới được tính lại lúc 0 giờ (giờ Việt Nam).
        </p>
      )}
    </div>
  );
}

/** Ô chọn / chụp ảnh: thu nhỏ rồi gọi onPhoto; lỗi đọc ảnh hoặc ảnh quá lớn → onError. Không giữ tệp. */
export function PhotoPicker({
  status,
  scanning,
  disabled,
  title,
  busyTitle,
  onPhoto,
  onError,
}: {
  status: PhotoScanStatus;
  scanning: boolean;
  disabled: boolean;
  title: string;
  busyTitle: string;
  onPhoto: (photo: Blob) => Promise<void>;
  onError: (message: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const off = disabled || scanning || status.remaining_today === 0;

  const pick = async (file: File) => {
    try {
      let photo: Blob;
      try {
        photo = await shrinkPhoto(file);
      } catch {
        // Trình duyệt không đọc được ảnh (vd. HEIC trên Chrome): gửi nguyên tệp nếu đúng loại và cỡ, server sẽ kiểm
        if (!status.accepted_types.includes(file.type)) {
          onError("Trình duyệt không đọc được ảnh này. Hãy chọn ảnh JPEG, PNG hoặc WebP.");
          return;
        }
        photo = file;
      }
      if (photo.size > status.max_bytes) {
        onError(`Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn ${(status.max_bytes / (1024 * 1024)).toLocaleString("vi-VN")} MB.`);
        return;
      }
      await onPhoto(photo);
    } finally {
      if (fileRef.current) fileRef.current.value = ""; // không giữ tệp trong ô chọn
    }
  };

  return (
    <label
      className={cn(
        "flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-4 py-5 text-sm",
        off ? "cursor-not-allowed border-gray-200 text-gray-400" : "border-brand-300 text-brand-800 hover:bg-brand-50/40"
      )}
    >
      <span className="font-medium">{scanning ? busyTitle : title}</span>
      <span className="text-xs text-gray-500">JPEG, PNG hoặc WebP; ảnh được thu nhỏ trước khi gửi</span>
      <input
        ref={fileRef}
        type="file"
        accept={status.accepted_types.join(",")}
        className="sr-only"
        disabled={off}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void pick(file);
        }}
      />
    </label>
  );
}
