import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router";
import { OrderView } from "@/components/OrderView";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { ORDER_STATUS_LABELS, type GovernorateDto, type OrderPublic } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import { NO_PHOTO } from "@/lib/tryon";
import type { Address } from "@/lib/types";
import { useAuth } from "@/store/auth";
import { usePageTitle } from "@/hooks/usePageTitle";

interface Fav { productId: string; slug: string; name: string; available: boolean; priceFromMillimes: number; image: string | null }
interface ConfigVariant { variantId: string; sku: string; productName: string; productSlug: string; colorName: string; colorHex: string; priceMillimes: number; available: number; active: boolean }
interface Config { id: string; name: string; goggles: ConfigVariant | null; cap: ConfigVariant | null; createdAt: string }

const TABS = [
  ["commandes", "Commandes"],
  ["configurations", "Ensembles 3D"],
  ["favoris", "Favoris"],
  ["adresses", "Adresses"],
] as const;

export default function AccountPage() {
  usePageTitle("Mon espace");
  const { me, checked, logout } = useAuth();
  const { tab = "commandes" } = useParams();
  const navigate = useNavigate();
  useEffect(() => {
    if (checked && !me) navigate("/connexion?suite=/compte", { replace: true });
  }, [checked, me, navigate]);
  if (!me) return <div className="container-aqua py-16 text-muted">Chargement…</div>;
  return (
    <div className="container-aqua pt-8 lg:pt-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="title-1">Bonjour {me.fullName.split(" ")[0]}</h1>
          <p className="mt-1 text-lg text-muted">{me.email}</p>
        </div>
        <button className="btn-ghost" onClick={async () => { await logout(); navigate("/"); }}><Icon name="logout" /> Se déconnecter</button>
      </div>
      <nav className="mt-7 flex gap-7 overflow-x-auto border-b border-line [scrollbar-width:none]" aria-label="Espace client">
        {TABS.map(([k, l]) => (
          <NavLink key={k} to={`/compte/${k}`} className={() => `-mb-px whitespace-nowrap border-b-[3px] py-3 font-bold ${tab === k ? "border-turquoise text-navy" : "border-transparent text-muted hover:text-navy"}`}>{l}</NavLink>
        ))}
      </nav>
      <div className="mt-8">
        {tab === "commandes" && <Orders />}
        {tab === "configurations" && <Configurations />}
        {tab === "favoris" && <Favorites />}
        {tab === "adresses" && <Addresses />}
      </div>
    </div>
  );
}

function Empty({ text, to, action }: { text: string; to: string; action: string }) {
  return (
    <div className="py-10">
      <p className="text-lg text-muted">{text}</p>
      <Link to={to} className="btn-primary mt-5">{action}</Link>
    </div>
  );
}

function Orders() {
  const { data } = useApi<OrderPublic[] | { results: OrderPublic[] }>("/api/account/orders");
  const [open, setOpen] = useState<string | null>(null);
  const list = Array.isArray(data) ? data : data?.results ?? [];
  if (!data) return <p className="text-muted">Chargement…</p>;
  if (list.length === 0) return <Empty text="Vous n'avez pas encore passé de commande." to="/boutique" action="Voir la boutique" />;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {list.map((o) => (
        <li key={o.number} className="py-4">
          <button className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 text-left" onClick={() => setOpen(open === o.number ? null : o.number)} aria-expanded={open === o.number}>
            <span className="font-bold text-navy">{o.number}</span>
            <span className="flex-1 text-[15px] text-muted">{new Date(o.createdAt).toLocaleDateString("fr-FR", { dateStyle: "long" })}</span>
            <span className="rounded-full bg-turquoise-50 px-3 py-1 text-sm font-bold text-turquoise-600">{ORDER_STATUS_LABELS[o.status]}</span>
            <span className="font-bold text-navy">{formatTnd(o.totalMillimes)}</span>
          </button>
          {open === o.number && <div className="mb-6 mt-6"><OrderView order={o} /></div>}
        </li>
      ))}
    </ul>
  );
}

