import { useEffect } from "react";

const HOME = "AQUA, équipement de natation en Tunisie";

/** Titre de l'onglet. `null` pendant un chargement : le titre précédent reste affiché. */
export function usePageTitle(title: string | null | undefined, area = "AQUA") {
  useEffect(() => {
    if (title === undefined || title === null) return;
    document.title = title ? `${title} | ${area}` : HOME;
  }, [title, area]);
}
