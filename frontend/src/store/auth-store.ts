import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";
import type { User } from "@/lib/auth";

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  /** true khi đã khôi phục xong trạng thái đăng nhập từ localStorage (kể cả trống hoặc đọc lỗi). Không lưu. */
  hydrated: boolean;
  setAuth: (user: User, token: string) => void;
  logout: () => void;
  setHydrated: () => void;
}

type PersistedAuth = Pick<AuthState, "token" | "user" | "isAuthenticated">;

/** Storage KHÔNG BAO GIỜ ném lỗi (server không có window, trình duyệt chặn lưu trữ, JSON hỏng → coi như trống).
 *  Cần vậy vì nhánh lỗi của persist (zustand 5) chạy lúc store đang khởi tạo và trả lại state ban đầu, làm mất
 *  `hydrated: true`; còn nhánh thành công luôn giữ state sau onRehydrateStorage. */
const safeLocalStorage: PersistStorage<PersistedAuth> = {
  getItem: (name) => {
    try {
      const raw = typeof window === "undefined" ? null : window.localStorage.getItem(name);
      return raw === null ? null : (JSON.parse(raw) as StorageValue<PersistedAuth>);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      if (typeof window !== "undefined") window.localStorage.setItem(name, JSON.stringify(value));
    } catch {
      /* bỏ qua: không lưu được thì chỉ mất đăng nhập khi tải lại */
    }
  },
  removeItem: (name) => {
    try {
      if (typeof window !== "undefined") window.localStorage.removeItem(name);
    } catch {
      /* bỏ qua */
    }
  },
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      hydrated: false,

      setAuth: (user, token) => {
        if (typeof window !== "undefined") {
          localStorage.setItem("access_token", token);
        }
        set({ user, token, isAuthenticated: true });
      },

      logout: () => {
        if (typeof window !== "undefined") {
          localStorage.removeItem("access_token");
        }
        set({ user: null, token: null, isAuthenticated: false });
      },

      setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: "fitai-auth",
      storage: safeLocalStorage,
      partialize: (state) => ({ token: state.token, user: state.user, isAuthenticated: state.isAuthenticated }),
      // Hàm trả về được gọi khi khôi phục xong (có dữ liệu hoặc storage trống; storage trên không ném lỗi).
      // Dùng `state` ban đầu (có setHydrated) thay vì đối số của callback (đối số này là undefined nếu lỗi).
      onRehydrateStorage: (state) => () => state.setHydrated(),
    }
  )
);