function Configurations() {
  const { data, reload } = useApi<Config[]>("/api/account/configurations");
  if (!data) return <p className="text-muted">Chargement…</p>;
  if (data.length === 0) return <Empty text="Vous n'avez enregistré aucun ensemble." to="/cabine" action="Composer un ensemble en 3D" />;
  return (
    <ul className="grid gap-5 md:grid-cols-2">
      {data.map((c) => {
        const parts = [c.goggles, c.cap].filter(Boolean) as ConfigVariant[];
        const unavailable = parts.filter((v) => !v.active || v.available <= 0);
        const qs = new URLSearchParams();
        if (c.goggles) qs.set("lunettes", String(c.goggles.variantId));
        if (c.cap) qs.set("bonnet", String(c.cap.variantId));
        return (
          <li key={c.id} className="card p-5">
            <p className="title-3">{c.name}</p>
            <ul className="mt-2 space-y-1 text-[15px]">
              {parts.map((v) => <li key={v.sku}>{v.productName}, {v.colorName.toLowerCase()} : {formatTnd(v.priceMillimes)} {(!v.active || v.available <= 0) && <span className="font-semibold text-[#a32222]">(indisponible)</span>}</li>)}
            </ul>
            {unavailable.length > 0 && <p className="mt-2 text-sm text-[#a32222]">Une référence n'est plus disponible : la cabine proposera une alternative.</p>}
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to={`/cabine?${qs}`} className="btn-primary">Rouvrir dans la cabine</Link>
              <button className="btn-ghost" onClick={async () => { await api(`/api/account/configurations/${c.id}`, { method: "DELETE" }); reload(); }}>Supprimer</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Favorites() {
  const { data, reload } = useApi<Fav[]>("/api/account/favorites");
  if (!data) return <p className="text-muted">Chargement…</p>;
  if (data.length === 0) return <Empty text="Vous n'avez pas encore de favori." to="/boutique" action="Voir la boutique" />;
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-4">
      {data.map((f) => (
        <li key={f.productId}>
          <Link to={`/produit/${f.slug}`}><img src={f.image ?? NO_PHOTO} alt="" className="photo aspect-square w-full rounded-[14px]" /></Link>
          <div className="pt-3">
            <Link to={`/produit/${f.slug}`} className="font-bold text-navy">{f.name}</Link>
            <p>{formatTnd(f.priceFromMillimes)} {!f.available && <span className="font-bold text-[#a32222]">(épuisé)</span>}</p>
            <button className="mt-1 text-[15px] font-bold text-muted hover:underline" onClick={async () => { await api(`/api/account/favorites/${f.productId}`, { method: "DELETE" }); reload(); }}>Retirer</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

const EMPTY_ADDR = { label: "Domicile", fullName: "", phone: "", governorateCode: "", city: "", postalCode: "", address: "", isDefault: false };

function Addresses() {
  const { data, reload } = useApi<Address[]>("/api/account/addresses");
  const { data: govs } = useApi<GovernorateDto[]>("/api/governorates");
  const [f, setF] = useState(EMPTY_ADDR);
  const toast = useToast();
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api("/api/account/addresses", { method: "POST", json: f });
      setF(EMPTY_ADDR);
      reload();
    } catch (err) {
      toast.show((err as Error).message, { tone: "error" });
    }
  };
  const input = (k: keyof typeof EMPTY_ADDR, label: string) => (
    <div><label className="label" htmlFor={`a-${k}`}>{label}</label><input id={`a-${k}`} className="input" value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} required /></div>
  );
  return (
    <div className="grid gap-12 lg:grid-cols-2">
      <ul className="space-y-3">
        {data?.length === 0 && <li className="text-lg text-muted">Aucune adresse enregistrée.</li>}
        {data?.map((a) => (
          <li key={a.id} className="card p-5 text-[15px]">
            <p className="font-bold text-navy">{a.label} {a.isDefault && <span className="ml-1 rounded-full bg-turquoise-50 px-2.5 py-0.5 text-sm text-turquoise-600">par défaut</span>}</p>
            <p>{a.fullName}<br />{a.phone}<br />{a.address}, {a.postalCode} {a.city}</p>
            <button className="mt-2 font-bold text-muted hover:underline" onClick={async () => { await api(`/api/account/addresses/${a.id}`, { method: "DELETE" }); reload(); }}>Supprimer</button>
          </li>
        ))}
      </ul>
      <form onSubmit={save} className="grid content-start gap-4 sm:grid-cols-2">
        <p className="title-3 sm:col-span-2">Nouvelle adresse</p>
        {input("label", "Libellé")}
        {input("fullName", "Nom complet")}
        {input("phone", "Téléphone")}
        <div>
          <label className="label" htmlFor="a-gov">Gouvernorat</label>
          <select id="a-gov" className="input" value={f.governorateCode} onChange={(e) => setF({ ...f, governorateCode: e.target.value })} required>
            <option value="">Choisir…</option>
            {govs?.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}
          </select>
        </div>
        {input("city", "Ville")}
        {input("postalCode", "Code postal")}
        <div className="sm:col-span-2">{input("address", "Adresse")}</div>
        <label className="flex items-center gap-2.5 sm:col-span-2"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> Adresse par défaut</label>
        <button className="btn-primary sm:col-span-2">Enregistrer l'adresse</button>
      </form>
    </div>
  );
}
