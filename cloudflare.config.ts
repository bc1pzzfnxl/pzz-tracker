import { defineConfig } from "cf/config";

/**
 * Cloudflare project config, loaded by `cf` and by the adapter's Vite plugin.
 * The Astro adapter supplies the Worker entrypoint; this file only names the
 * Worker and declares the custom domain.
 */
export default defineConfig({
  worker: {
    name: "pzz-tracker",
    compatibilityDate: "2026-10-01",
    domains: ["pzz-tracker.bc1pzzfnxl.com"],
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, headSamplingRate: 1 },
      traces: { enabled: true, headSamplingRate: 0.1 },
    },
  },
});
