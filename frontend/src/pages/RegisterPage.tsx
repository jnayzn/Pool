import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { AuthFrame } from "@/components/layout/AuthFrame";
import { useAuth } from "@/store/auth";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function RegisterPage() {
  usePageTitle("Créer un compte");
  const register = useAuth((s) => s.register);
  const navigate = useNavigate();
  const [f, setF] = useState({ fullName: "", email: "", phone: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.password.length < 10) return setError("Le mot de passe doit contenir au moins 10 caractères.");
    setBusy(true);
    setError(null);
    try {
      await register({ ...f, email: f.email.trim() });
      navigate("/compte");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const input = (k: keyof typeof f, label: string, type = "text", ac = "") => (
    <div><label className="label" htmlFor={k}>{label}</label><input id={k} type={type} autoComplete={ac} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required /></div>
  );
  return (
    <AuthFrame>
      <h1 className="title-1">Créer un compte</h1>
      <form onSubmit={submit} className="mt-8 space-y-5">
        {input("fullName", "Nom complet", "text", "name")}
        {input("email", "E-mail", "email", "email")}
        {input("phone", "Téléphone", "tel", "tel")}
        {input("password", "Mot de passe (10 caractères minimum)", "password", "new-password")}
        {error && <p role="alert" className="text-[15px] text-[#a32222]">{error}</p>}
        <button className="btn-primary min-h-[52px] w-full !text-base" disabled={busy}>{busy ? "Création…" : "Créer mon compte"}</button>
        <p className="text-[15px]">Déjà inscrit ? <Link to="/connexion" className="link">Se connecter</Link></p>
      </form>
    </AuthFrame>
  );
}
