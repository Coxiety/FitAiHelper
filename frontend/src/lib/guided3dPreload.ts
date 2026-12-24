/**
 * Tải trước khung 3D của bài hướng dẫn từng bước (trang Tập luyện) để lần đầu mở bài khởi động / giãn cơ không phải chờ.
 * File này KHÔNG import three: chỉ gọi import() của chunk GuidedStep3D (cùng chunk mà next/dynamic dùng) và tải file
 * nhân vật .fbx thành ArrayBuffer giữ trong bộ nhớ (GuidedStep3D đọc lại bằng FBXLoader.parse, không tải lần hai).
 * Chỉ được gọi từ GuidedRoutinesSection (trang /training): lúc trình duyệt rảnh, hoặc khi rê chuột / chạm thẻ bài có 3D.
 */
import { CHARACTER_MODEL_URL } from "@/lib/exercise3d";

let modulePromise: Promise<unknown> | null = null;
let characterPromise: Promise<ArrayBuffer | null> | null = null;

/** ArrayBuffer của file nhân vật (tải một lần, dùng chung); null nếu tải lỗi (lần gọi sau sẽ thử lại). */
export function characterBuffer(): Promise<ArrayBuffer | null> {
  if (!characterPromise) {
    characterPromise = fetch(CHARACTER_MODEL_URL)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null)
      .then((buf) => {
        if (!buf) characterPromise = null;
        return buf;
      });
  }
  return characterPromise;
}

/** Nạp trước chunk GuidedStep3D (three, FBXLoader, bộ dựng động tác) và file nhân vật. Gọi nhiều lần không sao. */
export function preloadGuided3D(): void {
  if (typeof window === "undefined") return;
  if (!modulePromise) {
    modulePromise = import("@/components/training/GuidedStep3D").catch(() => {
      modulePromise = null;
    });
  }
  void characterBuffer();
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/** Chạy `fn` khi trình duyệt rảnh (requestIdleCallback; không có thì setTimeout). Trả về hàm huỷ. */
export function whenIdle(fn: () => void, timeoutMs = 3000): () => void {
  if (typeof window === "undefined") return () => {};
  const w = window as IdleWindow;
  if (w.requestIdleCallback && w.cancelIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout: timeoutMs });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(fn, Math.min(timeoutMs, 1500));
  return () => window.clearTimeout(id);
}

/** Lên lịch tải trước khi trang đã hiển thị và trình duyệt rảnh. Trả về hàm huỷ (gọi khi rời trang). */
export function scheduleGuided3DPreload(): () => void {
  return whenIdle(preloadGuided3D, 4000);
}
