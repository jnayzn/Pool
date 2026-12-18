import { lazy, Suspense, type ReactNode } from "react";
import { Link, type RouteObject } from "react-router";
import AdminLayout from "./AdminLayout";
import { Skeleton } from "@/components/admin/ui";

const DashboardPage = lazy(() => import("./DashboardPage"));
const ProductsPage = lazy(() => import("./ProductsPage"));
const ProductEditorPage = lazy(() => import("./ProductEditorPage"));
const CategoriesPage = lazy(() => import("./CategoriesPage"));
const BrandsPage = lazy(() => import("./BrandsPage"));
const PromotionsPage = lazy(() => import("./PromotionsPage"));
const OrdersPage = lazy(() => import("./OrdersPage"));
const OrderDetailPage = lazy(() => import("./OrderDetailPage"));
const CustomersPage = lazy(() => import("./CustomersPage"));
const ShippingPage = lazy(() => import("./ShippingPage"));
const AiJobsPage = lazy(() => import("./AiJobsPage"));
const AuditPage = lazy(() => import("./AuditPage"));
const StudioListPage = lazy(() => import("@/pages/admin/studio/StudioListPage"));
const StudioEditorPage = lazy(() => import("@/pages/admin/studio/StudioEditorPage"));

function PageFallback() {
  return (
    <div className="space-y-4" role="status" aria-label="Chargement…">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="card space-y-3 p-6">
        <Skeleton className="h-6" />
        <Skeleton className="h-6" />
        <Skeleton className="h-6 w-2/3" />
      </div>
    </div>
  );
}

const page = (node: ReactNode) => <Suspense fallback={<PageFallback />}>{node}</Suspense>;

function AdminNotFound() {
  return (
    <div className="card p-8 text-center">
      <h1 className="text-xl font-extrabold text-navy">Page d'administration introuvable</h1>
      <Link to="/admin" className="btn-primary mt-4">
        Retour au tableau de bord
      </Link>
    </div>
  );
}

export const adminRoutes: RouteObject[] = [
  {
    path: "/admin",
    element: <AdminLayout />,
    children: [
      { index: true, element: page(<DashboardPage />) },
      { path: "produits", element: page(<ProductsPage />) },
      { path: "produits/nouveau", element: page(<ProductEditorPage />) },
      { path: "produits/:id", element: page(<ProductEditorPage />) },
      { path: "categories", element: page(<CategoriesPage />) },
      { path: "marques", element: page(<BrandsPage />) },
      { path: "promotions", element: page(<PromotionsPage />) },
      { path: "commandes", element: page(<OrdersPage />) },
      { path: "commandes/:id", element: page(<OrderDetailPage />) },
      { path: "clients", element: page(<CustomersPage />) },
      { path: "livraison", element: page(<ShippingPage />) },
      { path: "ia", element: page(<AiJobsPage />) },
      { path: "journal", element: page(<AuditPage />) },
      { path: "studio", element: page(<StudioListPage />) },
      { path: "studio/:modelId", element: page(<StudioEditorPage />) },
      { path: "*", element: <AdminNotFound /> },
    ],
  },
];
