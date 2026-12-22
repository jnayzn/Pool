import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { OrderView } from "@/components/OrderView";
import { useApi } from "@/hooks/useApi";
import type { OrderPublic } from "@/lib/apiTypes";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function OrderConfirmationPage() {
  usePageTitle("Commande reçue");
  const { number } = useParams();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const state = (useLocation().state as { order?: OrderPublic } | null)?.order;
  const { data, error } = useApi<OrderPublic>(state ? null : `/api/orders/track/${number}?token=${encodeURIComponent(token)}`);
  const order = state ?? data;
  const trackUrl = `${window.location.origin}/suivi/${number}?token=${encodeURIComponent(token)}`;
  return (
    <div className="container-aqua !max-w-5xl pt-10 lg:pt-16">
      <h1 className="title-1">Merci, votre commande est reçue</h1>
      <p className="mt-3 text-lg text-muted">Nous vous appellerons pour la confirmer. Vous paierez à la livraison.</p>
      <div className="mt-7 rounded-[14px] bg-ice p-6 text-[15px]">
        <p className="title-3">Numéro de suivi : <span data-testid="order-number">{number}</span></p>
        <p className="mt-1">Gardez ce lien pour suivre votre commande. Il est personnel : ne le partagez pas.</p>
        <a href={trackUrl} className="link mt-2 inline-block break-all">{trackUrl}</a>
      </div>
      <div className="mt-10">{order ? <OrderView order={order} /> : error ? <p className="text-[#a32222]">{error.message}</p> : <p>Chargement…</p>}</div>
      <Link to="/boutique" className="btn-primary mt-10">Continuer mes achats</Link>
    </div>
  );
}
