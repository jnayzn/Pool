import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useApi } from "@/hooks/useApi";
import { useQuote } from "@/hooks/useQuote";
import { Icon } from "@/components/ui/Icon";
import { api, ApiError } from "@/lib/api";
import type { GovernorateDto, OrderPublic, Quote } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import { NO_PHOTO } from "@/lib/tryon";
import type { Address } from "@/lib/types";
import { hasTryOnSession } from "@/lib/session";
import { useAuth } from "@/store/auth";
import { useCart } from "@/store/cart";
import { usePageTitle } from "@/hooks/usePageTitle";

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
  usePageTitle("Commande");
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
        <p className="title-2">Votre panier est vide</p>
        <Link to="/boutique" className="btn-primary mt-6">Retour à la boutique</Link>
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
      {touched && errors[key] && <p id={`${key}-err`} className="mt-1 text-[15px] text-[#a32222]">{errors[key]}</p>}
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
    <div className="container-aqua pt-8 lg:pt-12">
      <h1 className="title-1">Commande</h1>
      {!me && (
        <p className="mt-2 text-lg text-muted">
          Aucun compte n'est nécessaire. <Link to="/connexion?suite=/commande" className="link">Se connecter</Link> pour retrouver vos adresses.
        </p>
      )}
      <form onSubmit={submit} noValidate className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_400px] lg:gap-16">
        <div className="space-y-10">
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="title-3 mb-4 !text-xl">Coordonnées</legend>
            <div className="sm:col-span-2">{field("fullName", "Nom complet", { autoComplete: "name" })}</div>
            {field("phone", "Téléphone", { autoComplete: "tel", inputMode: "tel", placeholder: "20 123 456" })}
            {field("email", "E-mail (facultatif)", { autoComplete: "email", type: "email" })}
          </fieldset>
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="title-3 mb-4 !text-xl">Adresse de livraison</legend>
            {addresses && addresses.length > 1 && (
              <div className="sm:col-span-2">
                <label className="label" htmlFor="saved-address">Adresse enregistrée</label>
                <select id="saved-address" className="input" onChange={(e) => {
                  const a = addresses.find((x) => x.id === e.target.value);
                  if (a) setForm({ ...form, fullName: a.fullName, phone: a.phone, governorateCode: a.governorateCode, city: a.city, postalCode: a.postalCode, address: a.address });
                }}>
                  {addresses.map((a) => <option key={a.id} value={a.id}>{a.label}, {a.city}</option>)}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="governorateCode" className="label">Gouvernorat</label>
              <select id="governorateCode" className="input" value={form.governorateCode} onChange={(e) => setForm({ ...form, governorateCode: e.target.value })} aria-invalid={touched && Boolean(errors.governorateCode)}>
                <option value="">Choisir…</option>
                {governorates?.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.name} {g.shippingFeeMillimes === null ? "(livraison non disponible)" : `(${formatTnd(g.shippingFeeMillimes)})`}
                  </option>
                ))}
              </select>
              {touched && errors.governorateCode && <p className="mt-1 text-[15px] text-[#a32222]">{errors.governorateCode}</p>}
            </div>
            {field("city", "Ville", { autoComplete: "address-level2" })}
            {field("postalCode", "Code postal", { autoComplete: "postal-code", inputMode: "numeric", maxLength: 4 })}
            <div className="sm:col-span-2">{field("address", "Adresse", { autoComplete: "street-address" })}</div>
            {shippingBlocked && (
              <p role="alert" className="rounded-[10px] bg-[#fdecec] p-4 text-[15px] text-[#8d1f1f] sm:col-span-2" data-testid="shipping-blocked">
                Aucun tarif de livraison n'est encore configuré pour {gov?.name}. La commande ne peut pas être validée pour ce gouvernorat : contactez-nous ou choisissez une autre adresse.
              </p>
            )}
          </fieldset>
          <div>
            <p className="title-3 !text-xl">Paiement</p>
            <label className="mt-4 flex items-center gap-4 rounded-[12px] border-2 border-navy p-4">
              <input type="radio" checked readOnly />
              <span className="flex-1"><span className="block font-bold text-navy">Paiement à la livraison</span> En espèces, à la réception du colis.</span>
              <Icon name="cash" className="h-7 w-7 text-turquoise-600" />
            </label>
            <p className="mt-3 text-sm text-muted">Le paiement en ligne n'est pas encore proposé.</p>
          </div>
        </div>

        <aside className="h-fit rounded-[14px] bg-ice p-6 lg:sticky lg:top-24" aria-live="polite">
          <p className="title-3 !text-xl">Votre commande</p>
          <ul className="mt-4 space-y-3 text-[15px]">
            {(quote?.lines ?? []).map((l) => (
              <li key={l.variantId} className="flex items-center gap-3">
                <img src={lines.find((x) => x.variantId === l.variantId)?.image ?? NO_PHOTO} alt="" className="photo h-14 w-14 shrink-0 rounded-[10px]" />
                <span className="flex-1 leading-snug"><span className="font-bold text-navy">{l.productName}</span><span className="block text-muted">{l.variantLabel}, quantité {l.quantity}</span></span>
                <span className="font-bold text-navy">{formatTnd(l.lineTotalMillimes)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex gap-2">
            <label htmlFor="promo" className="sr-only">Code promo</label>
            <input id="promo" className="input" placeholder="Code promo" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} />
            <button type="button" className="btn-ghost !px-4" onClick={() => setAppliedPromo(promo.trim() || null)}>Appliquer</button>
          </div>
          {quote?.errors.filter((e) => e.code.startsWith("PROMO")).map((e) => <p key={e.code} className="mt-1.5 text-sm text-[#a32222]">{e.message}</p>)}
          <dl className="mt-5 space-y-2 border-t border-navy/15 pt-4 text-[15px]">
            <div className="flex justify-between"><dt>Sous-total</dt><dd data-testid="checkout-subtotal">{quote ? formatTnd(quote.subtotalMillimes) : "…"}</dd></div>
            {quote && quote.discountMillimes > 0 && <div className="flex justify-between text-[#0f6b46]"><dt>Remise {quote.promo?.code}</dt><dd>−{formatTnd(quote.discountMillimes)}</dd></div>}
            <div className="flex justify-between"><dt>Livraison</dt><dd data-testid="checkout-shipping">{quote?.shippingMillimes != null ? formatTnd(quote.shippingMillimes) : form.governorateCode ? "Non disponible" : "Selon le gouvernorat"}</dd></div>
            <div className="flex justify-between border-t border-navy/15 pt-3 text-xl font-extrabold text-navy"><dt>Total à payer</dt><dd data-testid="checkout-total">{quote?.totalMillimes != null ? formatTnd(quote.totalMillimes) : "À calculer"}</dd></div>
          </dl>
          {quote?.errors.filter((e) => !e.code.startsWith("PROMO")).map((e) => <p key={e.code} className="mt-2 text-[15px] text-[#a32222]">{e.message}</p>)}
          {diff && (
            <div role="alert" className="mt-3 rounded-[10px] border border-[#e5b94a] bg-[#fff7e0] p-4 text-[15px] text-[#5c4300]">
              <p className="font-bold">Votre panier a changé :</p>
              <ul className="list-inside list-disc">
                {diff.lines.filter((l) => l.priceChanged || l.problem).map((l) => (
                  <li key={l.variantId}>{l.productName} : {l.problem ? (l.problem === "STOCK_INSUFFICIENT" ? `stock disponible ${l.available}` : "indisponible") : `${formatTnd(l.previousUnitPriceMillimes ?? 0)} → ${formatTnd(l.unitPriceMillimes)}`}</li>
                ))}
              </ul>
              <p className="mt-1">Nouveau total : {diff.totalMillimes != null ? formatTnd(diff.totalMillimes) : "à calculer"}</p>
              <button type="button" className="btn-primary mt-3" onClick={acceptDiff}>Accepter et revalider</button>
            </div>
          )}
          {serverError && !diff && <p role="alert" className="mt-3 text-[15px] text-[#a32222]">{serverError}</p>}
          <button
            type="submit"
            className="btn-primary mt-5 min-h-[52px] w-full !text-base"
            disabled={submitting || loading || shippingBlocked || !quote || quote.totalMillimes === null || Boolean(diff)}
            data-testid="place-order"
          >
            {submitting ? "Envoi…" : "Confirmer la commande"}
          </button>
          <p className="mt-3 text-sm text-muted">En confirmant, vous acceptez les <Link to="/infos/conditions" className="underline">conditions de vente</Link>.</p>
        </aside>
      </form>
    </div>
  );
}
