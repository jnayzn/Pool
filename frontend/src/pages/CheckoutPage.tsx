import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useApi } from "@/hooks/useApi";
import { useQuote } from "@/hooks/useQuote";
import { api, ApiError } from "@/lib/api";
import type { GovernorateDto, OrderPublic, Quote } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import type { Address } from "@/lib/types";
import { hasTryOnSession } from "@/lib/session";
import { useAuth } from "@/store/auth";
import { useCart } from "@/store/cart";

interface Form {
  fullName: string;
  phone: string;
  email: string;
  governorateCode: string;
  city: string;
  postalCode: string;
  address: string;
}
const EMPTY: Form = { fullName: "", phone: "", email: "", governorateCode: "", city: "", postalCode: "", address: "" };

function validate(f: Form): Partial<Record<keyof Form, string>> {
  const e: Partial<Record<keyof Form, string>> = {};
  if (f.fullName.trim().length < 3) e.fullName = "Indiquez votre nom complet.";
  const digits = f.phone.replace(/\D/g, "").replace(/^216/, "");
  if (digits.length !== 8) e.phone = "Numéro tunisien à 8 chiffres (ex. 20 123 456).";
  if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) e.email = "Adresse e-mail invalide.";
  if (!f.governorateCode) e.governorateCode = "Choisissez votre gouvernorat.";
  if (f.city.trim().length < 2) e.city = "Indiquez votre ville.";
  if (!/^\d{4}$/.test(f.postalCode.trim())) e.postalCode = "Code postal à 4 chiffres.";
  if (f.address.trim().length < 6) e.address = "Indiquez une adresse de livraison précise.";
  return e;
}

