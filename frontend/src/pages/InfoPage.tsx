import { useParams } from "react-router";
import NotFoundPage from "./NotFoundPage";

/** Pages d'information. Textes PROVISOIRES : à faire valider (conditions, retours, confidentialité) avant lancement. */
const PAGES: Record<string, { title: string; body: string[] }> = {
  livraison: { title: "Livraison et paiement", body: ["Livraison dans les 24 gouvernorats. Les frais dépendent du gouvernorat et sont affichés avant la confirmation.", "Paiement à la livraison, en espèces. Le paiement en ligne sera proposé ultérieurement.", "Si aucun tarif n'est configuré pour votre gouvernorat, la commande ne peut pas être validée : contactez-nous."] },
  retours: { title: "Retours", body: ["Texte provisoire, à valider par le responsable de la boutique.", "Un article retourné est contrôlé avant remise en stock ; pour des raisons d'hygiène, les bonnets et lunettes doivent être non utilisés et dans leur emballage."] },
  conditions: { title: "Conditions de vente", body: ["Texte provisoire, à valider juridiquement avant toute mise en vente.", "Les prix sont indiqués en dinars tunisiens (DT), TVA incluse. Les prix de démonstration sont fictifs."] },
  confidentialite: { title: "Confidentialité", body: ["Texte provisoire, à valider avant ouverture.", "Les données de commande (nom, téléphone, adresse) servent uniquement à la livraison. Le suivi invité est protégé par un jeton imprévisible.", "La cabine 3D mesure anonymement les essayages (identifiant de session aléatoire, sans donnée personnelle)."] },
  "modeles-3d": { title: "À propos de la cabine 3D", body: ["Le nageur et les équipements actuellement affichés sont des modèles 3D temporaires générés par le site, en attente des modèles commerciaux validés.", "L'aperçu sur un nageur type ne garantit ni la taille ni l'étanchéité sur votre visage."] },
};

export default function InfoPage() {
  const { slug } = useParams();
  const p = slug ? PAGES[slug] : undefined;
  if (!p) return <NotFoundPage />;
  return (
    <div className="container-aqua max-w-3xl py-12">
      <h1 className="text-3xl font-extrabold text-navy">{p.title}</h1>
      {p.body.map((t, i) => <p key={i} className="mt-4 leading-relaxed text-ink/90">{t}</p>)}
    </div>
  );
}
