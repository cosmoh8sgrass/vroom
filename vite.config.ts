import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

/** Link previews only load a picture from a full address, and that is only known once there is somewhere to deploy to. */
const sharePicture: Plugin = {
  name: "share-picture",
  transformIndexHtml: () => {
    const site = /^https:\/\/.+\.convex\.cloud$/.test(process.env.VITE_CONVEX_URL ?? "") ? process.env.VITE_CONVEX_URL!.replace(/cloud$/, "site") : null;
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