export default function CheckoutPage() {
  const { lines, clear, syncPrices } = useCart();
  const me = useAuth((s) => s.me);
  const navigate = useNavigate();
  const { data: governorates } = useApi<GovernorateDto[]>("/api/governorates");
  const { data: addresses } = useApi<Address[]>(me ? "/api/account/addresses" : null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [promo, setPromo] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [diff, setDiff] = useState<Quote | null>(null);
  // Clé d'idempotence fixée à l'ouverture du formulaire : un double envoi renvoie la même commande.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { quote, loading } = useQuote(lines, form.governorateCode || null, appliedPromo);

  useEffect(() => {
    if (me) setForm((f) => ({ ...f, fullName: f.fullName || me.fullName, phone: f.phone || me.phone, email: f.email || me.email }));
  }, [me]);
  useEffect(() => {
    const def = addresses?.find((a) => a.isDefault) ?? addresses?.[0];
    if (def) setForm((f) => (f.address ? f : { ...f, fullName: def.fullName, phone: def.phone, governorateCode: def.governorateCode, city: def.city, postalCode: def.postalCode, address: def.address }));
  }, [addresses]);

  const errors = useMemo(() => validate(form), [form]);
  const gov = governorates?.find((g) => g.code === form.governorateCode);
  const shippingBlocked = Boolean(gov && gov.shippingFeeMillimes === null);

  if (lines.length === 0) {
    return (
      <div className="container-aqua py-20 text-center">
        <p className="text-xl font-bold text-navy">Votre panier est vide.</p>
        <Link to="/boutique" className="btn-primary mt-4">Retour à la boutique</Link>
      </div>
    );
  }

  const field = (key: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={key} className="label">{label}</label>
      <input
        id={key}
        name={key}
        className="input"
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        aria-invalid={touched && Boolean(errors[key])}
        aria-describedby={errors[key] ? `${key}-err` : undefined}
        {...props}
      />
      {touched && errors[key] && <p id={`${key}-err`} className="mt-1 text-sm text-red-700">{errors[key]}</p>}
    </div>
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setServerError(null);
    if (Object.keys(errors).length > 0 || submitting || !quote || quote.totalMillimes === null) return;
    setSubmitting(true);
    try {
      const res = await api<{ order: OrderPublic }>("/api/orders", {
        method: "POST",
        json: {
          idempotencyKey,
          items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, expectedUnitPriceMillimes: l.unitPriceMillimes })),
          customer: { ...form, email: form.email.trim() || null },
          promoCode: appliedPromo,
          paymentMethod: "cod",
          expectedTotalMillimes: quote.totalMillimes,
          tryonSessionId: hasTryOnSession(),
        },
      });
      clear();
      navigate(`/commande/confirmation/${res.order.number}?token=${encodeURIComponent(res.order.trackingToken)}`, { state: { order: res.order } });
    } catch (err) {
      const ex = err as ApiError;
      const q = (ex.details?.quote as Quote | undefined) ?? null;
      if (q && ["PRICE_CHANGED", "TOTAL_CHANGED", "STOCK_INSUFFICIENT"].includes(ex.code)) setDiff(q);
      setServerError(ex.message);
      setSubmitting(false);
    }
  };

  const acceptDiff = () => {
    if (!diff) return;
    syncPrices(diff.lines.map((l) => ({ variantId: l.variantId, unitPriceMillimes: l.unitPriceMillimes })));
    setDiff(null);
    setServerError(null);
  };

  return (
    <div className="container-aqua py-8">
      <h1 className="text-3xl font-extrabold text-navy">Commande</h1>
      {!me && (
        <p className="mt-2 text-sm text-muted">
          Commande sans compte. <Link to="/connexion?suite=/commande" className="font-semibold text-turquoise-600 hover:underline">Se connecter</Link> pour retrouver vos adresses.
        </p>
      )}
      <form onSubmit={submit} noValidate className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <fieldset className="card grid gap-4 p-5 sm:grid-cols-2">
            <legend className="sr-only">Coordonnées</legend>
            <div className="sm:col-span-2">{field("fullName", "Nom complet", { autoComplete: "name" })}</div>
            {field("phone", "Téléphone", { autoComplete: "tel", inputMode: "tel", placeholder: "20 123 456" })}
            {field("email", "E-mail (facultatif)", { autoComplete: "email", type: "email" })}
          </fieldset>
          <fieldset className="card grid gap-4 p-5 sm:grid-cols-2">
            <legend className="sr-only">Adresse de livraison</legend>
            {addresses && addresses.length > 1 && (
              <div className="sm:col-span-2">
                <label className="label" htmlFor="saved-address">Adresse enregistrée</label>
                <select id="saved-address" className="input" onChange={(e) => {
                  const a = addresses.find((x) => x.id === e.target.value);
                  if (a) setForm({ ...form, fullName: a.fullName, phone: a.phone, governorateCode: a.governorateCode, city: a.city, postalCode: a.postalCode, address: a.address });
                }}>
                  {addresses.map((a) => <option key={a.id} value={a.id}>{a.label} — {a.city}</option>)}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="governorateCode" className="label">Gouvernorat</label>
              <select id="governorateCode" className="input" value={form.governorateCode} onChange={(e) => setForm({ ...form, governorateCode: e.target.value })} aria-invalid={touched && Boolean(errors.governorateCode)}>
                <option value="">— Choisir —</option>
                {governorates?.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.name} {g.shippingFeeMillimes === null ? "(livraison non disponible)" : `— ${formatTnd(g.shippingFeeMillimes)}`}
                  </option>
                ))}
              </select>
              {touched && errors.governorateCode && <p className="mt-1 text-sm text-red-700">{errors.governorateCode}</p>}
            </div>
            {field("city", "Ville", { autoComplete: "address-level2" })}
            {field("postalCode", "Code postal", { autoComplete: "postal-code", inputMode: "numeric", maxLength: 4 })}
            <div className="sm:col-span-2">{field("address", "Adresse", { autoComplete: "street-address" })}</div>
            {shippingBlocked && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 sm:col-span-2" data-testid="shipping-blocked">
                Aucun tarif de livraison n'est encore configuré pour {gov?.name}. La commande ne peut pas être validée pour ce gouvernorat : contactez-nous ou choisissez une autre adresse.
              </p>
            )}
          </fieldset>
          <div className="card p-5">
            <p className="font-bold text-navy">Paiement</p>
            <label className="mt-2 flex items-center gap-2 rounded-xl border-2 border-turquoise bg-turquoise-50 p-3">
              <input type="radio" checked readOnly /> <span className="font-semibold">Paiement à la livraison</span> — en espèces, à la réception du colis.
            </label>
            <p className="mt-2 text-xs text-muted">Le paiement en ligne est prévu en extension ; il n'est pas encore proposé.</p>
          </div>
        </div>

        <aside className="card h-fit p-5" aria-live="polite">
          <p className="font-bold text-navy">Récapitulatif</p>
          <ul className="mt-3 space-y-2 text-sm">
            {(quote?.lines ?? []).map((l) => (
              <li key={l.variantId} className="flex justify-between gap-2">
                <span>{l.quantity} × {l.productName} <span className="text-muted">({l.variantLabel})</span></span>
                <span className="font-semibold">{formatTnd(l.lineTotalMillimes)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <label htmlFor="promo" className="sr-only">Code promo</label>
            <input id="promo" className="input !py-1.5 text-sm" placeholder="Code promo" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} />
            <button type="button" className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => setAppliedPromo(promo.trim() || null)}>Appliquer</button>
          </div>
          {quote?.errors.filter((e) => e.code.startsWith("PROMO")).map((e) => <p key={e.code} className="mt-1 text-xs text-red-700">{e.message}</p>)}
          <dl className="mt-4 space-y-1.5 border-t border-navy/10 pt-3 text-sm">
            <div className="flex justify-between"><dt>Sous-total</dt><dd data-testid="checkout-subtotal">{quote ? formatTnd(quote.subtotalMillimes) : "…"}</dd></div>
            {quote && quote.discountMillimes > 0 && <div className="flex justify-between text-emerald-700"><dt>Remise {quote.promo?.code}</dt><dd>−{formatTnd(quote.discountMillimes)}</dd></div>}
            <div className="flex justify-between"><dt>Livraison</dt><dd data-testid="checkout-shipping">{quote?.shippingMillimes != null ? formatTnd(quote.shippingMillimes) : form.governorateCode ? "—" : "Choisissez un gouvernorat"}</dd></div>
            <div className="flex justify-between border-t border-navy/10 pt-2 text-lg font-extrabold text-navy"><dt>Total à payer</dt><dd data-testid="checkout-total">{quote?.totalMillimes != null ? formatTnd(quote.totalMillimes) : "—"}</dd></div>
          </dl>
          {quote?.errors.filter((e) => !e.code.startsWith("PROMO")).map((e) => <p key={e.code} className="mt-2 text-sm text-red-700">{e.message}</p>)}
          {diff && (
            <div role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-bold">Votre panier a changé :</p>
              <ul className="list-inside list-disc">
                {diff.lines.filter((l) => l.priceChanged || l.problem).map((l) => (
                  <li key={l.variantId}>{l.productName} : {l.problem ? (l.problem === "STOCK_INSUFFICIENT" ? `stock disponible ${l.available}` : "indisponible") : `${formatTnd(l.previousUnitPriceMillimes ?? 0)} → ${formatTnd(l.unitPriceMillimes)}`}</li>
                ))}
              </ul>
              <p className="mt-1">Nouveau total : {diff.totalMillimes != null ? formatTnd(diff.totalMillimes) : "—"}</p>
              <button type="button" className="btn-primary mt-2 !py-1.5 text-sm" onClick={acceptDiff}>Accepter et revalider</button>
            </div>
          )}
          {serverError && !diff && <p role="alert" className="mt-3 text-sm text-red-700">{serverError}</p>}
          <button
            type="submit"
            className="btn-primary mt-4 w-full !py-3"
            disabled={submitting || loading || shippingBlocked || !quote || quote.totalMillimes === null || Boolean(diff)}
            data-testid="place-order"
          >
            {submitting ? "Envoi…" : "Confirmer la commande"}
          </button>
          <p className="mt-2 text-xs text-muted">En confirmant, vous acceptez les <Link to="/infos/conditions" className="underline">conditions de vente</Link>.</p>
        </aside>
      </form>
    </div>
  );
}
