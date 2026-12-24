/**
 * Cấu hình địa chỉ backend. EXPO_PUBLIC_API_URL được Expo đóng vào bundle lúc build,
 * nên PHẢI đọc đúng dạng `process.env.EXPO_PUBLIC_API_URL` (không destructuring, không ngoặc vuông).
 * Không đoán địa chỉ khi thiếu: báo lỗi cấu hình rõ ràng.
 */

export type ApiConfig =
  | { ok: true; apiUrl: string; healthUrl: string; webUrl: string }
  | { ok: false; error: string; raw: string };

const API_PATH = /\/api\/v\d+$/;

function resolveWebUrl(rawWeb: string | undefined, apiUrl: string): string {
  const clean = (rawWeb ?? "").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^/\s]+/.test(clean)) return clean;
  const origin = apiUrl.replace(API_PATH, "");
  return origin.replace(/:8100$/, ":3100").replace(/:8000$/, ":3000");
}

export function parseApiUrl(raw: string | undefined, rawWeb?: string): ApiConfig {
  const value = (raw ?? "").trim().replace(/\/+$/, "");
  if (!value) {
    return { ok: false, raw: "", error: "Chưa đặt EXPO_PUBLIC_API_URL (xem mobile/.env.example)." };
  }
  if (!/^https?:\/\/[^/\s]+/.test(value)) {
    return { ok: false, raw: value, error: "EXPO_PUBLIC_API_URL phải bắt đầu bằng http:// hoặc https://." };
  }
  if (!API_PATH.test(value)) {
    return { ok: false, raw: value, error: "EXPO_PUBLIC_API_URL phải kết thúc bằng /api/v1." };
  }
  // GET /health nằm ở gốc backend (backend/main.py), không nằm dưới /api/v1
  return {
    ok: true,
    apiUrl: value,
    healthUrl: value.replace(API_PATH, "") + "/health",
    webUrl: resolveWebUrl(rawWeb, value),
  };
}

export const apiConfig: ApiConfig = parseApiUrl(process.env.EXPO_PUBLIC_API_URL, process.env.EXPO_PUBLIC_WEB_URL);

/** Thời gian chờ tối đa cho mỗi request (ms); quá hạn thì báo lỗi mạng thay vì treo. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** Riêng POST /chat: backend chờ AI tối đa 30 giây (AGENT_TIMEOUT_SECONDS) rồi còn lưu tin, nên chờ 60 giây. */
export const CHAT_TIMEOUT_MS = 60_000;

/** Riêng GET /training/daily-plan: backend chờ LLM lập kế hoạch tối đa 25 giây (AI_PLANNER_TIMEOUT_SECONDS) + dư. */
export const DAILY_PLAN_TIMEOUT_MS = 35_000;

/** Riêng GET /meals/summary: backend chờ LLM kiểm tra món tối đa 20 giây (MEAL_SAFETY_AI_TIMEOUT_SECONDS) + dư. */
export const MEAL_SUMMARY_TIMEOUT_MS = 25_000;
