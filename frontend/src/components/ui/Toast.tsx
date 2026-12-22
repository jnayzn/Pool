import { create } from "zustand";
import { Link } from "react-router";
import { Icon } from "./Icon";

interface ToastItem { id: number; text: string; href?: string; action?: string; tone?: "info" | "error" }
interface ToastState { items: ToastItem[]; show: (text: string, opts?: Omit<ToastItem, "id" | "text">) => void; dismiss: (id: number) => void }

let seq = 0;
export const useToast = create<ToastState>((set) => ({
  items: [],
  show: (text, opts = {}) => {
    const id = ++seq;
    set((s) => ({ items: [...s.items.slice(-2), { id, text, ...opts }] }));
    setTimeout(() => set((s) => ({ items: s.items.filter((t) => t.id !== id) })), 5000);
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

export function Toaster() {
  const { items, dismiss } = useToast();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} role="status" className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[12px] px-4 py-3.5 text-[15px] shadow-xl ${t.tone === "error" ? "bg-[#a32222] text-white" : "bg-navy text-white"}`}>
          <span className="flex-1">{t.text}</span>
          {t.href && t.action && (
            <Link to={t.href} className="font-bold text-turquoise underline-offset-2 hover:underline" onClick={() => dismiss(t.id)}>
              {t.action}
            </Link>
          )}
          <button aria-label="Fermer" onClick={() => dismiss(t.id)} className="opacity-70 hover:opacity-100">
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
