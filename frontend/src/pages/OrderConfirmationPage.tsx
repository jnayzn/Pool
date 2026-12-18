import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { OrderView } from "@/components/OrderView";
import { useApi } from "@/hooks/useApi";
import type { OrderPublic } from "@/lib/apiTypes";

export default function OrderConfirmationPage() {
  const { number } = useParams();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const state = (useLocation().state as { order?: OrderPublic } | null)?.order;
  const { data, error } = useApi<OrderPublic>(state ? null : `/api/orders/track/${number}?token=${encodeURIComponent(token)}`);
  const order = state ?? data;
  const trackUrl = `${window.location.origin}/suivi/${number}?token=${encodeURIComponent(token)}`;
  return (
    <div className="container-aqua max-w-4xl py-10">
      <h1 className="text-3xl font-extrabold text-navy">Merci, votre commande est reçue !</h1>
      <p className="mt-2 text-muted">Nous vous appellerons pour la confirmer. Vous paierez à la livraison.</p>
      <div className="mt-4 rounded-2xl bg-ice p-4 text-sm">
        <p className="font-bold text-navy">Numéro de suivi : <span data-testid="order-number">{number}</span></p>
        <p className="mt-1">Conservez ce lien personnel pour suivre votre commande (il contient un jeton secret) :</p>
        <a href={trackUrl} className="break-all font-semibold text-turquoise-600 underline">{trackUrl}</a>
      </div>
      <div className="mt-6">{order ? <OrderView order={order} /> : error ? <p className="text-red-700">{error.message}</p> : <p>Chargement…</p>}</div>
      <Link to="/boutique" className="btn-primary mt-8">Continuer mes achats</Link>
    </div>
  );
}
