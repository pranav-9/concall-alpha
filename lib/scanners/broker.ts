// The four broker scans — Under the radar, Targets raised / cut, Street vs price and
// Upside to target. PURE: the loader (getBrokerScanRows, lib/scanners/data.ts) caches
// narrow rows per company; every figure here is worked out at render, with `now`,
// through the Broker Notes tab's own normalizer, so a number on a scan always equals
// the number on that company's tab. Every figure is a broker's published view (credited
// to the brokers) or our own valuation row; nothing here feeds a score.
//
//   BrokerScanRow[] (one per company, listed stamp, notes without headlines,
//   │                narrow valuation row, live-Read legs)
//   ▼  companyView(row, now) — memoised per row + now, shared by the four builders:
//   │    normalizeValuationCheck(narrow row) → normalizeBrokerNotes(notes, valuation, now)
//   ├─ buildUnderRadarScan      ≤ 1 distinct broker in 180 days (the tab's header count),
//   │                           ordered by the live board Read (classifyBoardRead)
//   ├─ buildTargetRevisionScan  targetRevisions(notes, now) → Raised | Cut | Mixed
//   ├─ buildStreetVsPriceScan   the tab's GrowthBlock, broker figures kept only when
//   │                           their window starts at the last completed FY →
//   │                           ahead | behind | inside the brokers' range
//   └─ buildBrokerUpsideScan    the tab's TargetBlock against a FRESH price → main list
//                               (2+ counted targets ≤ 90 days old) | "Fewer recent targets"

import { BOARD_READS, classifyBoardRead, type BoardReadKey } from "@/lib/board-read";
import {
  BROKER_NOTES_RECENT_DAYS,
  median,
  noteAgeDays,
  normalizeBrokerNotes,
  parseBrokerNoteRows,
} from "@/lib/broker-notes/normalize";
import { targetRevisions, type TargetRevision } from "@/lib/broker-notes/revisions";
import { brokerNoteRowSchema, type BrokerNoteRow, type BrokerNotesView } from "@/lib/broker-notes/types";
import { assessStaleness, normalizeValuationCheck } from "@/lib/valuation-check/normalize";
import type { NormalizedValuationCheck, ValuationCheckRow } from "@/lib/valuation-check/types";

import type { ScanCompany } from "./red-flags";

// ── What the loader caches ───────────────────────────────────────────────────

/**
 * The only reverse_dcf fields normalizeValuationCheck reads for the Broker Notes tab's
 * target and growth blocks (lib/valuation-check/normalize.ts). The loader selects these
 * JSON paths and nothing else of the block; tests/scanners-broker.test.ts proves the
 * narrow row normalizes to the same blocks as a full row. Add a path here when
 * normalizeBrokerNotes starts reading another reverse_dcf field.
 */
export const BROKER_VALUATION_PATHS = [
  "ladder_basis",
  "ladder_metric",
  "ladder_rebase",
  "phase5_scenarios",
  "implied_cagr_pct",
  "zone_basis",
] as const;
export type BrokerValuationPath = (typeof BROKER_VALUATION_PATHS)[number];

/** `->` keeps each path's JSON type (a number stays a number), exactly as on the full row. */
export const BROKER_VALUATION_SELECT = [
  "company_code",
  "priced_as_of",
  "price_at_run",
  ...BROKER_VALUATION_PATHS.map((path) => `${path}:reverse_dcf->${path}`),
].join(", ");

export type BrokerValuationSelectRow = {
  company_code: string | null;
  priced_as_of: string | null;
  price_at_run: number | null;
} & Partial<Record<BrokerValuationPath, unknown>>;

/** A valuation_check row cut down to what the tab's blocks read, in the full row's shape. */
export type BrokerValuationRow = {
  company_code: string;
  priced_as_of: string | null;
  price_at_run: number | null;
  reverse_dcf: Partial<Record<BrokerValuationPath, unknown>>;
};

/** The selected JSON paths, nested back under `reverse_dcf` where normalizeValuationCheck looks. */
export function brokerValuationFromSelect(raw: BrokerValuationSelectRow): BrokerValuationRow {
  const reverse_dcf: Partial<Record<BrokerValuationPath, unknown>> = {};
  for (const path of BROKER_VALUATION_PATHS) {
    const value = raw[path];
    if (value !== null && value !== undefined) reverse_dcf[path] = value;
  }
  return {
    company_code: (raw.company_code ?? "").trim().toUpperCase(),
    priced_as_of: raw.priced_as_of ?? null,
    price_at_run: raw.price_at_run ?? null,
    reverse_dcf,
  };
}

