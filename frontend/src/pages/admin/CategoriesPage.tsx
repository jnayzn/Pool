import { SimpleCrud } from "@/components/admin/SimpleCrud";
import type { AdminCategory } from "@/components/admin/adminTypes";

export default function CategoriesPage() {
  return (
    <SimpleCrud<AdminCategory>
      title="Catégories"
      singular="Catégorie"
      description="Rayons de la boutique (ex. lunettes, bonnets). L'ordre détermine l'affichage dans le menu."
      endpoint="/api/admin/categories"
      withSort
    />
  );
}
