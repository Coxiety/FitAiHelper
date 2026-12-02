/**
 * Lớp gọi API (tương đương frontend/src/lib/api-client.ts nhưng gọi thẳng backend theo EXPO_PUBLIC_API_URL).
 * - Gắn Authorization: Bearer <token> nếu đã đăng nhập (token giữ trong bộ nhớ, AuthContext nạp từ SecureStore).
 * - Lỗi luôn là ApiError: status 0 = lỗi mạng/hết thời gian chờ/thiếu cấu hình.
 * - 401 khi ĐÃ gửi token → gọi onUnauthorized (AuthContext đăng xuất). 401 của form đăng nhập không kích hoạt.
 * - Tải ảnh (multipart) đi qua XMLHttpRequest (requestMultipart), KHÔNG qua fetch: từ Expo SDK 58, fetch toàn cục là
 *   expo/fetch, không gửi được phần tệp dạng { uri, name, type } của React Native (ném lỗi trước khi gửi). Hai đường
 *   dùng chung phần đầu (URL, token) và phần xử lý mã lỗi (apiFailure).
 * KHÔNG log token hay nội dung response.
 */
import { apiConfig, REQUEST_TIMEOUT_MS } from "@/config";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const NETWORK_ERROR_MESSAGE = "Không kết nối được máy chủ. Kiểm tra Wi-Fi và địa chỉ API.";
export const TIMEOUT_MESSAGE = "Máy chủ không phản hồi, vui lòng thử lại.";
/** Lỗi phía app trước khi gửi được (không phải mất mạng): không đổ cho Wi-Fi. */
export const SEND_FAILED_MESSAGE = "Không gửi được yêu cầu từ ứng dụng. Vui lòng thử lại.";
const INVALID_DATA_MESSAGE = "Dữ liệu gửi lên không hợp lệ.";

let accessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/** `detail` của FastAPI: chuỗi (HTTPException) hoặc mảng lỗi kiểm dữ liệu (422) → câu chung. */
function messageFromBody(status: number, body: unknown): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (status === 422) return INVALID_DATA_MESSAGE;
  return `Lỗi máy chủ (HTTP ${status}).`;
}