/**
 * Every broker_notes column but `headline`: the scans never print one, and it is the
 * bulk of a row. The row contract requires the key, so brokerNoteForScan puts it back
 * as null before anything parses the row.
 */
export const BROKER_NOTE_SCAN_SELECT = Object.keys(brokerNoteRowSchema.shape)
  .filter((key) => key !== "headline")
  .join(", ");

export function brokerNoteForScan(raw: Record<string, unknown>): Record<string, unknown> {
  return { ...raw, headline: null };
}

/** The live board Read's three legs, built as the sectors page builds them. */
export type BrokerReadLegs = {
  /** The recency-weighted 4Q blend (getConcallData "Latest 4Q Blend"), 0-10. */
  concallScore: number | null;
  /** Latest growth_outlook.growth_score, 0-10. */
  growthScore: number | null;
  /** The published, fresh, rateable valuation score rescaled to 0-10. */
  valuationScore: number | null;
};

/** One company, as the loader caches it. Every company is a row, with notes or not. */
export type BrokerScanRow = ScanCompany & {
  /** broker_notes rows with `headline: null`, unparsed — parsed at render. */
  notes: unknown[];
  valuation: BrokerValuationRow | null;
  legs: BrokerReadLegs;
};

// ── The per-company view, shared by the four builders ────────────────────────

type CompanyView = {
  notes: BrokerNoteRow[];
  view: BrokerNotesView;
  valuation: NormalizedValuationCheck | null;
};

// The four builders read the same view off the same row; a page builds them together
// (and twice with the watchlist count), so the work is done once per row and `now`.
const viewCache = new WeakMap<BrokerScanRow, { at: number; view: CompanyView }>();

function companyView(row: BrokerScanRow, now: Date): CompanyView {
  const at = now.getTime();
  const hit = viewCache.get(row);
  if (hit && hit.at === at) return hit.view;
  const valuation = normalizeValuationCheck((row.valuation as unknown as ValuationCheckRow | null) ?? null);
  const view: CompanyView = {
    notes: parseBrokerNoteRows(row.notes).rows,
    view: normalizeBrokerNotes(row.notes, valuation, now),
    valuation,
  };
  viewCache.set(row, { at, view });
  return view;
}

const byName = (a: ScanCompany, b: ScanCompany) => (a.name ?? a.code).localeCompare(b.name ?? b.code);
const company = (row: BrokerScanRow): ScanCompany => ({
  code: row.code,
  name: row.name,
  sector: row.sector,
  listed: row.listed,
});

/** Copy the four views share, kept here so tests pin the claims they make. */
export const BROKER_SCAN_COPY = {
  /** D14: what Under the radar measures — notes in one archive, never analyst coverage. */
  underRadarIntro:
    "Companies with the fewest broker notes in the research archive we track: at most one broker in the last 180 days. The archive is one channel of published broker research, so a company here is little-noted in what we collect, not necessarily uncovered by analysts.",
  underRadarEmpty: (mine: boolean) =>
    mine
      ? "Every one of your watchlist companies has notes from two or more brokers in the research archive we track."
      : "Every covered company has notes from two or more brokers in the research archive we track.",
  /** O10: the tab's actual price-fit rule, both halves. */
  priceFitRule:
    "A broker's latest target counts when it still fits today's price: today's price is 0.65–1.55× the price the note was written at (target ÷ (1 ± the note's stated upside)), or, for a note that states no upside, the target is 0.2–5× today's price.",
  /** D7 / D19: what the revision check can and cannot tell. */
  revisionGuard:
    "Each change is checked against the share price each note was written at (target ÷ (1 ± its stated upside)); a pair whose implied price moved outside 0.65–1.55× is left out as a likely split, bonus or bad value. The check cannot tell a split or bonus inside that band from a real price move.",
} as const;

// ── Under the radar ──────────────────────────────────────────────────────────

/** At most this many distinct brokers in the tab's 180-day window. */
export const UNDER_RADAR_MAX_BROKERS = 1;

export type UnderRadarRow = ScanCompany & {
  /** Distinct brokers with a note in the last 180 days — the tab's header count. */
  brokerCount: number;
  /** The newest note on record, any age; null when the archive has none. */
  latestNoteDate: string | null;
  readKey: BoardReadKey;
  readLabel: string;
  /** The live board Read (classifyBoardRead), 0-10; null = no Read, sorts last. */
  readScore: number | null;
};

export type UnderRadarScan = {
  /** Best Read first; no Read last. */
  rows: UnderRadarRow[];
  /** Every company in scope — the universe comes from the company list, not the notes. */
  scanned: number;
  /** Rows with no note at all in the last 180 days. */
  noNotes: number;
};

