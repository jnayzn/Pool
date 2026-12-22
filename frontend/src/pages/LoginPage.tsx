import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AuthFrame } from "@/components/layout/AuthFrame";
import { useAuth } from "@/store/auth";
import { usePageTitle } from "@/hooks/usePageTitle";

/** N'accepte qu'un chemin interne comme destination après connexion (pas de redirection ouverte). */
export function safeNext(v: string | null, fallback: string) {
  return v && v.startsWith("/") && !v.startsWith("//") ? v : fallback;
}

export default function LoginPage() {
  usePageTitle("Connexion");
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
    <AuthFrame>
      <h1 className="title-1">Connexion</h1>
      <form onSubmit={submit} className="mt-8 space-y-5">
        <div><label className="label" htmlFor="email">E-mail</label><input id="email" type="email" autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div><label className="label" htmlFor="password">Mot de passe</label><input id="password" type="password" autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        {error && <p role="alert" className="text-[15px] text-[#a32222]">{error}</p>}
        <button className="btn-primary min-h-[52px] w-full !text-base" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
        <p className="text-[15px]">Pas de compte ? <Link to="/inscription" className="link">Créer un compte</Link></p>
      </form>
      <p className="mt-3 text-[15px] text-muted">Vous pouvez aussi commander sans compte.</p>
    </AuthFrame>
  );
}
