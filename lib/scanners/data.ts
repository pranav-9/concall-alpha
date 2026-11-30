import "server-only";

// Server fetch for /scanners: one cached read per scan, over EVERY company,
// each row stamped `listed` (lib/coverage-policy). The page scans the
// discovery-listed ones by default — a scanner is a discovery surface — and,
// with the watchlist filter on, the reader's watchlist companies whether
// listed or not (watchlists are user-owned and unfiltered). A failed read
// THROWS, so unstable_cache never stores an empty scan from a Supabase blip;
// the page catches each scan on its own and shows that one as unavailable. Valuation freshness is judged at render time
// in buildPegScan, because it is the price underneath a row that ages, not the row.

import { unstable_cache } from "next/cache";

import { getConcallData } from "@/app/company/get-concall-data";
import { parseCompanyQualityPayload } from "@/lib/company-quality/types";
import { currentReportingQuarter } from "@/lib/current-quarter";
import { readFleetGuidance } from "@/lib/guidance-snapshot/fleet-items";
import { withBackoff } from "@/lib/read-backoff";
import { COVERAGE_SELECT, isDiscoveryListed, type CoverageFields } from "@/lib/coverage-policy";
import { normalizeGrowthPct } from "@/lib/growth-pct-normalizer";
import { phaseSchema, pivotSchema } from "@/lib/price-phases/types";
import { createPublicReadClient } from "@/lib/supabase/public-read";
import { toValuationScale } from "@/lib/valuation-band";
import { derivePeg } from "@/lib/valuation-check/normalize";
import type { ValuationCheckRow } from "@/lib/valuation-check/types";

import {
  BROKER_NOTE_SCAN_SELECT,
  BROKER_VALUATION_SELECT,
  brokerNoteForScan,
  brokerValuationFromSelect,
  type BrokerScanRow,
  type BrokerValuationSelectRow,
} from "./broker";
import type { GarpRow } from "./garp";
import { buildGuidanceUpgradeRow, type GuidanceUpgradeRow } from "./guidance-upgrades";
import { buildOrderBookRow, pickOrderBookSeries, type OrderBookRow } from "./order-book";
import type { PegRow } from "./peg";
import { buildTrendRow, type TrendRow } from "./price-trend";
import { buildRedFlagRow, type RedFlagRow, type ScanCompany } from "./red-flags";

type CompanyRow = CoverageFields & { code: string | null; name: string | null; sector: string | null };

// Only the PEG inputs — the full valuation_check row carries the whole reverse
// DCF and Screener dump, which the scan never reads.
const VALUATION_SELECT = [
  "company_code",
  "priced_as_of",
  "price_at_run",
  "pe:relative_valuation->pe",
  "phase5_scenarios:reverse_dcf->phase5_scenarios",
  "ladder_basis:reverse_dcf->>ladder_basis",
  "eps_summary:market_data->eps_summary",
].join(", ");

type ValuationPegRow = {
  company_code: string | null;
  priced_as_of: string | null;
  price_at_run: number | null;
  pe: unknown;
  phase5_scenarios: unknown;
  ladder_basis: string | null;
  eps_summary: unknown;
};

const upper = (code: string | null | undefined) => (code ?? "").trim().toUpperCase();

// Fleet-wide reads go in batches of BATCH companies so no one statement carries the fleet.
const BATCH = 12;

const chunk = <T>(xs: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, (i + 1) * size));

async function readCompanies(): Promise<Map<string, ScanCompany>> {
  const out = new Map<string, ScanCompany>();
  const supabase = createPublicReadClient();
  const { data, error } = await supabase.from("company").select(`code, name, sector, ${COVERAGE_SELECT}`);
  if (error) throw error;
  for (const row of (data ?? []) as CompanyRow[]) {
    const code = upper(row.code);
    if (!code) continue;
    out.set(code, {
      code,
      name: row.name?.trim() || null,
      sector: row.sector ?? null,
      listed: isDiscoveryListed(row),
    });
  }
  return out;
}

async function fetchRedFlagRows(): Promise<RedFlagRow[]> {
  const companies = await readCompanies();
  const supabase = createPublicReadClient();
  const { data, error } = await supabase.from("company_quality").select("company_code, payload");
  if (error) throw error;
  const rows: RedFlagRow[] = [];
  for (const raw of (data ?? []) as Array<{ company_code: string | null; payload?: unknown }>) {
    const company = companies.get(upper(raw.company_code));
    const payload = parseCompanyQualityPayload(raw.payload);
    if (!company || !payload) continue;
    const row = buildRedFlagRow(company, payload);
    if (row) rows.push(row);
  }
  return rows;
}

