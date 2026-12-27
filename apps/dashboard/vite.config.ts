import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // The website demo is not an installable app.
    mode !== "demo" && VitePWA({
      registerType: "autoUpdate",
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,glb}"],
        maximumFileSizeToCacheInBytes: 4_000_000, // the 3D ward model
        runtimeCaching: [],
        navigateFallbackDenylist: [/^\/api\//, /^\/healthz/, /^\/readyz/, /^\/metrics/, /^\/openapi\.json/],
      },
      manifest: {
        name: "Drip-Sense Ward Station",
        short_name: "Drip-Sense",
        description: "Offline-first gravity IV monitor nursing station dashboard (prototype)",
        theme_color: "#0b6e99",
        background_color: "#080d14",
        display: "standalone",
        icons: [],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${process.env.PORT ?? "8080"}`,
        changeOrigin: true,
      },
      "/healthz": `http://127.0.0.1:${process.env.PORT ?? "8080"}`,
    },
  },
}));
