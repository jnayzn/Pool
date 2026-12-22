import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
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
import { builtinUrl } from "@/three/builtin";
import { usePageTitle } from "@/hooks/usePageTitle";

export interface Pick {
  itemId: string; // productId
  variantId: string;
}
export type Selection = Record<TryOnSlot, Pick | null>;

export function itemUrl(item: TryOnItem): string {
  if (item.version.fileUrl) return item.version.fileUrl;
  if (item.proceduralKey) return builtinUrl(item.proceduralKey);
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
  usePageTitle("Cabine d'essayage 3D");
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
    if (next.toString() !== params.toString()) setParams(next, { replace: true, preventScrollReset: true });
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
        image: variant.image,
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
            <img src={x.variant.image ?? ""} alt={`${x.item.productName} ${x.variant.colorName}`} className="photo aspect-square w-full rounded-[10px]" />
            <figcaption className="mt-2 text-sm font-semibold text-navy">
              {x.item.productName}, {x.variant.colorName.toLowerCase()}
              <span className="block text-muted">{formatTnd(x.variant.priceMillimes)}</span>
            </figcaption>
          </figure>
        ) : null,
      )}
    </div>
  );

  return (
    <div className="lg:flex lg:h-[calc(100dvh-72px-var(--bandeau,0px))]">
      <section className="h-[56svh] min-h-[340px] lg:h-full lg:w-[60%]" aria-label="Nageur en 3D">
        <TryOnViewer className="h-full w-full" goggles={gogglesSpec} cap={capSpec} fallback={fallbackGallery} onEquipState={onEquipState} />
      </section>

      <section className="flex flex-col bg-white lg:w-[40%]" aria-labelledby="cabine-titre">
        <div className="mx-auto w-full max-w-[600px] px-4 py-6 sm:px-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-10">
          <h1 id="cabine-titre" className="title-2 lg:!text-[2rem]">
            Cabine d'essayage 3D
          </h1>
          {failedSlot && (
            <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-[10px] border border-[#e5b94a] bg-[#fff7e0] p-3.5 text-[15px] text-[#5c4300]">
              <span>Le modèle n'a pas pu être chargé. La dernière sélection valide est conservée.</span>
              <button
                className="btn-ghost shrink-0 !px-4"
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
                <div key={i} className="h-40 animate-pulse rounded-[14px] bg-photo" />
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

              <p className="mt-6 text-sm leading-relaxed text-muted">
                L'aperçu sur un nageur type ne garantit ni la taille ni l'étanchéité sur votre visage.
              </p>
            </>
          )}
        </div>
        {catalog && (
          <div className="mx-auto w-full max-w-[600px] px-4 pb-6 sm:px-6 lg:px-10">
            <div className="border-t border-line pt-4">
              <div className="flex items-baseline justify-between" aria-live="polite">
                <span className="title-2 !text-2xl">Total</span>
                <span className="text-[1.75rem] font-extrabold tracking-tight text-navy" data-testid="tryon-total">{formatTnd(total)}</span>
              </div>
              <p className="text-sm text-muted">Hors livraison, calculée selon votre gouvernorat.</p>
              {outOfStock.length > 0 && (
                  <p className="mt-2 text-[15px] font-bold text-[#a32222]">
                    {outOfStock.map((x) => `${x!.item.productName} ${x!.variant.colorName}`).join(", ")} : en rupture de stock.
                  </p>
                )}
              <div className="mt-4 flex gap-3">
                <button className="btn-primary min-h-14 flex-1 !text-lg" onClick={addToCart} disabled={(!g && !c) || outOfStock.length > 0} data-testid="add-set-to-cart">
                  <Icon name="cart" className="h-6 w-6" /> Ajouter au panier
                </button>
                <button className="btn-ghost w-14 !px-0" onClick={saveConfig} disabled={!g && !c} aria-label="Enregistrer cet ensemble" title="Enregistrer cet ensemble">
                  <Icon name="heart" />
                </button>
              </div>
            </div>
          </div>
        )}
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
    <fieldset className="mt-6" data-testid={`slot-${slot}`}>
      <div className="flex items-center justify-between">
        <legend className="title-3">{title}</legend>
        {pick && (
          <button type="button" className="link text-sm" onClick={onRemove} data-testid={`remove-${slot}`}>
            Retirer
          </button>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3" role="radiogroup" aria-label={title}>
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
              aria-label={`${item.productName}, ${formatTnd(v.priceMillimes)}`}
              disabled={disabled}
              onClick={() => onChoose(slot, item)}
              className={`relative overflow-hidden rounded-[12px] bg-photo outline-2 transition-[outline-color] disabled:opacity-40 ${active ? "outline-turquoise" : "outline-transparent hover:outline-line"}`}
              title={disabled ? "Combinaison non validée avec l'autre équipement" : item.productName}
              data-testid={`pick-${item.productSlug}`}
            >
              {v.image && <img src={v.image} alt="" className="aspect-square w-full object-cover sm:aspect-[5/4]" />}
              {active && (
                <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-turquoise text-navy">
                  <Icon name="check" className="h-4 w-4" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex min-h-7 items-center justify-between gap-3">
        <span className="font-bold text-navy" data-testid={`label-${slot}`}>
          {selectedItem && selectedVariant ? `${selectedItem.productName}, ${selectedVariant.colorName.toLowerCase()}` : "Aucun article"}
          {loading && <span className="ml-2 text-sm font-normal text-muted">Chargement…</span>}
        </span>
        {selectedVariant && <span className="font-bold text-navy">{formatTnd(selectedVariant.priceMillimes)}</span>}
      </div>
      {selectedItem && (
        <div className="mt-2 flex flex-wrap gap-3 pl-0.5" role="radiogroup" aria-label={`Couleurs ${selectedItem.productName}`}>
          {selectedItem.variants.map((v) => {
            const on = v.id === selectedVariant?.id;
            const out = v.available <= 0;
            return (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={out ? `${v.colorName}, rupture de stock` : v.colorName}
                title={out ? `${v.colorName} (rupture de stock)` : v.colorName}
                onClick={() => onChoose(slot, selectedItem, v)}
                className={`relative h-9 w-9 overflow-hidden rounded-full border-2 border-white outline-2 ${on ? "outline-navy" : "outline-line hover:outline-navy/50"}`}
                style={{ background: v.colorHex }}
                data-testid={`color-${v.sku}`}
              >
                {out && <span className="absolute left-1/2 top-[-4px] h-[130%] w-[2px] rotate-45 bg-white shadow-[0_0_0_1px_#071b41]" aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
