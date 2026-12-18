import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { TryOnViewer } from "@/components/tryon/TryOnViewer";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { formatTnd } from "@/lib/money";
import type { TryOnCatalog, TryOnItem, TryOnSlot, TryOnVariant } from "@/lib/types";
import { tryOnSessionId } from "@/lib/session";
import { useApi } from "@/hooks/useApi";
import { useCart } from "@/store/cart";
import { useAuth } from "@/store/auth";
import type { EquipSpec, LoadState } from "@/three/runtime/Equipment";
import { placeholderUrl } from "@/three/runtime/gltfCache";

export interface Pick {
  itemId: string; // productId
  variantId: string;
}
export type Selection = Record<TryOnSlot, Pick | null>;

export function itemUrl(item: TryOnItem): string {
  if (item.version.fileUrl) return item.version.fileUrl;
  if (item.proceduralKey) return placeholderUrl(item.proceduralKey);
  return "";
}

export function resolve(catalog: TryOnCatalog, slot: TryOnSlot, pick: Pick | null) {
  if (!pick) return null;
  const items = slot === "goggles" ? catalog.goggles : catalog.caps;
  const item = items.find((i) => i.productId === pick.itemId);
  const variant = item?.variants.find((v) => v.id === pick.variantId);
  return item && variant ? { item, variant } : null;
}

export function isCompatible(catalog: TryOnCatalog, goggles: TryOnItem | null, cap: TryOnItem | null): boolean {
  if (!goggles || !cap) return true;
  const rule = catalog.compatibility.find((c) => c.gogglesModelId === goggles.modelId && c.capModelId === cap.modelId);
  return rule?.status !== "disabled";
}

function trackEvent(variantId: string, kind: "view" | "select") {
  api("/api/tryon/events", { method: "POST", json: { sessionId: tryOnSessionId(), variantId, kind } }).catch(() => undefined);
}

