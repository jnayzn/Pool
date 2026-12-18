import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/* ------------------------------------------------------------------ en-tête de page */

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold text-navy">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ états */

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-navy/10 ${className}`} aria-hidden="true" />;
}

export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="card p-4" role="status" aria-label="Chargement…">
      <span className="sr-only">Chargement…</span>
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, c) => (
              <Skeleton key={c} className="h-5" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, icon = "box" }: { title: string; children?: ReactNode; icon?: string }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      <Icon name={icon} className="h-8 w-8 text-turquoise" />
      <p className="font-bold text-navy">{title}</p>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <Icon name="info" className="h-5 w-5 shrink-0" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button type="button" className="font-bold underline underline-offset-2" onClick={onRetry}>
          Réessayer
        </button>
      )}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "success"; children: ReactNode }) {
  const cls =
    tone === "warning"
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : tone === "success"
        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
        : "border-pool/20 bg-ice text-navy";
  return (
    <div className={`flex gap-3 rounded-xl border px-4 py-3 text-sm ${cls}`}>
      <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="flex-1">{children}</div>
    </div>
  );
}

const BADGE_TONES = {
  neutral: "bg-navy/5 text-navy",
  info: "bg-ice text-pool",
  success: "bg-emerald-100 text-emerald-800",
  warning: "bg-amber-100 text-amber-900",
  danger: "bg-red-100 text-red-800",
  accent: "bg-turquoise-50 text-turquoise-600",
} as const;

export function Badge({ tone = "neutral", children, title }: { tone?: keyof typeof BADGE_TONES; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${BADGE_TONES[tone]}`}>
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ tableaux */

export function DataTable({ children, caption }: { children: ReactNode; caption?: string }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_th]:px-4 [&_th]:py-3 [&_th]:text-xs [&_th]:font-bold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted [&_tbody_tr]:border-t [&_tbody_tr]:border-navy/5">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export function Pagination({ page, pageCount, onPage }: { page: number; pageCount: number; onPage: (p: number) => void }) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-center gap-3 text-sm">
      <button type="button" className="btn-ghost px-3 py-1.5" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Précédent
      </button>
      <span>
        Page {page} / {pageCount}
      </span>
      <button type="button" className="btn-ghost px-3 py-1.5" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
        Suivant
      </button>
    </nav>
  );
}

/* ------------------------------------------------------------------ formulaires */

export function Field({
  label,
  error,
  hint,
  children,
  htmlFor,
  required,
  className = "",
}: {
  label: string;
  error?: string | null;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor: string;
  required?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="label">
        {label}
        {required && (
          <span className="text-red-700" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && (
        <p id={`${htmlFor}-error`} className="mt-1 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** Attributs ARIA d'un champ en erreur. */
export const invalid = (id: string, error?: string | null) =>
  error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};

/* ------------------------------------------------------------------ boîte de dialogue */

export function Modal({
  open,
  title,
  onClose,
  children,
  wide = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? "max-w-2xl" : "max-w-md"} rounded-2xl p-0 text-ink shadow-2xl backdrop:bg-navy/50`}
    >
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-lg font-extrabold text-navy">
              {title}
            </h2>
            <button type="button" aria-label="Fermer" className="rounded-full p-1 text-muted hover:bg-ice" onClick={onClose}>
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  /** Demande un motif (obligatoire si `reasonRequired`). */
  reason?: boolean;
  reasonRequired?: boolean;
  reasonLabel?: string;
}

/**
 * Confirmation asynchrone : `const ok = await confirm({...})`.
 * Avec `reason`, renvoie le motif saisi (chaîne) ou `null` si annulé.
 */
export function useConfirm() {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: string | null) => void }) | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const reasonId = useId();

  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<string | null>((resolve) => {
        setReason("");
        setErr(null);
        setState({ ...opts, resolve });
      }),
    [],
  );

  const close = (value: string | null) => {
    state?.resolve(value);
    setState(null);
  };

  const element = (
    <Modal open={state !== null} title={state?.title ?? ""} onClose={() => close(null)}>
      {state && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (state.reason && state.reasonRequired && reason.trim().length < 3) {
              setErr("Indiquez un motif (3 caractères minimum).");
              return;
            }
            close(reason.trim());
          }}
        >
          {state.message && <div className="mb-4 text-sm text-muted">{state.message}</div>}
          {state.reason && (
            <Field label={state.reasonLabel ?? "Motif"} htmlFor={reasonId} error={err} required={state.reasonRequired} className="mb-4">
              <textarea id={reasonId} className="input min-h-20" value={reason} autoFocus onChange={(e) => setReason(e.target.value)} {...invalid(reasonId, err)} />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => close(null)}>
              Annuler
            </button>
            <button type="submit" autoFocus={!state.reason} className={state.danger ? "btn bg-red-700 text-white hover:bg-red-800" : "btn-primary"}>
              {state.confirmLabel ?? "Confirmer"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );

  return { confirm, element };
}

/* ------------------------------------------------------------------ divers */

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} aria-hidden="true" />;
}

export function SearchInput({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  const id = useId();
  return (
    <div className="relative min-w-56 flex-1">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input id={id} type="search" className="input pl-9" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Valeur différée (recherche) pour éviter une requête par frappe. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}