async function fetchPegRows(): Promise<PegRow[]> {
  const companies = await readCompanies();
  const supabase = createPublicReadClient();
  const { data, error } = await supabase
    .from("valuation_check")
    .select(VALUATION_SELECT)
    .eq("valuation_published", true);
  if (error) throw error;
  const rows: PegRow[] = [];
  for (const raw of (data ?? []) as unknown as ValuationPegRow[]) {
    const company = companies.get(upper(raw.company_code));
    if (!company) continue;
    const peg = derivePeg({
      relative_valuation: raw.pe ? ({ pe: raw.pe } as ValuationCheckRow["relative_valuation"]) : null,
      reverse_dcf: {
        phase5_scenarios: raw.phase5_scenarios ?? undefined,
        ladder_basis: raw.ladder_basis ?? undefined,
      } as unknown as ValuationCheckRow["reverse_dcf"],
      market_data: { eps_summary: raw.eps_summary ?? null },
    });
    if (!peg || (!peg.forward && !peg.trailing)) continue;
    rows.push({
      ...company,
      pe: peg.pe,
      forward: peg.forward,
      trailing: peg.trailing,
      trailingWithheldGrowthPct: peg.trailingWithheld?.growthPct ?? null,
      pricedAsOf: raw.priced_as_of,
      priceAtRun: typeof raw.price_at_run === "number" ? raw.price_at_run : null,
    });
  }
  return rows;
}

// GARP: the latest growth_outlook run per company beside its published,
// rateable valuation — the same two legs (and the same rateable + verdict gate)
// the leaderboard's Growth and Valuation columns read. Narrow selects: no
// growth `details`, no Screener dump.
async function fetchGarpRows(): Promise<GarpRow[]> {
  const companies = await readCompanies();
  const supabase = createPublicReadClient();
  const [growthRes, valuationRes] = await Promise.all([
    supabase
      .from("growth_outlook")
      .select("company, growth_score, base_growth_pct, run_timestamp")
      .order("run_timestamp", { ascending: false }),
    supabase
      .from("valuation_check")
      .select("company_code, score, rateable, verdict, priced_as_of, price_at_run")
      .eq("valuation_published", true),
  ]);
  if (growthRes.error) throw growthRes.error;
  if (valuationRes.error) throw valuationRes.error;

  const growth = new Map<string, { score: number; base: string | null }>();
  for (const row of (growthRes.data ?? []) as Array<{
    company: string | null;
    growth_score: number | string | null;
    base_growth_pct: string | number | null;
  }>) {
    const code = upper(row.company);
    if (!code || growth.has(code)) continue; // newest-first: the first row is the latest run
    const score = row.growth_score == null ? NaN : Number(row.growth_score);
    if (Number.isFinite(score)) growth.set(code, { score, base: normalizeGrowthPct(row.base_growth_pct).rawText });
  }

  const rows: GarpRow[] = [];
  for (const raw of (valuationRes.data ?? []) as Array<{
    company_code: string | null;
    score: number | null;
    rateable: boolean | null;
    verdict: string | null;
    priced_as_of: string | null;
    price_at_run: number | null;
  }>) {
    const code = upper(raw.company_code);
    const company = companies.get(code);
    const g = growth.get(code);
    const valuation = toValuationScale(raw.score);
    if (!company || !g || valuation == null || !raw.rateable || raw.verdict == null) continue;
    rows.push({
      ...company,
      growth: g.score,
      baseGrowth: g.base,
      valuation,
      pricedAsOf: raw.priced_as_of,
      priceAtRun: typeof raw.price_at_run === "number" ? raw.price_at_run : null,
    });
  }
  return rows;
}

// Only the phases and their turning points — the payload's 10-year price series
// (~500 points a company) is the chart's, never the scan's.
async function fetchTrendRows(): Promise<TrendRow[]> {
  const companies = await readCompanies();
  const supabase = createPublicReadClient();
  const { data, error } = await supabase
    .from("price_phases")
    .select("company_code, as_of, phases:payload->phases, pivots:payload->pivots");
  if (error) throw error;
  const phasesOk = phaseSchema.array().min(1);
  const pivotsOk = pivotSchema.array().min(2);
  const rows: TrendRow[] = [];
  for (const raw of (data ?? []) as Array<{ company_code: string | null; as_of: string | null; phases: unknown; pivots: unknown }>) {
    const company = companies.get(upper(raw.company_code));
    const phases = phasesOk.safeParse(raw.phases);
    const pivots = pivotsOk.safeParse(raw.pivots);
    if (!company || !raw.as_of || !phases.success || !pivots.success) continue;
    const row = buildTrendRow(company, raw.as_of, phases.data, pivots.data);
    if (row) rows.push(row);
  }
  return rows;
}

// A failed read is never cached (see the header); lib/read-backoff.ts keeps a
// struggling database from being asked again on every request. It wraps each
// fetcher INSIDE the cache, so it gates only the database read: a failed
// background refresh of a stale entry trips it too, and a cache hit is never
// refused. The wrapper's source is the same for every scan, so the key parts
// carry the identity (versions bumped 2026-11-06 when the wrapper moved inside).

