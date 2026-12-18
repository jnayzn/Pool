import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router";
import { OrderView } from "@/components/OrderView";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { ORDER_STATUS_LABELS, type GovernorateDto, type OrderPublic } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import type { Address } from "@/lib/types";
import { useAuth } from "@/store/auth";

interface Fav { productId: string; slug: string; name: string; available: boolean; priceFromMillimes: number; image: string | null }
interface ConfigVariant { variantId: string; sku: string; productName: string; productSlug: string; colorName: string; colorHex: string; priceMillimes: number; available: number; active: boolean }
interface Config { id: string; name: string; goggles: ConfigVariant | null; cap: ConfigVariant | null; createdAt: string }

const TABS = [
  ["commandes", "Commandes"],
  ["configurations", "Configurations"],
  ["favoris", "Favoris"],
  ["adresses", "Adresses"],
] as const;

export default function AccountPage() {
  const { me, checked, logout } = useAuth();
  const { tab = "commandes" } = useParams();
  const navigate = useNavigate();
  useEffect(() => {
    if (checked && !me) navigate("/connexion?suite=/compte", { replace: true });
  }, [checked, me, navigate]);
  if (!me) return <div className="container-aqua py-16 text-muted">Chargement…</div>;
  return (
    <div className="container-aqua py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-navy">Bonjour {me.fullName.split(" ")[0]}</h1>
          <p className="text-muted">{me.email}</p>
        </div>
        <button className="btn-ghost" onClick={async () => { await logout(); navigate("/"); }}><Icon name="logout" /> Se déconnecter</button>
      </div>
      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Espace client">
        {TABS.map(([k, l]) => (
          <NavLink key={k} to={`/compte/${k}`} className={() => `rounded-full px-4 py-2 text-sm font-bold ${tab === k ? "bg-navy text-white" : "bg-ice text-navy"}`}>{l}</NavLink>
        ))}
      </nav>
      <div className="mt-6">
        {tab === "commandes" && <Orders />}
        {tab === "configurations" && <Configurations />}
        {tab === "favoris" && <Favorites />}
        {tab === "adresses" && <Addresses />}
      </div>
    </div>
  );
}

function Orders() {
  const { data } = useApi<OrderPublic[] | { results: OrderPublic[] }>("/api/account/orders");
  const [open, setOpen] = useState<string | null>(null);
  const list = Array.isArray(data) ? data : data?.results ?? [];
  if (!data) return <p className="text-muted">Chargement…</p>;
  if (list.length === 0) return <p className="rounded-2xl bg-ice p-6 text-navy">Aucune commande pour l'instant.</p>;
  return (
    <ul className="space-y-3">
      {list.map((o) => (
        <li key={o.number} className="card p-4">
          <button className="flex w-full flex-wrap items-center justify-between gap-2 text-left" onClick={() => setOpen(open === o.number ? null : o.number)} aria-expanded={open === o.number}>
            <span className="font-bold text-navy">{o.number}</span>
            <span className="text-sm text-muted">{new Date(o.createdAt).toLocaleDateString("fr-TN")}</span>
            <span className="rounded-full bg-turquoise-50 px-2.5 py-0.5 text-sm font-semibold text-turquoise-600">{ORDER_STATUS_LABELS[o.status]}</span>
            <span className="font-bold">{formatTnd(o.totalMillimes)}</span>
          </button>
          {open === o.number && <div className="mt-4"><OrderView order={o} /></div>}
        </li>
      ))}
    </ul>
  );
}

