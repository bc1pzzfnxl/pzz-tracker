import { envStyle } from "env.style/vite";
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

const SITE = "https://pzz-tracker.bc1pzzfnxl.com";

export default defineConfig({
  site: SITE,
  output: "server",
  server: { port: 8787 },
  preview: { port: 8787 },
  // The benchmark is a pane, not a page: one URL. The old deep link still
  // lands somewhere sensible instead of a 404. One key is enough: with
  // trailingSlash "ignore", /bench and /bench/ resolve to the same route.
  redirects: { "/bench": "/" },
  adapter: cloudflare(),
  integrations: [react(), sitemap()],
  vite: {
    plugins: [tailwindcss(), envStyle()],
  },
});