/** Every company with a forensic read (assessed > 0). Throws on a failed read. */
export const getRedFlagRows = unstable_cache(withBackoff("scanners: red flags", fetchRedFlagRows), ["scanners-red-flags-v4"], { revalidate: 600 });

/** Every company with a price_phases row, fresh or stale. Throws on a failed read. */
export const getTrendRows = unstable_cache(withBackoff("scanners: price trend", fetchTrendRows), ["scanners-price-trend-v3"], { revalidate: 600 });

/** Every company with both a growth score and a rateable valuation, fresh or stale. Throws on a failed read. */
export const getGarpRows = unstable_cache(withBackoff("scanners: garp", fetchGarpRows), ["scanners-garp-v3"], { revalidate: 600 });

/** Every company with at least one PEG leg, fresh or stale. Throws on a failed read. */
export const getPegRows = unstable_cache(withBackoff("scanners: peg", fetchPegRows), ["scanners-peg-v4"], { revalidate: 600 });

// Order book: the latest key_variables_snapshot per company (only its deep-treated
// variables — never the discovery list or the synthesis text) beside the market
// cap on its published valuation. Snapshots are read in batches of BATCH
// companies, like the guidance scan, so no one statement carries the fleet.
async function fetchOrderBookRows(): Promise<OrderBookRow[]> {
  const companies = await readCompanies();
  const codes = [...companies.keys()];
  const supabase = createPublicReadClient();
  type SnapshotVariablesRow = { company_code: string | null; generated_at: string | null; variables: unknown };
  const [snapshotBatches, valuationRes] = await Promise.all([
    Promise.all(
      chunk(codes, BATCH).map(async (batch) => {
        const { data, error } = await supabase
          .from("key_variables_snapshot")
          .select("company_code, generated_at, variables:deep_treatment->variables")
          .in("company_code", batch)
          .order("generated_at", { ascending: false });
        if (error) throw error;
        return (data ?? []) as unknown as SnapshotVariablesRow[];
      }),
    ),
    supabase
      .from("valuation_check")
      .select("company_code, priced_as_of, price_at_run, market_cap_cr:market_data->market_cap_cr")
      .eq("valuation_published", true),
  ]);
  if (valuationRes.error) throw valuationRes.error;

  const latest = new Map<string, SnapshotVariablesRow>();
  for (const row of snapshotBatches.flat()) {
    const code = upper(row.company_code);
    const seen = latest.get(code);
    if (code && (!seen || String(row.generated_at ?? "") > String(seen.generated_at ?? ""))) latest.set(code, row);
  }

  const rows: OrderBookRow[] = [];
  for (const raw of (valuationRes.data ?? []) as unknown as Array<{
    company_code: string | null;
    priced_as_of: string | null;
    price_at_run: number | null;
    market_cap_cr: unknown;
  }>) {
    const code = upper(raw.company_code);
    const company = companies.get(code);
    const snapshot = latest.get(code);
    const marketCap = typeof raw.market_cap_cr === "number" ? raw.market_cap_cr : Number(raw.market_cap_cr);
    if (!company || !snapshot || !Number.isFinite(marketCap) || marketCap <= 0) continue;
    const series = pickOrderBookSeries(snapshot.variables);
    if (!series) continue;
    const row = buildOrderBookRow(company, series, {
      marketCap,
      pricedAsOf: raw.priced_as_of,
      priceAtRun: typeof raw.price_at_run === "number" ? raw.price_at_run : null,
    });
    if (row) rows.push(row);
  }
  return rows;
}

/** Every company with a disclosed order book and a market cap, fresh or stale. Throws on a failed read. */
export const getOrderBookRows = unstable_cache(withBackoff("scanners: order book", fetchOrderBookRows), ["scanners-order-book-v3"], { revalidate: 600 });

// Same item source, quarter anchor and stored verdict as the company page's
// Guidance section and the watchlist signals (lib/watchlist-signals.ts); the
// batched fleet read itself lives in lib/guidance-snapshot/fleet-items.ts,
// shared with the quarter tracker's Guidance column.
export type GuidanceUpgradeData = {
  rows: GuidanceUpgradeRow[];
  /** Companies with any guidance on record — what the scan could read. */
  readable: ScanCompany[];
};

async function fetchGuidanceUpgradeRows(): Promise<GuidanceUpgradeData> {
  const companies = await readCompanies();
  const guidance = await readFleetGuidance([...companies.keys()]);
  const current = currentReportingQuarter();
  const rows: GuidanceUpgradeRow[] = [];
  const readable: ScanCompany[] = [];
  for (const [code, company] of companies) {
    const record = guidance.get(code);
    if (!record) continue;
    readable.push(company);
    const row = buildGuidanceUpgradeRow(company, record.items, current, record.credibility);
    if (row) rows.push(row);
  }
  return { rows, readable };
}