function Configurations() {
  const { data, reload } = useApi<Config[]>("/api/account/configurations");
  if (!data) return <p className="text-muted">Chargement…</p>;
  if (data.length === 0) return <p className="rounded-2xl bg-ice p-6 text-navy">Aucune configuration. <Link to="/cabine" className="font-semibold underline">Composez-en une dans la cabine 3D.</Link></p>;
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {data.map((c) => {
        const parts = [c.goggles, c.cap].filter(Boolean) as ConfigVariant[];
        const unavailable = parts.filter((v) => !v.active || v.available <= 0);
        const qs = new URLSearchParams();
        if (c.goggles) qs.set("lunettes", String(c.goggles.variantId));
        if (c.cap) qs.set("bonnet", String(c.cap.variantId));
        return (
          <li key={c.id} className="card p-4">
            <p className="font-bold text-navy">{c.name}</p>
            <ul className="mt-2 text-sm">
              {parts.map((v) => <li key={v.sku}>{v.productName} · {v.colorName} — {formatTnd(v.priceMillimes)} {(!v.active || v.available <= 0) && <span className="font-semibold text-red-700">(indisponible)</span>}</li>)}
            </ul>
            {unavailable.length > 0 && <p className="mt-2 text-xs text-red-700">Une référence n'est plus disponible : la cabine proposera une alternative.</p>}
            <div className="mt-3 flex gap-2">
              <Link to={`/cabine?${qs}`} className="btn-accent !py-1.5 text-sm">Rouvrir dans la cabine</Link>
              <button className="btn-ghost !py-1.5 text-sm" onClick={async () => { await api(`/api/account/configurations/${c.id}`, { method: "DELETE" }); reload(); }}>Supprimer</button>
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
  if (data.length === 0) return <p className="rounded-2xl bg-ice p-6 text-navy">Aucun favori.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {data.map((f) => (
        <li key={f.productId} className="card overflow-hidden">
          <Link to={`/produit/${f.slug}`}><img src={f.image ?? ""} alt="" className="aspect-[4/3] w-full bg-ice object-contain p-2" /></Link>
          <div className="p-3">
            <Link to={`/produit/${f.slug}`} className="font-bold text-navy">{f.name}</Link>
            <p className="text-sm">{formatTnd(f.priceFromMillimes)} {!f.available && <span className="text-red-700">· rupture</span>}</p>
            <button className="mt-1 text-sm font-semibold text-red-700 hover:underline" onClick={async () => { await api(`/api/account/favorites/${f.productId}`, { method: "DELETE" }); reload(); }}>Retirer</button>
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
    <div className="grid gap-6 lg:grid-cols-2">
      <ul className="space-y-3">
        {data?.length === 0 && <li className="rounded-2xl bg-ice p-6 text-navy">Aucune adresse enregistrée.</li>}
        {data?.map((a) => (
          <li key={a.id} className="card p-4 text-sm">
            <p className="font-bold text-navy">{a.label} {a.isDefault && <span className="ml-1 rounded-full bg-turquoise-50 px-2 text-xs text-turquoise-600">par défaut</span>}</p>
            <p>{a.fullName} · {a.phone}<br />{a.address}, {a.postalCode} {a.city}</p>
            <button className="mt-2 font-semibold text-red-700 hover:underline" onClick={async () => { await api(`/api/account/addresses/${a.id}`, { method: "DELETE" }); reload(); }}>Supprimer</button>
          </li>
        ))}
      </ul>
      <form onSubmit={save} className="card grid gap-3 p-5 sm:grid-cols-2">
        <p className="font-bold text-navy sm:col-span-2">Nouvelle adresse</p>
        {input("label", "Libellé")}
        {input("fullName", "Nom complet")}
        {input("phone", "Téléphone")}
        <div>
          <label className="label" htmlFor="a-gov">Gouvernorat</label>
          <select id="a-gov" className="input" value={f.governorateCode} onChange={(e) => setF({ ...f, governorateCode: e.target.value })} required>
            <option value="">— Choisir —</option>
            {govs?.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}
          </select>
        </div>
        {input("city", "Ville")}
        {input("postalCode", "Code postal")}
        <div className="sm:col-span-2">{input("address", "Adresse")}</div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> Adresse par défaut</label>
        <button className="btn-primary sm:col-span-2">Enregistrer</button>
      </form>
    </div>
  );
}
