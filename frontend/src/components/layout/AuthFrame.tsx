import type { ReactNode } from "react";

/** Mise en page des écrans de connexion : formulaire à gauche, bassin à droite sur grand écran. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="container-aqua grid items-center gap-12 pt-10 lg:grid-cols-2 lg:gap-20 lg:pt-14">
      <div className="mx-auto w-full max-w-md">{children}</div>
      <img src="/images/accueil/accueil-mobile.webp" alt="" loading="lazy" className="hidden h-[620px] w-full rounded-[18px] object-cover object-[50%_70%] lg:block" />
    </div>
  );
}
