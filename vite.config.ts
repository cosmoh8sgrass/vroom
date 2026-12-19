import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

/** Link previews only load a picture from a full address, so a build for the web is told where it will live (SITE_URL). */
const sharePicture: Plugin = {
  name: "share-picture",
  transformIndexHtml: () => {
    const site = /^https:\/\/[^/]+$/.test(process.env.SITE_URL ?? "") ? process.env.SITE_URL : null;
    return site ? [{ tag: "meta", attrs: { property: "og:image", content: `${site}/share.jpg` } }, { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } }] : [];
  },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), sharePicture],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