/** Header chung (Accept + token nếu có) và token đã gửi (để so khi nhận 401). */
function baseHeaders(): { headers: Record<string, string>; sentToken: string | null } {
  const sentToken = accessToken;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`;
  return { headers, sentToken };
}

/** Mã lỗi HTTP → ApiError (dùng chung cho fetch và XHR). 401 với đúng token đã gửi → onUnauthorized. */
function apiFailure(status: number, errorBody: unknown, sentToken: string | null): ApiError {
  // Chỉ đăng xuất khi token đang dùng chính là token đã gửi (tránh đá phiên mới vì request cũ)
  if (status === 401 && sentToken && sentToken === accessToken) unauthorizedHandler?.();
  return new ApiError(status, messageFromBody(status, errorBody));
}

/** Lỗi mạng thật: RN fetch ném TypeError "Network request failed"; expo/fetch ném FetchError "fetch failed: …". */
function isConnectionFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return /network request failed/i.test(err.message) || err.message.startsWith("fetch failed");
}

/** Chỉ khi chạy dev: tên + câu lỗi và đường dẫn (bỏ query). KHÔNG log token, body, ảnh. */
function logSendFailure(method: string, endpoint: string, err: unknown): void {
  if (!__DEV__) return;
  const name = err instanceof Error ? err.name : typeof err;
  const message = err instanceof Error ? err.message.slice(0, 200) : "";
  console.warn(`[api] ${method} ${endpoint.split("?")[0]} không có phản hồi: ${name}: ${message}`);
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Đối tượng JSON, URLSearchParams cho form-urlencoded (đăng nhập), hoặc FormData (tải ảnh lên) */
  body?: unknown;
  signal?: AbortSignal;
  /** Thời gian chờ riêng (ms); mặc định REQUEST_TIMEOUT_MS. Chỉ /chat dùng lâu hơn (AI có thể mất tới ~30 giây). */
  timeoutMs?: number;
}

export async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  if (!apiConfig.ok) throw new ApiError(0, apiConfig.error);

  const { method = "GET", body, signal, timeoutMs = REQUEST_TIMEOUT_MS } = options;
  const isForm = body instanceof URLSearchParams;
  // FormData: để fetch tự đặt Content-Type multipart kèm boundary
  const isMultipart = typeof FormData !== "undefined" && body instanceof FormData;
  const { headers, sentToken } = baseHeaders();
  if (body !== undefined && !isMultipart) {
    headers["Content-Type"] = isForm ? "application/x-www-form-urlencoded" : "application/json";
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onOuterAbort = () => controller.abort();
  signal?.addEventListener("abort", onOuterAbort);

  let response: Response;
  try {
    response = await fetch(`${apiConfig.apiUrl}${endpoint}`, {
      method,
      headers,
      body:
        body === undefined ? undefined : isMultipart ? (body as FormData) : isForm ? body.toString() : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err; // người gọi tự huỷ: để nguyên AbortError
    if (timedOut) throw new ApiError(0, TIMEOUT_MESSAGE);
    logSendFailure(method, endpoint, err);
    throw new ApiError(0, isConnectionFailure(err) ? NETWORK_ERROR_MESSAGE : SEND_FAILED_MESSAGE);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onOuterAbort);
  }

  if (!response.ok) {
    const errorBody: unknown = await response.json().catch(() => null);
    throw apiFailure(response.status, errorBody, sentToken);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function parseJsonText(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * POST multipart/form-data bằng XMLHttpRequest (chỉ cho tải ảnh). XHR của React Native gửi được phần tệp dạng
 * { uri, name, type } và tự đặt Content-Type kèm boundary: KHÔNG tự đặt header đó.
 * Cùng URL, token, xử lý mã lỗi và câu lỗi như request(): hết giờ → TIMEOUT_MESSAGE; xhr.onerror → NETWORK_ERROR_MESSAGE.
 */
export function requestMultipart<T>(endpoint: string, form: FormData, timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<T> {
  if (!apiConfig.ok) return Promise.reject(new ApiError(0, apiConfig.error));
  const { apiUrl } = apiConfig;
  const { headers, sentToken } = baseHeaders();

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let timedOut = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      xhr.abort();
    }, timeoutMs);

    xhr.onload = () =>
      finish(() => {
        const { status } = xhr;
        if (status === 0) {
          reject(new ApiError(0, NETWORK_ERROR_MESSAGE));
          return;
        }
        const body = parseJsonText(xhr.responseText);
        if (status < 200 || status >= 300) {
          reject(apiFailure(status, body, sentToken));
          return;
        }
        if (status === 204) {
          resolve(undefined as T);
          return;
        }
        if (body === null) {
          // 2xx nhưng không đọc được JSON: báo lỗi thay vì trả undefined cho màn hình
          logSendFailure("POST", endpoint, new Error(`HTTP ${status}: phản hồi không phải JSON`));
          reject(new ApiError(status, messageFromBody(status, null)));
          return;
        }
        resolve(body as T);
      });
    xhr.onerror = () =>
      finish(() => {
        logSendFailure("POST", endpoint, new Error("xhr.onerror"));
        reject(new ApiError(0, NETWORK_ERROR_MESSAGE));
      });
    xhr.ontimeout = () => finish(() => reject(new ApiError(0, TIMEOUT_MESSAGE)));
    xhr.onabort = () => finish(() => reject(new ApiError(0, timedOut ? TIMEOUT_MESSAGE : NETWORK_ERROR_MESSAGE)));

    try {
      xhr.open("POST", `${apiUrl}${endpoint}`);
      for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
      xhr.send(form);
    } catch (err) {
      finish(() => {
        logSendFailure("POST", endpoint, err);
        reject(new ApiError(0, SEND_FAILED_MESSAGE));
      });
    }
  });
}

export const apiClient = {
  get: <T>(endpoint: string, signal?: AbortSignal) => request<T>(endpoint, { signal }),
  post: <T>(endpoint: string, body: unknown) => request<T>(endpoint, { method: "POST", body }),
  put: <T>(endpoint: string, body: unknown) => request<T>(endpoint, { method: "PUT", body }),
  patch: <T>(endpoint: string, body: unknown) => request<T>(endpoint, { method: "PATCH", body }),
  delete: <T>(endpoint: string) => request<T>(endpoint, { method: "DELETE" }),
  /** Gửi multipart (tải ảnh) qua XMLHttpRequest; timeoutMs riêng vì máy chủ còn gọi mô hình. */
  postForm: <T>(endpoint: string, form: FormData, timeoutMs?: number) => requestMultipart<T>(endpoint, form, timeoutMs),
};

/** Câu lỗi để hiện cho người dùng. */
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

/** Lỗi mạng/hết thời gian chờ/thiếu cấu hình (không phải lỗi do server trả). */
export function isNetworkError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 0;
}

/**
 * Giống friendlyError của web (AddMealForm): câu của server cho 404/422 (chuỗi), câu lỗi mạng cho status 0,
 * còn lại dùng câu chung.
 */
export function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof ApiError && (err.status === 0 || err.status === 404 || err.status === 422)) return err.message;
  return fallback;
}
