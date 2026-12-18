import { create } from "zustand";
import { api, ApiError } from "@/lib/api";
import type { AppConfig, Me } from "@/lib/apiTypes";

interface AuthState {
  me: Me | null;
  checked: boolean;
  config: AppConfig | null;
  refresh: () => Promise<void>;
  loadConfig: () => Promise<void>;
  login: (email: string, password: string) => Promise<Me>;
  register: (data: { email: string; password: string; fullName: string; phone: string }) => Promise<Me>;
  logout: () => Promise<void>;
}

export const useAuth = create<AuthState>((set) => ({
  me: null,
  checked: false,
  config: null,
  refresh: async () => {
    try {
      const me = await api<Me>("/api/auth/me");
      set({ me, checked: true });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) set({ me: null, checked: true });
      else set({ checked: true });
    }
  },
  loadConfig: async () => {
    try {
      set({ config: await api<AppConfig>("/api/config") });
    } catch {
      /* l'interface reste utilisable */
    }
  },
  login: async (email, password) => {
    const me = await api<Me>("/api/auth/login", { method: "POST", json: { email, password } });
    set({ me });
    return me;
  },
  register: async (data) => {
    const me = await api<Me>("/api/auth/register", { method: "POST", json: data });
    set({ me });
    return me;
  },
  logout: async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    set({ me: null });
  },
}));
