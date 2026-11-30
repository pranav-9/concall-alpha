import type { MetadataRoute } from "next";

import { sitemapScanPaths } from "@/app/scanners/href";

import { getAllPostMeta } from "@/app/blog/posts";
import { getCachedCompanySearchRows } from "@/lib/company-search-cache";
import { getCachedSectorSlugs } from "@/lib/sector-slug-cache";
import { getSiteUrl } from "@/lib/site-url";
import { getFeaturedThemeTeasers } from "@/lib/themes/data";

export const revalidate = 3600;

const STATIC_ROUTES = [
  "/company",
  "/announcements",
  "/leaderboards",
  "/scanners",
  "/sectors",
  "/themes",
  "/activity",
  "/coverage",
  "/how-scores-work",
  "/quarter-tracker",
  "/changelog",
  "/blog",
  "/requests",
] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteUrl();

  // A Supabase hiccup should degrade to a static-only sitemap, not fail the build.
  const [companies, sectorSlugs, themes] = await Promise.all([
    getCachedCompanySearchRows().catch(() => []),
    getCachedSectorSlugs().catch(() => []),
    // Featured themes only (the teaser query is the cheap one): each has its own
    // canonical page at /themes/<slug> (2026-10-16).
    getFeaturedThemeTeasers().catch(() => []),
  ]);

  let posts: ReturnType<typeof getAllPostMeta> = [];
  try {
    posts = getAllPostMeta();
  } catch (error) {
    console.error("sitemap: failed to read Journal posts", error);
    posts = [];
  }

  return [
    {
      url: `${base}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    // The visible scans; the broker scans stay out while BROKER_SCANS_INDEXED is false.
    ...[...STATIC_ROUTES, ...sitemapScanPaths()].map((route) => ({
      url: `${base}${route}`,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
    ...companies.map((company) => ({
      url: `${base}/company/${encodeURIComponent(company.code)}`,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...sectorSlugs.map((slug) => ({
      url: `${base}/sector/${slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...themes.map((theme) => ({
      url: `${base}/themes/${theme.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...posts.map((post) => ({
      url: `${base}/blog/${post.slug}`,
      lastModified: new Date(post.date),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