export default function CabinPage() {
  const { data: catalog, error, reload } = useApi<TryOnCatalog>("/api/tryon/catalog");
  const [params, setParams] = useSearchParams();
  const [selection, setSelection] = useState<Selection>({ goggles: null, cap: null });
  const lastValid = useRef<Selection>({ goggles: null, cap: null });
  const [loadState, setLoadState] = useState<Record<TryOnSlot, LoadState>>({
    goggles: { status: "idle", url: null },
    cap: { status: "idle", url: null },
  });
  const [failedSlot, setFailedSlot] = useState<TryOnSlot | null>(null);
  const attempted = useRef<Selection>({ goggles: null, cap: null });
  // Vrai pendant le retour à la dernière sélection valide après un échec : ce rechargement ne doit pas effacer l'alerte.
  const reverting = useRef<Record<TryOnSlot, boolean>>({ goggles: false, cap: false });
  const addMany = useCart((s) => s.addMany);
  const toast = useToast();
  const me = useAuth((s) => s.me);

  // Sélection initiale : paramètres d'URL (depuis une fiche produit) ou premier article de chaque catégorie
  useEffect(() => {
    if (!catalog) return;
    const fromParam = (slot: TryOnSlot, key: string): Pick | null => {
      const vid = params.get(key);
      const items = slot === "goggles" ? catalog.goggles : catalog.caps;
      if (vid) {
        const item = items.find((i) => i.variants.some((v) => String(v.id) === vid));
        const variant = item?.variants.find((v) => String(v.id) === vid);
        if (item && variant) return { itemId: item.productId, variantId: variant.id };
      }
      const first = items[0];
      return first ? { itemId: first.productId, variantId: first.variants[0].id } : null;
    };
    const initial = { goggles: fromParam("goggles", "lunettes"), cap: fromParam("cap", "bonnet") };
    setSelection(initial);
    lastValid.current = initial;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog]);

  const g = catalog ? resolve(catalog, "goggles", selection.goggles) : null;
  const c = catalog ? resolve(catalog, "cap", selection.cap) : null;

  // URL partageable de la configuration
  useEffect(() => {
    if (!catalog) return;
    const next = new URLSearchParams(params);
    if (selection.goggles) next.set("lunettes", String(selection.goggles.variantId));
    else next.delete("lunettes");
    if (selection.cap) next.set("bonnet", String(selection.cap.variantId));
    else next.delete("bonnet");
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, catalog]);

  const gogglesSpec: EquipSpec | null = useMemo(
    () =>
      g
        ? {
            slot: "goggles",
            id: `${g.variant.id}:${g.item.version.id}`,
            url: itemUrl(g.item),
            settings: g.item.version.settings,
            tintHex: g.variant.colorHex,
            capKey: c ? c.item.proceduralKey ?? "cap:unknown" : null,
          }
        : null,
    [g, c],
  );
  const capSpec: EquipSpec | null = useMemo(
    () =>
      c
        ? { slot: "cap", id: `${c.variant.id}:${c.item.version.id}`, url: itemUrl(c.item), settings: c.item.version.settings, tintHex: c.variant.colorHex }
        : null,
    [c],
  );

  const onEquipState = useCallback(
    (slot: TryOnSlot, s: LoadState) => {
      setLoadState((prev) => ({ ...prev, [slot]: s }));
      if (s.status === "ready") {
        if (reverting.current[slot]) reverting.current[slot] = false;
        else setFailedSlot((f) => (f === slot ? null : f));
        setSelection((cur) => {
          lastValid.current = { ...lastValid.current, [slot]: cur[slot] };
          return cur;
        });
      }
      if (s.status === "error") {
        // Conserver la dernière sélection valide et proposer de réessayer
        setFailedSlot(slot);
        reverting.current[slot] = true;
        setSelection((cur) => ({ ...cur, [slot]: lastValid.current[slot] }));
      }
    },
    [],
  );

  const choose = (slot: TryOnSlot, item: TryOnItem, variant?: TryOnVariant) => {
    const v = variant ?? item.variants.find((x) => x.id === selection[slot]?.variantId) ?? item.variants[0];
    const next = { itemId: item.productId, variantId: v.id };
    attempted.current = { ...attempted.current, [slot]: next };
    reverting.current[slot] = false;
    setFailedSlot((f) => (f === slot ? null : f));
    setSelection((s) => ({ ...s, [slot]: next }));
    trackEvent(v.id, "select");
  };
  const removeSlot = (slot: TryOnSlot) => setSelection((s) => ({ ...s, [slot]: null }));

  const total = (g?.variant.priceMillimes ?? 0) + (c?.variant.priceMillimes ?? 0);
  const outOfStock = [g, c].filter((x) => x && x.variant.available <= 0);

  const addToCart = () => {
    const lines = [g, c]
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .map(({ item, variant }) => ({
        variantId: variant.id,
        sku: variant.sku,
        productSlug: item.productSlug,
        productName: item.productName,
        variantLabel: variant.colorName,
        image: `/demo/${variant.sku.toLowerCase()}.svg`,
        unitPriceMillimes: variant.priceMillimes,
      }));
    if (lines.length === 0) return;
    addMany(lines);
    toast.show(lines.length === 2 ? "Lunettes et bonnet ajoutés au panier." : "Article ajouté au panier.", { href: "/panier", action: "Voir le panier" });
  };

  const saveConfig = async () => {
    if (!selection.goggles && !selection.cap) return;
    if (!me) {
      localStorage.setItem("aqua-last-config", JSON.stringify(selection));
      toast.show("Configuration gardée sur cet appareil. Connectez-vous pour la retrouver partout.", { href: "/connexion?suite=/cabine", action: "Se connecter" });
      return;
    }
    try {
      await api("/api/account/configurations", {
        method: "POST",
        json: {
          name: [g?.item.productName, c?.item.productName].filter(Boolean).join(" + "),
          gogglesVariantId: selection.goggles?.variantId ?? null,
          capVariantId: selection.cap?.variantId ?? null,
        },
      });
      toast.show("Configuration enregistrée dans votre espace client.", { href: "/compte", action: "Voir" });
    } catch (e) {
      toast.show((e as Error).message, { tone: "error" });
    }
  };

  if (error) {
    return (
      <div className="container-aqua py-16 text-center">
        <p className="text-lg font-semibold text-navy">La cabine n'a pas pu être chargée.</p>
        <p className="mt-1 text-muted">{error.message}</p>
        <button className="btn-primary mt-4" onClick={reload}>Réessayer</button>
      </div>
    );
  }

  const fallbackGallery = (
    <div className="grid grid-cols-2 gap-3" data-testid="fallback-gallery">
      {[g, c].map((x, i) =>
        x ? (
          <figure key={i} className="card p-3">
            <img src={`/demo/${x.variant.sku.toLowerCase()}.svg`} alt={`${x.item.productName} ${x.variant.colorName}`} className="aspect-square w-full rounded-xl bg-ice object-contain" />
            <figcaption className="mt-2 text-sm font-semibold text-navy">
              {x.item.productName} · {x.variant.colorName}
              <span className="block text-muted">{formatTnd(x.variant.priceMillimes)}</span>
            </figcaption>
          </figure>
        ) : null,
      )}
    </div>
  );

  const placeholder = Boolean(g?.item.placeholder || c?.item.placeholder || (!g && !c));

  return (
    <div className="lg:flex lg:h-[calc(100dvh-4rem)]">
      <section className="h-[58vh] min-h-[340px] lg:h-full lg:w-[60%]" aria-label="Nageur en 3D">
        <TryOnViewer className="h-full w-full" goggles={gogglesSpec} cap={capSpec} placeholder={placeholder} fallback={fallbackGallery} onEquipState={onEquipState} />
      </section>

      <section className="overflow-y-auto bg-white lg:w-[40%]" aria-labelledby="cabine-titre">
        <div className="mx-auto max-w-xl px-4 py-5 sm:px-6 lg:py-7">
          <h1 id="cabine-titre" className="text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">
            Cabine d'essayage 3D
          </h1>
          {failedSlot && (
            <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <span>Le modèle n'a pas pu être chargé. La dernière sélection valide est conservée.</span>
              <button
                className="btn-ghost !px-3 !py-1 text-sm"
                onClick={() => {
                  const retry = attempted.current[failedSlot];
                  reverting.current[failedSlot] = false;
                  setFailedSlot(null);
                  if (retry) setSelection((s) => ({ ...s, [failedSlot]: retry }));
                }}
              >
                Réessayer
              </button>
            </div>
          )}

          {!catalog ? (
            <div className="mt-6 space-y-4" aria-busy="true">
              {[0, 1].map((i) => (
                <div key={i} className="h-36 animate-pulse rounded-2xl bg-ice" />
              ))}
            </div>
          ) : (
            <>
              <SlotPicker
                title="Lunettes"
                slot="goggles"
                items={catalog.goggles}
                pick={selection.goggles}
                loading={loadState.goggles.status === "loading"}
                isDisabled={(item) => !isCompatible(catalog, item, c?.item ?? null)}
                onChoose={choose}
                onRemove={() => removeSlot("goggles")}
              />
              <SlotPicker
                title="Bonnets"
                slot="cap"
                items={catalog.caps}
                pick={selection.cap}
                loading={loadState.cap.status === "loading"}
                isDisabled={(item) => !isCompatible(catalog, g?.item ?? null, item)}
                onChoose={choose}
                onRemove={() => removeSlot("cap")}
              />

              <div className="mt-5 border-t border-navy/10 pt-4">
                <div className="flex items-baseline justify-between" aria-live="polite">
                  <span className="text-xl font-extrabold text-navy">Total</span>
                  <span className="text-2xl font-extrabold text-navy" data-testid="tryon-total">{formatTnd(total)}</span>
                </div>
                <p className="mt-1 text-xs text-muted">Hors frais de livraison, calculés selon votre gouvernorat. Prix vérifiés à la commande.</p>
                {outOfStock.length > 0 && (
                  <p className="mt-2 text-sm font-semibold text-red-700">
                    {outOfStock.map((x) => `${x!.item.productName} ${x!.variant.colorName}`).join(", ")} : en rupture de stock.
                  </p>
                )}
                <button className="btn-primary mt-4 w-full !py-3.5 text-lg" onClick={addToCart} disabled={(!g && !c) || outOfStock.length > 0} data-testid="add-set-to-cart">
                  <Icon name="cart" className="h-6 w-6" /> Ajouter au panier
                </button>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn-ghost flex-1 text-sm" onClick={saveConfig} disabled={!g && !c}>
                    <Icon name="save" className="h-4 w-4" /> Enregistrer la configuration
                  </button>
                  <Link to="/boutique" className="btn-ghost flex-1 text-sm">Voir toute la boutique</Link>
                </div>
                <p className="mt-4 rounded-xl bg-ice p-3 text-xs leading-relaxed text-navy/80">
                  <Icon name="info" className="mr-1 inline h-4 w-4 align-text-bottom" />
                  L'aperçu sur un nageur type ne garantit ni la taille ni l'étanchéité sur votre visage.
                </p>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function SlotPicker({
  title,
  slot,
  items,
  pick,
  loading,
  isDisabled,
  onChoose,
  onRemove,
}: {
  title: string;
  slot: TryOnSlot;
  items: TryOnItem[];
  pick: Pick | null;
  loading: boolean;
  isDisabled: (item: TryOnItem) => boolean;
  onChoose: (slot: TryOnSlot, item: TryOnItem, variant?: TryOnVariant) => void;
  onRemove: () => void;
}) {
  const selectedItem = items.find((i) => i.productId === pick?.itemId) ?? null;
  const selectedVariant = selectedItem?.variants.find((v) => v.id === pick?.variantId) ?? null;
  return (
    <fieldset className="mt-5" data-testid={`slot-${slot}`}>
      <div className="flex items-center justify-between">
        <legend className="text-lg font-bold text-navy">{title}</legend>
        {pick && (
          <button type="button" className="text-sm font-semibold text-turquoise-600 hover:underline" onClick={onRemove} data-testid={`remove-${slot}`}>
            Retirer
          </button>
        )}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2.5" role="radiogroup" aria-label={title}>
        {items.map((item) => {
          const active = item.productId === pick?.itemId;
          const disabled = isDisabled(item);
          const v = active && selectedVariant ? selectedVariant : item.variants[0];
          return (
            <button
              key={item.productId}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChoose(slot, item)}
              className={`relative rounded-2xl border-2 bg-ice/60 p-1.5 text-left transition hover:border-turquoise/60 disabled:opacity-40 ${active ? "border-turquoise bg-turquoise-50" : "border-transparent"}`}
              title={disabled ? "Combinaison non validée avec l'autre équipement" : `${item.productName} — ${formatTnd(v.priceMillimes)}`}
              data-testid={`pick-${item.productSlug}`}
            >
              {active && (
                <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-turquoise text-white">
                  <Icon name="check" className="h-3.5 w-3.5" />
                </span>
              )}
              <img src={`/demo/${v.sku.toLowerCase()}.svg`} alt="" className="aspect-[4/3] w-full object-contain" />
              <span className="mt-1 block truncate px-0.5 text-xs font-semibold text-navy">{item.productName}</span>
              <span className="block px-0.5 text-xs text-muted">{formatTnd(v.priceMillimes)}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex min-h-7 items-center justify-between text-sm">
        <span className="font-semibold text-navy" data-testid={`label-${slot}`}>
          {selectedItem && selectedVariant ? `${selectedItem.productName} · ${selectedVariant.colorName}` : "Aucun article"}
          {loading && <span className="ml-2 text-xs font-normal text-muted">chargement…</span>}
        </span>
        <span className="font-bold text-navy">{selectedVariant ? formatTnd(selectedVariant.priceMillimes) : "—"}</span>
      </div>
      {selectedItem && (
        <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label={`Couleurs ${selectedItem.productName}`}>
          {selectedItem.variants.map((v) => {
            const on = v.id === selectedVariant?.id;
            return (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChoose(slot, selectedItem, v)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? "border-navy bg-navy text-white" : "border-navy/15 text-navy hover:bg-ice"}`}
                data-testid={`color-${v.sku}`}
              >
                <span className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ background: v.colorHex }} aria-hidden />
                {v.colorName}
                {on && <Icon name="check" className="h-3 w-3" />}
                {v.available <= 0 && <span className="font-normal opacity-80">(rupture)</span>}
              </button>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
