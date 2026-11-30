import { isBrokerNotesEnabled } from "@/lib/broker-notes/flag";

/** The six scans every reader sees. */
export const BASE_SCANS = ["red-flags", "peg", "garp", "guidance", "trend", "order-book"] as const;
/**
 * The four broker scans (2026-11-30), off the Broker Notes tab's data. They follow the
 * tab's kill switch, BROKER_NOTES_ENABLED: off → not listed, not routed, not in the
 * sitemap, and broker_notes is never read for them (visibleScans).
 */
export const BROKER_SCANS = ["under-radar", "target-revisions", "street-vs-price", "broker-upside"] as const;

export type BaseScanId = (typeof BASE_SCANS)[number];
export type BrokerScanId = (typeof BROKER_SCANS)[number];
export type ScanId = BaseScanId | BrokerScanId;

/**
 * Search indexing of the broker scans (D21). While false, their pages carry robots
 * noindex and the sitemap leaves them out, though readers can open them. Flip to true
 * once the T4 SEBI compliance read covers the four scans.
 */
export const BROKER_SCANS_INDEXED = false;

type Env = Record<string, string | undefined>;

export const isBrokerScan = (id: string): id is BrokerScanId => (BROKER_SCANS as readonly string[]).includes(id);

/** Every scan a reader can open right now: the six, plus the broker four when the flag is on. */
export function visibleScans(env: Env = process.env): readonly ScanId[] {
  return isBrokerNotesEnabled(env) ? [...BASE_SCANS, ...BROKER_SCANS] : BASE_SCANS;
}

export type ScanGroupId = "research" | "broker";
export type ScanGroup = { id: ScanGroupId; scans: readonly ScanId[] };

/**
 * The index's cohorts (2026-11-30): the six scans off our own research first, then the
 * four off broker notes as a separate group. A group with no visible scan is left out,
 * so with BROKER_NOTES_ENABLED off the index is one group, as before.
 */
export function scanGroups(env: Env = process.env): ScanGroup[] {
  const visible = visibleScans(env);
  const groups: ScanGroup[] = [
    { id: "research", scans: visible.filter((id) => !isBrokerScan(id)) },
    { id: "broker", scans: visible.filter(isBrokerScan) },
  ];
  return groups.filter((group) => group.scans.length > 0);
}

/** True when any of `ids` is a broker scan that is visible — the only time broker_notes is read. */
export function wantsBrokerRows(ids: readonly ScanId[], env: Env = process.env): boolean {
  return isBrokerNotesEnabled(env) && ids.some(isBrokerScan);
}

/** The scan paths the sitemap lists: visible, and indexable (broker scans wait on BROKER_SCANS_INDEXED). */
export function sitemapScanPaths(env: Env = process.env, indexBrokerScans: boolean = BROKER_SCANS_INDEXED): string[] {
  return visibleScans(env)
    .filter((id) => indexBrokerScans || !isBrokerScan(id))
    .map((id) => `/scanners/${id}`);
}

/** A path segment → a visible scan, or null (the page 404s). */
export const toScanId = (raw: string | undefined, env: Env = process.env): ScanId | null =>
  (visibleScans(env) as readonly string[]).includes(raw ?? "") ? (raw as ScanId) : null;

/** Legacy `?scan=` value → its scan; anything else was the old default, Red flags. */
export const parseScan = (raw: string | undefined): ScanId => toScanId(raw) ?? "red-flags";

/** `/scanners/<scan>?mine=1` — every scan is its own page; the default filter carries no `mine`. */
export function scannersHref(scan: ScanId, mine: boolean, extra?: Record<string, string>): string {
  const qs = new URLSearchParams();
  if (mine) qs.set("mine", "1");
  for (const [k, v] of Object.entries(extra ?? {})) qs.set(k, v);
  const query = qs.toString();
  return query ? `/scanners/${scan}?${query}` : `/scanners/${scan}`;
}

/**
 * Where a pre-2026-10-14 link (`/scanners?scan=…&mine=…&sort=…`, when every scan
 * was a tab on one page) now lives, or null for the bare index. A bare `?mine=1`
 * was the old default tab — Red flags — with the filter on.
 */
export function legacyScannersHref(params: { scan?: string; mine?: string; sort?: string }): string | null {
  if (params.scan == null && params.mine == null && params.sort == null) return null;
  const scan = parseScan(params.scan);
  return scannersHref(scan, params.mine === "1", scan === "peg" && params.sort === "trailing" ? { sort: "trailing" } : undefined);
}
