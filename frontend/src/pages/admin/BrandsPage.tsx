import { SimpleCrud } from "@/components/admin/SimpleCrud";
import type { AdminBrand } from "@/components/admin/adminTypes";

export default function BrandsPage() {
  return <SimpleCrud<AdminBrand> title="Marques" singular="Marque" description="Marques proposées dans le catalogue et dans les filtres de la boutique." endpoint="/api/admin/brands" />;
}