/** Best Read first, a row with no Read last, ties by name. */
export function compareUnderRadarRows(a: UnderRadarRow, b: UnderRadarRow): number {
  if (a.readScore == null || b.readScore == null) {
    if (a.readScore == null && b.readScore == null) return byName(a, b);
    return a.readScore == null ? 1 : -1;
  }
  return b.readScore - a.readScore || byName(a, b);
}

export function buildUnderRadarScan(rows: readonly BrokerScanRow[], now: Date = new Date()): UnderRadarScan {
  const out: UnderRadarRow[] = [];
  for (const row of rows) {
    const { view } = companyView(row, now);
    const brokerCount = view.kind === "notes" ? view.header.brokerCount : 0;
    if (brokerCount > UNDER_RADAR_MAX_BROKERS) continue;
    const read = classifyBoardRead(row.legs);
    out.push({
      ...company(row),
      brokerCount,
      latestNoteDate: view.kind === "notes" ? view.header.latestDate : null,
      readKey: read.key,
      readLabel: BOARD_READS[read.key].label,
      readScore: read.score,
    });
  }
  out.sort(compareUnderRadarRows);
  return { rows: out, scanned: rows.length, noNotes: out.filter((r) => r.brokerCount === 0).length };
}

// ── Targets raised / cut ─────────────────────────────────────────────────────

export const REVISION_GROUPS = ["raised", "cut", "mixed"] as const;
export type RevisionGroupKey = (typeof REVISION_GROUPS)[number];

export type RevisionCompanyRow = ScanCompany & {
  /** Every listed change for the company — raised, cut and unchanged — newest first. */
  revisions: TargetRevision[];
  raised: number;
  cut: number;
  unchanged: number;
  /** Distinct brokers behind the listed changes. */
  brokerCount: number;
  /** Raised: median % of the raises. Cut: median % of the cuts. Mixed: null. */
  medianPct: number | null;
};

export type TargetRevisionScan = {
  groups: Record<RevisionGroupKey, RevisionCompanyRow[]>;
  /** Companies listed across the three groups. */
  listed: number;
  /** Companies whose every change was under 1% — counted, not listed. */
  unchangedOnly: number;
  /** Changes left out because a note states no upside (the price check can't run). */
  unchecked: number;
  /** Changes the price check rejected (likely a split, a bonus or a bad value). */
  rejected: number;
};

export function buildTargetRevisionScan(rows: readonly BrokerScanRow[], now: Date = new Date()): TargetRevisionScan {
  const groups: Record<RevisionGroupKey, RevisionCompanyRow[]> = { raised: [], cut: [], mixed: [] };
  let unchangedOnly = 0;
  let unchecked = 0;
  let rejected = 0;
  for (const row of rows) {
    const { notes } = companyView(row, now);
    if (notes.length === 0) continue;
    const result = targetRevisions(notes, now);
    unchecked += result.unchecked;
    rejected += result.rejected;
    if (result.revisions.length === 0) continue;
    const raises = result.revisions.filter((r) => r.direction === "raised");
    const cuts = result.revisions.filter((r) => r.direction === "cut");
    const base = {
      ...company(row),
      revisions: result.revisions,
      raised: raises.length,
      cut: cuts.length,
      unchanged: result.revisions.length - raises.length - cuts.length,
      brokerCount: new Set(result.revisions.map((r) => r.broker.trim().toLowerCase())).size,
    };
    if (raises.length > 0 && cuts.length > 0) groups.mixed.push({ ...base, medianPct: null });
    else if (raises.length > 0) groups.raised.push({ ...base, medianPct: median(raises.map((r) => r.changePct)) });
    else if (cuts.length > 0) groups.cut.push({ ...base, medianPct: median(cuts.map((r) => r.changePct)) });
    else unchangedOnly += 1;
  }
  // Raised: biggest median rise first. Cut: deepest median cut first. Mixed: most brokers first.
  groups.raised.sort((a, b) => (b.medianPct ?? 0) - (a.medianPct ?? 0) || byName(a, b));
  groups.cut.sort((a, b) => (a.medianPct ?? 0) - (b.medianPct ?? 0) || byName(a, b));
  groups.mixed.sort((a, b) => b.brokerCount - a.brokerCount || byName(a, b));
  return {
    groups,
    listed: groups.raised.length + groups.cut.length + groups.mixed.length,
    unchangedOnly,
    unchecked,
    rejected,
  };
}

// ── Street vs price ──────────────────────────────────────────────────────────

/**
 * The last completed Indian fiscal year (April–March) on `now`, as its ending calendar
 * year: FY26 (2026) from 1 Apr 2026 to 31 Mar 2027, FY27 from 1 Apr 2027.
 */
