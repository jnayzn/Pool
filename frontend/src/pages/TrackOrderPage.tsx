import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { OrderView } from "@/components/OrderView";
import { useApi } from "@/hooks/useApi";
import type { OrderPublic } from "@/lib/apiTypes";

export default function TrackOrderPage() {
  const { number } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const { data, error } = useApi<OrderPublic>(number && token ? `/api/orders/track/${number}?token=${encodeURIComponent(token)}` : null);
  const [n, setN] = useState(number ?? "");
  const [t, setT] = useState(token ?? "");
  return (
    <div className="container-aqua max-w-4xl py-10">
      <h1 className="text-3xl font-extrabold text-navy">Suivre ma commande</h1>
      <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_2fr_auto]" onSubmit={(e) => { e.preventDefault(); navigate(`/suivi/${n.trim()}?token=${encodeURIComponent(t.trim())}`); }}>
        <div><label className="label" htmlFor="num">Numéro</label><input id="num" className="input" placeholder="AQ-2026-000001" value={n} onChange={(e) => setN(e.target.value)} required /></div>
        <div><label className="label" htmlFor="tok">Jeton de suivi (dans votre lien)</label><input id="tok" className="input" value={t} onChange={(e) => setT(e.target.value)} required /></div>
        <button className="btn-primary self-end">Suivre</button>
      </form>
      <div className="mt-8">
        {data && <OrderView order={data} />}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error.status === 404 ? "Commande introuvable : vérifiez le numéro et le jeton." : error.message}</p>}
      </div>
    </div>
  );
}
