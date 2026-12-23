import { apiClient } from "./api-client";

// Khớp backend/api/schemas/admin_users.py — chỉ xem; có email, không id / họ tên / hồ sơ / nội dung chat
export const USER_SORTS = ["last_active", "tenure", "sessions", "created"] as const;
export type UserSort = (typeof USER_SORTS)[number];
export const USER_SORT_LABELS: Record<UserSort, string> = {
  last_active: "Hoạt động gần nhất",
  tenure: "Gắn bó",
  sessions: "Số buổi tập",
  created: "Mới đăng ký",
};

export const USERS_PAGE_SIZE = 20;

export type UserStatus = "active" | "inactive" | "locked" | "new";

export interface AdminUserRow {
  email: string;
  created_on: string;
  last_active_on: string | null;
  tenure_days: number | null;
  days_since_active: number | null;
  workout_sessions: number;
  minutes_known: number;
  meals_logged: number;
  chat_messages: number;
  status: UserStatus;
}

export interface AdminUsersOverview {
  total: number;
  page: number;
  page_size: number;
  users_total: number;
  with_activity: number;
  avg_tenure_days: number | null;
  items: AdminUserRow[];
}

export const adminUsersApi = {
  overview: (sort: UserSort, page: number, pageSize = USERS_PAGE_SIZE) =>
    apiClient.get<AdminUsersOverview>(`/admin/users/overview?sort=${sort}&page=${page}&page_size=${pageSize}`),
};
