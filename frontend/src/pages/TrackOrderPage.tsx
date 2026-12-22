import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { OrderView } from "@/components/OrderView";
import { useApi } from "@/hooks/useApi";
import type { OrderPublic } from "@/lib/apiTypes";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function TrackOrderPage() {
  usePageTitle("Suivre ma commande");
  const { number } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const { data, error } = useApi<OrderPublic>(number && token ? `/api/orders/track/${number}?token=${encodeURIComponent(token)}` : null);
  const [n, setN] = useState(number ?? "");
  const [t, setT] = useState(token ?? "");
  return (
    <div className="container-aqua !max-w-5xl pt-10 lg:pt-16">
      <h1 className="title-1">Suivre ma commande</h1>
      <p className="mt-3 text-lg text-muted">Ouvrez le lien reçu à la confirmation, ou recopiez ici le numéro et le jeton qu'il contient.</p>
      <form className="mt-7 grid gap-4 sm:grid-cols-[1fr_2fr_auto]" onSubmit={(e) => { e.preventDefault(); navigate(`/suivi/${n.trim()}?token=${encodeURIComponent(t.trim())}`); }}>
        <div><label className="label" htmlFor="num">Numéro</label><input id="num" className="input" placeholder="AQ-2026-000001" value={n} onChange={(e) => setN(e.target.value)} required /></div>
        <div><label className="label" htmlFor="tok">Jeton de suivi</label><input id="tok" className="input" value={t} onChange={(e) => setT(e.target.value)} required /></div>
        <button className="btn-primary self-end">Suivre</button>
      </form>
      <div className="mt-10">
        {data && <OrderView order={data} />}
        {error && <p role="alert" className="rounded-[10px] bg-[#fdecec] p-4 text-[#8d1f1f]">{error.status === 404 ? "Commande introuvable : vérifiez le numéro et le jeton." : error.message}</p>}
      </div>
    </div>
  );
}