export function lastCompletedFiscalYear(now: Date): number {
  return now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

export const fyLabel = (fy: number) => `FY${String(fy).slice(-2)}`;

const WINDOW_RE = /^\s*FY\s*'?(\d{4}|\d{2})\s*[-–—]\s*(?:FY\s*'?)?(\d{4}|\d{2})/i;

/** "FY26-29E" → 2026; "FY26-29II" → 2026; anything that doesn't read as FY<yy>-<yy> → null. */
export function cagrWindowStartFy(window: string | null | undefined): number | null {
  const m = WINDOW_RE.exec(window ?? "");
  if (!m) return null;
  const start = Number(m[1]);
  return start < 100 ? 2000 + start : start;
}

export const STREET_GROUPS = ["ahead", "behind", "inside"] as const;
export type StreetGroupKey = (typeof STREET_GROUPS)[number];
export type StreetSort = "ahead" | "behind";
export const parseStreetSort = (raw: string | null | undefined): StreetSort => (raw === "behind" ? "behind" : "ahead");

/** The `?sort=` view: the chosen side leads, the other follows, inside-the-range last. */
export function streetGroupsInOrder(sort: StreetSort): StreetGroupKey[] {
  return sort === "behind" ? ["behind", "ahead", "inside"] : ["ahead", "behind", "inside"];
}

export type StreetRow = ScanCompany & {
  group: StreetGroupKey;
  metricLabel: string;
  /** What today's price implies, percent a year over the next 2 years. */
  priceAssumesPct: number;
  /** The brokers' range over the figures kept (window starts at the base year). */
  lowPct: number;
  highPct: number;
  brokerCount: number;
  /** The broker windows used, as printed. */
  windows: string[];
  /** Ahead: price-assumes − highest broker figure; behind: lowest − price-assumes (points). Inside: null. */
  gapPts: number | null;
  pricedAsOf: string | null;
};

export type StreetVsPriceScan = {
  groups: Record<StreetGroupKey, StreetRow[]>;
  /** Companies compared (all three groups). */
  comparable: number;
  /** The base year a broker window must start at ("FY26"). */
  baseYear: string;
  /** Broker figures left out: window starts in another year, or couldn't be read. */
  excludedFigures: number;
  /** Companies with broker figures but none starting at the base year. */
  droppedCompanies: number;
  /** Companies held back: the price under "price assumes" is past the freshness bound. */
  staleCount: number;
};

export function buildStreetVsPriceScan(rows: readonly BrokerScanRow[], now: Date = new Date()): StreetVsPriceScan {
  const groups: Record<StreetGroupKey, StreetRow[]> = { ahead: [], behind: [], inside: [] };
  const baseFy = lastCompletedFiscalYear(now);
  let excludedFigures = 0;
  let droppedCompanies = 0;
  let staleCount = 0;
  for (const row of rows) {
    const { view, valuation } = companyView(row, now);
    if (view.kind !== "notes" || !view.growth || !valuation) continue;
    const growth = view.growth;
    // The tab's own comparability rule: no rebased cases, no residual-income model.
    if (growth.rebased || !growth.priceAssumes) continue;
    if (assessStaleness(valuation, now).stale) {
      staleCount += 1;
      continue;
    }
    const kept = growth.figures.filter((f) => cagrWindowStartFy(f.window) === baseFy);
    excludedFigures += growth.figures.length - kept.length;
    if (kept.length === 0) {
      droppedCompanies += 1;
      continue;
    }
    const pcts = kept.map((f) => f.pct);
    const lowPct = Math.min(...pcts);
    const highPct = Math.max(...pcts);
    const pa = growth.priceAssumes.pct;
    const group: StreetGroupKey = pa > highPct ? "ahead" : pa < lowPct ? "behind" : "inside";
    groups[group].push({
      ...company(row),
      group,
      metricLabel: growth.metricLabel,
      priceAssumesPct: pa,
      lowPct,
      highPct,
      brokerCount: kept.length,
      windows: [...new Set(kept.map((f) => f.window?.trim()).filter((w): w is string => Boolean(w)))].sort(),
      gapPts: group === "ahead" ? pa - highPct : group === "behind" ? lowPct - pa : null,
      pricedAsOf: valuation.pricedAsOf,
    });
  }
  const byGap = (a: StreetRow, b: StreetRow) => (b.gapPts ?? 0) - (a.gapPts ?? 0) || byName(a, b);
  groups.ahead.sort(byGap);
  groups.behind.sort(byGap);
  groups.inside.sort(byName);
  return {
    groups,
    comparable: groups.ahead.length + groups.behind.length + groups.inside.length,
    baseYear: fyLabel(baseFy),
    excludedFigures,
    droppedCompanies,
    staleCount,
  };
}

