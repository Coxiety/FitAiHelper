import { apiClient } from "./api-client";

export interface ChatSession {
  id: string;
  title: string | null;
  created_at: string;
}

/** Nguồn trích dẫn (đoạn tài liệu RAG) của một câu trả lời AI. */
export interface ChatSource {
  title: string;
  authors_org?: string | null;
  year?: number | string | null;
  /** Số trang PDF (đếm từ 1) */
  page?: number | null;
  /** Tham chiếu khi nguồn không có số trang, vd. "fdc_id 171477" (USDA) */
  ref?: string | null;
  /** Ghi chú nguồn số liệu (dòng quản trị viên nhập) — dữ liệu người nhập, chỉ hiển thị dạng văn bản thuần */
  note?: string | null;
}

export interface ChatWrite {
  kind: "meal" | "body_metric" | "workout";
  summary: string;
}

export const WRITE_LINKS: Record<ChatWrite["kind"], { href: string; label: string }> = {
  meal: { href: "/meals", label: "Mở Nhật ký" },
  body_metric: { href: "/dashboard", label: "Mở Tổng quan" },
  workout: { href: "/training", label: "Mở Tập luyện" },
};

export interface ChatMessage {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
  /** Mục agent vừa ghi ở lượt vừa gửi (không có trong lịch sử nạp lại từ DB) */
  writes?: ChatWrite[];
  created_at: string;
}

export interface SendChatRequest {
  message: string;
  session_id?: string;
}

export interface SendChatResponse {
  session_id: string;
  reply: string;
  sources: ChatSource[];
  writes?: ChatWrite[];
}

export const chatApi = {
  sendMessage: (data: SendChatRequest) =>
    apiClient.post<SendChatResponse>("/chat", data),

  getSessions: () => apiClient.get<ChatSession[]>("/chat/sessions"),

  getSessionMessages: (sessionId: string) =>
    apiClient.get<ChatMessage[]>(`/chat/sessions/${sessionId}/messages`),

  /** Xoá phiên của chính mình (kèm mọi tin nhắn). */
  deleteSession: (sessionId: string) => apiClient.delete<void>(`/chat/sessions/${sessionId}`),
};
