
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig(({ mode }) => {
  const clientEnv = loadEnv(mode, process.cwd(), "VITE_");
  const apiUrl = clientEnv.VITE_API_URL?.trim();
  const siteUrl = clientEnv.VITE_SITE_URL?.trim();
  let parsedSiteUrl: URL | undefined;
  try { if (siteUrl) parsedSiteUrl = new URL(siteUrl); } catch { /* Report invalid URL below in production. */ }
  const siteHostname = parsedSiteUrl?.hostname.toLowerCase() ?? "";
  const siteOctets = siteHostname.split(".").map(Number);
  const privateSiteIpv4 = siteOctets.length === 4 && siteOctets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) && (
    siteOctets[0] === 10 || siteOctets[0] === 127 || (siteOctets[0] === 192 && siteOctets[1] === 168) ||
    (siteOctets[0] === 172 && siteOctets[1] >= 16 && siteOctets[1] <= 31) ||
    (siteOctets[0] === 169 && siteOctets[1] === 254)
  );
  if (mode === "production") {
    let parsed: URL | undefined;
    try { if (apiUrl) parsed = new URL(apiUrl); } catch { /* Report invalid URL below. */ }
    const hostname = parsed?.hostname.toLowerCase() ?? "";
    const octets = hostname.split(".").map(Number);
    const privateIpv4 = octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) && (
      octets[0] === 10 || octets[0] === 127 || (octets[0] === 192 && octets[1] === 168) ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 169 && octets[1] === 254)
    );
    if (!parsed || parsed.protocol !== "https:" || ["localhost", "127.0.0.1", "::1"].includes(hostname) || hostname.endsWith(".localhost") || hostname.endsWith(".local") || privateIpv4) {
      throw new Error("Production builds require VITE_API_URL to be a public HTTPS API URL (for example https://api.example.com/api).");
    }
    if (siteUrl && (!parsedSiteUrl || parsedSiteUrl.protocol !== "https:" || parsedSiteUrl.origin !== siteUrl.replace(/\/$/, "") || ["localhost", "127.0.0.1", "::1"].includes(siteHostname) || siteHostname.endsWith(".localhost") || siteHostname.endsWith(".local") || privateSiteIpv4)) {
      throw new Error("VITE_SITE_URL must be a public HTTPS site origin without a path (for example https://jobs.example.com).");
    }
  }

  return {
    plugins: [react(), {
      name: "jobbridge-seo-files",
      apply: "build",
      generateBundle() {
        // Let crawlers fetch app routes so they can see the client-rendered noindex metadata on protected/unknown pages.
        const rules = ["User-agent: *", "Allow: /", "Disallow: /api/"];
        const sitemap = siteUrl ? `${new URL(siteUrl).origin}/sitemap.xml` : undefined;
        if (sitemap) rules.push(`Sitemap: ${sitemap}`);
        this.emitFile({ type: "asset", fileName: "robots.txt", source: `${rules.join("\n")}\n` });
        if (siteUrl) {
          const publicPages = ["/", "/jobs", "/internships", "/companies", "/about", "/contact"];
          const urls = publicPages.map((page) => `  <url><loc>${new URL(page, `${new URL(siteUrl).origin}/`).toString()}</loc></url>`).join("\n");
          this.emitFile({ type: "asset", fileName: "sitemap.xml", source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` });
        }
      },
    }],
    resolve: { alias: { "@": path.resolve(__dirname, "src") } },
    server: {
      host: "0.0.0.0",
      port: 5173,
      open: true,
    },
  };
});
