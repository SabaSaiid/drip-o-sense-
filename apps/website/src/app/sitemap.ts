import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://drip-sense.example";
  const routes = ["", "/demo", "/hardware", "/safety", "/roadmap", "/docs", "/pilot"];
  return routes.map((route) => ({
    url: `${base}${route}`,
    lastModified: new Date("2026-12-27"),
    changeFrequency: "weekly",
    priority: route === "" ? 1 : 0.8,
  }));
}