/** Every company with a raised live commitment, plus every company with guidance on record. Throws on a failed read. */
export const getGuidanceUpgradeRows = unstable_cache(withBackoff("scanners: guidance upgrades", fetchGuidanceUpgradeRows), ["scanners-guidance-upgrades-v5"], { revalidate: 600 });

// ── Broker scans (Under the radar, Targets raised / cut, Street vs price, Upside) ──
//
// ONE cached read for all four (D4). It caches narrow rows only (D2) — every broker
// note without its headline, the valuation row cut to the reverse_dcf paths the Broker
// Notes tab's blocks read, and the live-Read legs — so the entry stays a fraction of
// Next's 2 MB data-cache limit as notes grow nightly. Nothing is normalized here:
// normalizeBrokerNotes runs per company at render with `now` (lib/scanners/broker.ts),
// the same render-time freshness rule as PEG and GARP. Every company is a row, notes or
// not, because Under the radar's universe is the company list.

const toFiniteOrNull = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

// PostgREST caps an unpaginated select at 1000 rows. Paged on message_id (the primary
// key) so a nightly upsert during the read can't skip or repeat a row.
const NOTES_PAGE = 1000;

async function readBrokerNotes(): Promise<Record<string, unknown>[]> {
  const supabase = createPublicReadClient();
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += NOTES_PAGE) {
    const { data, error } = await supabase
      .from("broker_notes")
      .select(BROKER_NOTE_SCAN_SELECT)
      .order("message_id", { ascending: true })
      .range(from, from + NOTES_PAGE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < NOTES_PAGE) break;
  }
  return rows;
}

async function fetchBrokerScanRows(): Promise<BrokerScanRow[]> {
  const supabase = createPublicReadClient();
  const [companies, notes, valuationRes, concall, growthRes] = await Promise.all([
    readCompanies(),
    readBrokerNotes(),
    supabase.from("valuation_check").select(BROKER_VALUATION_SELECT).eq("valuation_published", true),
    // The live board Read's legs, built exactly as app/sectors/page.tsx builds them (D20):
    // the recency-weighted 4Q blend and the gated valuation leg from getConcallData, and
    // the latest growth_outlook score per company.
    getConcallData(),
    supabase
      .from("growth_outlook")
      .select("company, growth_score, run_timestamp")
      .order("run_timestamp", { ascending: false }),
  ]);
  if (valuationRes.error) throw valuationRes.error;
  if (growthRes.error) throw growthRes.error;

  const notesByCode = new Map<string, unknown[]>();
  for (const raw of notes) {
    const code = upper(typeof raw.company_code === "string" ? raw.company_code : null);
    if (!code) continue;
    const list = notesByCode.get(code) ?? [];
    list.push(brokerNoteForScan(raw));
    notesByCode.set(code, list);
  }

  const valuationByCode = new Map<string, BrokerScanRow["valuation"]>();
  for (const raw of (valuationRes.data ?? []) as unknown as BrokerValuationSelectRow[]) {
    const row = brokerValuationFromSelect(raw);
    if (row.company_code) valuationByCode.set(row.company_code, row);
  }

  const legByCode = new Map<string, { blend: number | null; valuation: number | null }>();
  for (const row of concall.rows) {
    legByCode.set(row.company.toUpperCase(), {
      blend: toFiniteOrNull(row["Latest 4Q Blend"]),
      valuation: toValuationScale(toFiniteOrNull(row.valuationScore)),
    });
  }
  const latestGrowth = new Map<string, number | null>();
  for (const row of (growthRes.data ?? []) as Array<{ company: string | null; growth_score: unknown }>) {
    const key = row.company?.trim().toUpperCase();
    if (!key || latestGrowth.has(key)) continue; // newest-first: the first row is the latest run
    latestGrowth.set(key, toFiniteOrNull(row.growth_score));
  }

  const rows: BrokerScanRow[] = [];
  for (const [code, company] of companies) {
    const leg = legByCode.get(code);
    const nameKey = (company.name ?? "").trim().toUpperCase();
    rows.push({
      ...company,
      notes: notesByCode.get(code) ?? [],
      valuation: valuationByCode.get(code) ?? null,
      legs: {
        concallScore: leg?.blend ?? null,
        growthScore: latestGrowth.get(code) ?? latestGrowth.get(nameKey) ?? null,
        valuationScore: leg?.valuation ?? null,
      },
    });
  }
  return rows;
}

/** Every company with its broker notes, narrow valuation row and Read legs. Throws on a failed read. */
export const getBrokerScanRows = unstable_cache(withBackoff("scanners: broker scans", fetchBrokerScanRows), ["scanners-broker-v1"], { revalidate: 600 });
