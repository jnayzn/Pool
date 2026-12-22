import { Link } from "react-router";
import { usePageTitle } from "@/hooks/usePageTitle";
export default function NotFoundPage() {
  usePageTitle("Page introuvable");
  return (
    <div className="container-aqua py-24 text-center">
      <h1 className="title-1">Cette page n'existe pas</h1>
      <p className="mt-3 text-lg text-muted">Le lien est peut-être ancien, ou l'adresse mal recopiée.</p>
      <Link to="/" className="btn-primary mt-7">Retour à l'accueil</Link>
    </div>
  );
}
