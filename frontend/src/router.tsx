import { lazy, Suspense, type ReactNode } from "react";
import { createBrowserRouter } from "react-router";
import { Layout } from "@/components/layout/Layout";
import HomePage from "@/pages/HomePage";
import NotFoundPage from "@/pages/NotFoundPage";
import { adminRoutes } from "@/pages/admin/routes";

const CatalogPage = lazy(() => import("@/pages/CatalogPage"));
const ProductPage = lazy(() => import("@/pages/ProductPage"));
const CabinPage = lazy(() => import("@/pages/CabinPage"));
const CartPage = lazy(() => import("@/pages/CartPage"));
const CheckoutPage = lazy(() => import("@/pages/CheckoutPage"));
const OrderConfirmationPage = lazy(() => import("@/pages/OrderConfirmationPage"));
const TrackOrderPage = lazy(() => import("@/pages/TrackOrderPage"));
const LoginPage = lazy(() => import("@/pages/LoginPage"));
const RegisterPage = lazy(() => import("@/pages/RegisterPage"));
const AccountPage = lazy(() => import("@/pages/AccountPage"));
const InfoPage = lazy(() => import("@/pages/InfoPage"));

const page = (node: ReactNode) => (
  <Suspense fallback={<div className="container-aqua py-20 text-center text-muted" role="status">Chargement…</div>}>{node}</Suspense>
);

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/boutique", element: page(<CatalogPage />) },
      { path: "/boutique/:category", element: page(<CatalogPage />) },
      { path: "/produit/:slug", element: page(<ProductPage />) },
      { path: "/cabine", element: page(<CabinPage />) },
      { path: "/panier", element: page(<CartPage />) },
      { path: "/commande", element: page(<CheckoutPage />) },
      { path: "/commande/confirmation/:number", element: page(<OrderConfirmationPage />) },
      { path: "/suivi", element: page(<TrackOrderPage />) },
      { path: "/suivi/:number", element: page(<TrackOrderPage />) },
      { path: "/connexion", element: page(<LoginPage />) },
      { path: "/inscription", element: page(<RegisterPage />) },
      { path: "/compte", element: page(<AccountPage />) },
      { path: "/compte/:tab", element: page(<AccountPage />) },
      { path: "/infos/:slug", element: page(<InfoPage />) },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  ...adminRoutes,
]);