// ── Upside to target ─────────────────────────────────────────────────────────

/** The main list needs this many counted targets dated within BROKER_NOTES_RECENT_DAYS (D18). */
export const UPSIDE_MIN_RECENT_TARGETS = 2;

export type UpsideFoldReason = "1 broker" | "older targets";

export type UpsideRow = ScanCompany & {
  kind: "single" | "median";
  /** The tab's figure: one broker's target, or the median of the counted targets. */
  target: number;
  low: number;
  high: number;
  brokerCount: number;
  /** Counted targets dated within 90 days. */
  recentCount: number;
  /** Upside of `target` to today's price, percent (negative = target below the price). */
  upsidePct: number;
  price: number;
  pricedAsOf: string;
  /** Oldest and newest dates among the counted targets (the tab's asOfFrom / asOfTo). */
  asOfFrom: string;
  asOfTo: string;
  /** Targets the price-fit check left out. */
  excludedCount: number;
  /** Why the row sits in the fold; null on the main list. */
  foldReason: UpsideFoldReason | null;
};

export type BrokerUpsideScan = {
  /** 2+ counted targets dated within 90 days, biggest upside first. */
  main: UpsideRow[];
  /** Every other company with a counted target and a fresh price, ranked the same way. */
  fold: UpsideRow[];
  /** Companies with a counted target held back: the valuation price is past the freshness bound. */
  staleCount: number;
  /** Companies with a counted target but no published price to measure from. */
  noPriceCount: number;
  latestPricedAsOf: string | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = (iso: string) => ({ month: MONTHS[Number(iso.slice(5, 7)) - 1] ?? "", year: iso.slice(0, 4) });

/** "targets Nov 2026", "targets Jun–Nov 2026", "targets Dec 2025–Feb 2026" — from asOfFrom / asOfTo. */
export function targetDateRangeLabel(asOfFrom: string, asOfTo: string): string {
  const from = monthYear(asOfFrom);
  const to = monthYear(asOfTo);
  if (from.year === to.year) {
    return from.month === to.month ? `targets ${to.month} ${to.year}` : `targets ${from.month}–${to.month} ${to.year}`;
  }
  return `targets ${from.month} ${from.year}–${to.month} ${to.year}`;
}

export const compareUpsideRows = (a: UpsideRow, b: UpsideRow) => b.upsidePct - a.upsidePct || byName(a, b);

export function buildBrokerUpsideScan(rows: readonly BrokerScanRow[], now: Date = new Date()): BrokerUpsideScan {
  const main: UpsideRow[] = [];
  const fold: UpsideRow[] = [];
  let staleCount = 0;
  let noPriceCount = 0;
  for (const row of rows) {
    const { view, valuation } = companyView(row, now);
    if (view.kind !== "notes" || !view.target) continue;
    const target = view.target;
    if (!valuation || valuation.priceAtRun == null || valuation.priceAtRun <= 0) {
      noPriceCount += 1;
      continue;
    }
    // The tab only prints an upside against a fresh price; the scan holds the rest back.
    const upside = target.upsideFromPrice;
    if (!upside || assessStaleness(valuation, now).stale) {
      staleCount += 1;
      continue;
    }
    const recentCount = view.brokers.filter(
      (b) => b.target && !b.target.excluded && noteAgeDays(b.target.asOf, now) <= BROKER_NOTES_RECENT_DAYS,
    ).length;
    const foldReason: UpsideFoldReason | null =
      recentCount >= UPSIDE_MIN_RECENT_TARGETS ? null : target.brokerCount === 1 ? "1 broker" : "older targets";
    const out: UpsideRow = {
      ...company(row),
      kind: target.kind,
      target: target.value,
      low: target.low,
      high: target.high,
      brokerCount: target.brokerCount,
      recentCount,
      upsidePct: upside.pct,
      price: upside.price,
      pricedAsOf: upside.pricedAsOf,
      asOfFrom: target.asOfFrom,
      asOfTo: target.asOfTo,
      excludedCount: target.excludedCount,
      foldReason,
    };
    (foldReason ? fold : main).push(out);
  }
  main.sort(compareUpsideRows);
  fold.sort(compareUpsideRows);
  const latestPricedAsOf = [...main, ...fold].reduce<string | null>(
    (max, r) => (!max || r.pricedAsOf > max ? r.pricedAsOf : max),
    null,
  );
  return { main, fold, staleCount, noPriceCount, latestPricedAsOf };
}
