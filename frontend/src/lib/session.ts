/** Identifiant de session d'essayage (mesure « essayage suivi d'une commande »), sans donnée personnelle. */
export function tryOnSessionId(): string {
  const k = "aqua-tryon-session";
  let id = sessionStorage.getItem(k);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(k, id);
  }
  return id;
}

export function hasTryOnSession(): string | null {
  return sessionStorage.getItem("aqua-tryon-session");
}
