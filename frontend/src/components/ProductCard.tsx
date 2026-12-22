import { Link } from "react-router";
import type { ProductCard as Card } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import { NO_PHOTO } from "@/lib/tryon";
import { Icon } from "@/components/ui/Icon";

export function ProductCard({ p, from }: { p: Card; from?: string }) {
  const several = p.colors.length > 1;
  return (
    <Link to={`/produit/${p.slug}`} state={from ? { from } : undefined} className="group block rounded-[14px]" data-testid={`card-${p.slug}`}>
      <div className="relative aspect-square overflow-hidden rounded-[14px] bg-photo">
        <img src={p.image ?? NO_PHOTO} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
        {p.imageHover && (
          <img src={p.imageHover} alt="" loading="lazy" className="absolute inset-0 hidden h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100 [@media(hover:hover)]:block" />
        )}
        {!p.inStock ? (
          <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#a32222]">Épuisé</span>
        ) : (
          p.tryOnReady && (
            <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-navy">
              <Icon name="cube" className="h-3.5 w-3.5 text-turquoise-600" /> Essayable en 3D
            </span>
          )
        )}
      </div>
      <div className="pt-3.5 sm:flex sm:items-start sm:justify-between sm:gap-3">
        <div className="min-w-0">
          <p className="font-bold leading-snug text-navy [overflow-wrap:anywhere] decoration-turquoise decoration-2 underline-offset-4 group-hover:underline">{p.name}</p>
          <p className="mt-0.5 text-sm text-muted">{p.brand.name}</p>
        </div>
        <p className="mt-1 shrink-0 font-bold text-navy sm:mt-0 sm:text-right">
          {formatTnd(p.priceFromMillimes)}
          {p.compareAtMillimes && <s className="ml-2 text-sm sm:ml-0 sm:block font-normal text-muted">{formatTnd(p.compareAtMillimes)}</s>}
        </p>
      </div>
      {several && (
        <div className="mt-2.5 flex gap-1.5" role="img" aria-label={`Couleurs : ${p.colors.map((c) => c.name).join(", ")}`}>
          {p.colors.slice(0, 5).map((c) => (
            <span key={c.name} title={c.name} className="h-4 w-4 rounded-full border border-navy/20" style={{ background: c.hex }} />
          ))}
        </div>
      )}
    </Link>
  );
}
