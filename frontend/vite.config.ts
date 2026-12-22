import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

const backend = process.env.AQUA_BACKEND_URL ?? "http://localhost:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    port: 5173,
    host: true,
    proxy: {
      "/api": { target: backend, changeOrigin: false },
      "/media": { target: backend, changeOrigin: false },
      "/django-admin": { target: backend, changeOrigin: false },
      "/static": { target: backend, changeOrigin: false },
    },
  },
  preview: { port: 4173, proxy: { "/api": backend, "/media": backend } },
  build: {
    chunkSizeWarningLimit: 1500,
    // Pas de découpage manuel : la cabine et l'administration sont chargées à la demande (React.lazy),
    // et regrouper three.js à la main faisait télécharger le moteur 3D par toutes les pages.
  },
});
