import { Link } from "react-router";
export default function NotFoundPage() {
  return (
    <div className="container-aqua py-24 text-center">
      <p className="text-6xl font-extrabold text-turquoise">404</p>
      <h1 className="mt-2 text-2xl font-bold text-navy">Cette page a pris le large.</h1>
      <Link to="/" className="btn-primary mt-6">Retour à l'accueil</Link>
    </div>
  );
}
