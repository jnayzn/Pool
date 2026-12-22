import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { CameraApi, ViewName } from "@/three/runtime/TryOnScene";
import type { EquipSpec, LoadState } from "@/three/runtime/Equipment";
import { Icon } from "@/components/ui/Icon";

const TryOnScene = lazy(() => import("@/three/runtime/TryOnScene").then((m) => ({ default: m.TryOnScene })));

export function detectWebGL(): boolean {
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(window.location.search).has("no3d")) return false;
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function isLowPowerDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency ?? 8;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.matchMedia("(pointer: coarse)").matches;
  return mobile || (mem !== undefined && mem <= 4) || cores <= 4;
}

class SceneBoundary extends Component<{ onError: (e: Error) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export interface TryOnViewerProps {
  goggles: EquipSpec | null;
  cap: EquipSpec | null;
  /** Galerie de secours si la 3D est indisponible. */
  fallback: ReactNode;
  onEquipState?: (slot: "goggles" | "cap", s: LoadState) => void;
  onUnavailable?: (reason: string) => void;
  className?: string;
  /** Mode compact (fiche produit) : moins de commandes. */
  compact?: boolean;
  children?: ReactNode;
}

const VIEW_BUTTONS: { v: ViewName; label: string }[] = [
  { v: "face", label: "Face" },
  { v: "profil", label: "Profil" },
  { v: "dos", label: "Dos" },
  { v: "plongee", label: "Plongée" },
];

export function TryOnViewer(props: TryOnViewerProps) {
  const [webgl] = useState(detectWebGL);
  const [failed, setFailed] = useState<string | null>(webgl ? null : "WebGL indisponible sur cet appareil ou ce navigateur.");
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [autoRotate, setAutoRotate] = useState(false);
  const [hint, setHint] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [lowPower] = useState(isLowPowerDevice);
  const api = useRef<CameraApi>(null);
  const box = useRef<HTMLDivElement>(null);

  const fail = useCallback(
    (reason: string) => {
      setFailed(reason);
      props.onUnavailable?.(reason);
    },
    [props],
  );

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && setFullscreen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  const toggleFullscreen = async () => {
    const el = box.current;
    if (!el) return;
    if (fullscreen) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      setFullscreen(false);
      return;
    }
    // iPhone (Safari) ne permet pas le plein écran d'un élément : on bascule en plein écran CSS.
    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        /* repli CSS ci-dessous */
      }
    }
    setFullscreen(true);
  };

  if (failed) {
    return (
      <div className={props.className} data-testid="tryon-fallback">
        <div className="flex h-full flex-col gap-4 overflow-y-auto bg-ice p-4 sm:p-6">
          <p role="status" className="rounded-[10px] bg-white p-4 text-[15px] text-navy">
            <strong>Vue 3D indisponible.</strong> {failed} Les photos, les prix et l'achat restent disponibles.
          </p>
          {props.fallback}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={box}
      className={`${props.className ?? ""} ${fullscreen ? "fixed inset-0 z-50 h-[100dvh] w-screen" : "relative"} overflow-hidden bg-[#2ba9bd]`}
      data-testid="tryon-viewer"
      onKeyDown={(e) => {
        // Navigation clavier : flèches = rotation par vues, +/- = zoom, 0 = réinitialiser
        if (e.key === "+" || e.key === "=") api.current?.zoom(0.85);
        else if (e.key === "-") api.current?.zoom(1.18);
        else if (e.key === "0") api.current?.reset();
      }}
    >
      <SceneBoundary onError={(e) => fail(`Erreur d'affichage 3D (${e.message}).`)}>
        <Suspense fallback={null}>
          <TryOnScene
            ref={api}
            goggles={props.goggles}
            cap={props.cap}
            autoRotate={autoRotate}
            reducedMotion={reducedMotion}
            lowPower={lowPower}
            onSwimmerProgress={setProgress}
            onSwimmerReady={() => setReady(true)}
            onSwimmerError={(e) => fail(`Le nageur n'a pas pu être chargé (${e.message}).`)}
            onEquipState={props.onEquipState}
            onInteract={() => setHint(false)}
            onContextLost={() => fail("Le contexte graphique a été perdu (mémoire GPU insuffisante).")}
          >
            {props.children}
          </TryOnScene>
        </Suspense>
      </SceneBoundary>

      {/* Image immédiate + progression pendant le chargement du nageur */}
      {!ready && (
        <div className="pointer-events-none absolute inset-0 grid place-items-end justify-center bg-[#2ba9bd] pb-20">
          <img src="/models/aqua/attente.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="relative w-64 rounded-[14px] bg-white p-4" role="status" aria-live="polite">
            <p className="flex justify-between text-sm font-bold text-navy">
              Le nageur arrive <span>{Math.round(progress * 100)} %</span>
            </p>
            {/* La ligne d'eau se déroule avec le téléchargement */}
            <div className="mt-3 h-3 overflow-hidden">
              <div className="lane transition-[width]" style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }} />
            </div>
          </div>
        </div>
      )}

      {/* Commandes superposées */}
      <div className="absolute left-3 top-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="chip min-h-11"
          aria-pressed={autoRotate}
          onClick={() => setAutoRotate((v) => !v)}
          title={autoRotate ? "Mettre en pause la rotation" : "Lancer la rotation automatique"}
        >
          <Icon name={autoRotate ? "pause" : "rotate"} className="h-4 w-4" />
          Vue 360°
        </button>
      </div>

      <div className="absolute right-3 top-3 flex flex-col gap-2">
        <button type="button" className="chip h-11 w-11 justify-center !p-0" onClick={toggleFullscreen} aria-label={fullscreen ? "Quitter le plein écran" : "Plein écran"} title={fullscreen ? "Quitter le plein écran" : "Plein écran"}>
          <Icon name={fullscreen ? "minimize" : "maximize"} className="h-5 w-5" />
        </button>
      </div>

      {!props.compact && (
        <div className="absolute bottom-4 left-16 right-3 flex justify-center sm:left-0 sm:right-0" role="group" aria-label="Vues prédéfinies">
          <div className="flex rounded-full bg-white/92 p-1 backdrop-blur">
            {VIEW_BUTTONS.map((b) => (
              <button key={b.v} type="button" className="min-h-10 rounded-full px-3.5 text-sm font-bold text-navy hover:bg-navy hover:text-white sm:px-4" onClick={() => api.current?.view(b.v)} data-view={b.v}>
                {b.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="absolute bottom-4 left-3 flex flex-col gap-2" role="group" aria-label="Zoom et réinitialisation">
        <button type="button" className="chip h-11 w-11 justify-center !p-0" aria-label="Zoomer" title="Zoomer" onClick={() => api.current?.zoom(0.82)}>
          <Icon name="plus" className="h-5 w-5" />
        </button>
        <button type="button" className="chip h-11 w-11 justify-center !p-0" aria-label="Dézoomer" title="Dézoomer" onClick={() => api.current?.zoom(1.22)}>
          <Icon name="minus" className="h-5 w-5" />
        </button>
        <button type="button" className="chip h-11 w-11 justify-center !p-0" aria-label="Réinitialiser la vue" title="Réinitialiser la vue" onClick={() => api.current?.reset()}>
          <Icon name="reset" className="h-5 w-5" />
        </button>
      </div>

      {hint && ready && (
        <div className={`pointer-events-none absolute inset-x-0 flex flex-col items-center gap-1 text-white ${props.compact ? "bottom-5" : "bottom-[76px]"}`}>
          <svg viewBox="0 0 320 64" className="w-[min(58%,340px)]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M126 53C62 49 10 38 10 24 10 16 26 9 52 5M194 53c64-4 116-15 116-29 0-8-16-15-42-19" />
            <path d="M114 44l13 9-14 8M206 44l-13 9 14 8" />
          </svg>
          <span className="rounded-full bg-navy/75 px-4 py-1.5 text-sm font-bold">Glissez pour faire tourner</span>
        </div>
      )}
    </div>
  );
}
