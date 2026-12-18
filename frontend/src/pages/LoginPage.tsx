import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/store/auth";

/** N'accepte qu'un chemin interne comme destination après connexion (pas de redirection ouverte). */
export function safeNext(v: string | null, fallback: string) {
  return v && v.startsWith("/") && !v.startsWith("//") ? v : fallback;
}

export default function LoginPage() {
  const login = useAuth((s) => s.login);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const me = await login(email.trim(), password);
      navigate(safeNext(params.get("suite"), me.role === "admin" ? "/admin" : "/compte"));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="container-aqua max-w-md py-12">
      <h1 className="text-3xl font-extrabold text-navy">Connexion</h1>
      <form onSubmit={submit} className="card mt-6 space-y-4 p-6">
        <div><label className="label" htmlFor="email">E-mail</label><input id="email" type="email" autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div><label className="label" htmlFor="password">Mot de passe</label><input id="password" type="password" autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
        <p className="text-center text-sm">Pas de compte ? <Link to="/inscription" className="font-semibold text-turquoise-600 hover:underline">Créer un compte</Link></p>
      </form>
      <p className="mt-4 text-center text-sm text-muted">Vous pouvez aussi commander sans compte.</p>
    </div>
  );
}
