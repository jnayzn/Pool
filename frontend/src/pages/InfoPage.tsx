import { useParams } from "react-router";
import { usePageTitle } from "@/hooks/usePageTitle";
import NotFoundPage from "./NotFoundPage";

/** Pages d'information. Textes PROVISOIRES : à faire valider (conditions, retours, confidentialité) avant lancement. */
const PAGES: Record<string, { title: string; body: string[]; credits?: boolean }> = {
  livraison: { title: "Livraison et paiement", body: ["Livraison à domicile en Tunisie. Les frais dépendent du gouvernorat et sont affichés avant la confirmation. Un gouvernorat non desservi est signalé au moment de la commande.", "Paiement à la livraison, en espèces. Le paiement en ligne sera proposé ultérieurement.", "Si aucun tarif n'est configuré pour votre gouvernorat, la commande ne peut pas être validée : contactez-nous."] },
  retours: { title: "Retours", body: ["Texte provisoire, à valider par le responsable de la boutique.", "Un article retourné est contrôlé avant remise en stock ; pour des raisons d'hygiène, les bonnets et lunettes doivent être non utilisés et dans leur emballage."] },
  conditions: { title: "Conditions de vente", body: ["Texte provisoire, à valider juridiquement avant toute mise en vente.", "Les prix sont indiqués en dinars tunisiens (DT), TVA incluse. Les prix de démonstration sont fictifs."] },
  confidentialite: { title: "Confidentialité", body: ["Texte provisoire, à valider avant ouverture.", "Les données de commande (nom, téléphone, adresse) servent uniquement à la livraison. Le suivi invité est protégé par un jeton imprévisible.", "La cabine 3D mesure anonymement les essayages (identifiant de session aléatoire, sans donnée personnelle)."] },
  "modeles-3d": { credits: true, title: "À propos de la cabine 3D", body: ["Le nageur est un scan 3D d'une personne réelle, adapté pour la cabine. Les lunettes et les bonnets ont été modelés pour le site : leur forme et leur couleur peuvent différer de l'article vendu, les photos de la fiche font référence. Les images des articles de démonstration sont calculées à partir de ces modèles.", "L'aperçu sur un nageur type ne garantit ni la taille ni l'étanchéité sur votre visage."] },
};

export default function InfoPage() {
  const { slug } = useParams();
  const p = slug ? PAGES[slug] : undefined;
  usePageTitle(p?.title);
  if (!p) return <NotFoundPage />;
  return (
    <div className="container-aqua pt-10 lg:pt-16">
      <h1 className="title-1">{p.title}</h1>
      {p.body.map((t, i) => <p key={i} className="mt-5 max-w-[68ch] text-lg leading-relaxed">{t.replace(/ ([:;?!»])/g, "\u00a0$1")}</p>)}
      {p.credits && (
        <>
          <h2 className="title-2 mt-12">Crédits</h2>
          <p className="mt-4 max-w-[68ch] text-lg leading-relaxed">
            Tête du nageur : « Infinite, 3D Head Scan » de Lee Perry-Smith (Infinite-Realities, d'après une œuvre de triplegangers.com), sous licence{" "}
            <a className="link" href="https://creativecommons.org/licenses/by/3.0/deed.fr" rel="license noreferrer" target="_blank">Creative Commons Attribution 3.0</a>. Le scan a été modifié : traits du visage retouchés, couleur de peau corrigée, relief converti en textures, oreilles rabattables sous le bonnet.
          </p>
        </>
      )}
    </div>
  );
}
