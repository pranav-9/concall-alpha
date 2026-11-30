import assert from "node:assert/strict";

import {
  BROKER_SCANS,
  BROKER_SCANS_INDEXED,
  scanGroups,
  sitemapScanPaths,
  toScanId,
  visibleScans,
  wantsBrokerRows,
} from "../app/scanners/href";
import { SCAN_GROUP_META, SCAN_META, scanMetadata } from "../app/scanners/meta";
import { BOARD_READS, classifyBoardRead } from "../lib/board-read";
import { normalizeBrokerNotes } from "../lib/broker-notes/normalize";
import { revisionDirection, targetRevisions } from "../lib/broker-notes/revisions";
import { brokerNoteRowSchema, type BrokerNoteRow } from "../lib/broker-notes/types";
import {
  BROKER_NOTE_SCAN_SELECT,
  BROKER_SCAN_COPY,
  BROKER_VALUATION_PATHS,
  BROKER_VALUATION_SELECT,
  brokerNoteForScan,
  brokerValuationFromSelect,
  buildBrokerUpsideScan,
  buildStreetVsPriceScan,
  buildTargetRevisionScan,
  buildUnderRadarScan,
  cagrWindowStartFy,
  lastCompletedFiscalYear,
  parseStreetSort,
  streetGroupsInOrder,
  targetDateRangeLabel,
  type BrokerScanRow,
  type BrokerValuationRow,
} from "../lib/scanners/broker";
import { buildScans, listedScope, scanCounts, type ScanInputs } from "../lib/scanners/scope";
import { normalizeValuationCheck } from "../lib/valuation-check/normalize";
import type { ValuationCheckRow } from "../lib/valuation-check/types";

const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (err) {
    console.error(`  FAIL ${name}`);
    throw err;
  }
};

const NOW = new Date("2026-11-30T06:00:00Z");
const close = (a: number | null | undefined, b: number, msg?: string) =>
  assert.ok(a != null && Math.abs(a - b) < 1e-6, `${msg ?? ""} ${a} ≈ ${b}`);

let nextId = 5000;
const note = (o: Partial<BrokerNoteRow> = {}): BrokerNoteRow => ({
  schema_version: "broker_notes_v1",
  message_id: nextId++,
  company_code: "TEST",
  report_date: "2026-11-10",
  broker: "Axis Securities",
  broker_raw: "Axis Securities",
  note_type: "company_update",
  headline: null,
  direction: null,
  stated_upside_pct: null,
  target_price: null,
  target_source: null,
  has_estimate: false,
  rating_raw: null,
  rating_bucket: "not_read",
  rating_source: "none",
  revenue_cagr_pct: null,
  ebitda_cagr_pct: null,
  pat_cagr_pct: null,
  cagr_horizon: null,
  loaded_at: "2026-11-30T00:00:00+00:00",
  ...o,
});
/** A target note written when the price was `implied`: target = implied × (1 + upside). */
const tgt = (broker: string, date: string, target: number, upsidePct: number | null, o: Partial<BrokerNoteRow> = {}) =>
  note({
    broker,
    broker_raw: broker,
    report_date: date,
    target_price: target,
    stated_upside_pct: upsidePct,
    direction: upsidePct === null ? null : "UPSIDE",
    target_source: "caption",
    ...o,
  });
/** A read note with a PAT forecast. */
const growthNote = (broker: string, pat: number, horizon: string | null, o: Partial<BrokerNoteRow> = {}) =>
  note({
    broker,
    broker_raw: broker,
    has_estimate: true,
    rating_source: "pdf_read",
    rating_raw: "BUY",
    rating_bucket: "bullish",
    pat_cagr_pct: pat,
    cagr_horizon: horizon,
    ...o,
  });

const valuationRow = (
  o: { code?: string; price?: number | null; pricedAsOf?: string | null; rdcf?: Record<string, unknown> } = {},
): BrokerValuationRow => ({
  company_code: o.code ?? "TEST",
  priced_as_of: o.pricedAsOf === undefined ? "2026-11-27" : o.pricedAsOf,
  price_at_run: o.price === undefined ? 1000 : o.price,
  reverse_dcf: {
    ladder_basis: "earnings",
    ladder_metric: "pat",
    phase5_scenarios: { downside: 0.1, base: 0.3, upside: 0.4 },
    implied_cagr_pct: 30,
    ...o.rdcf,
  },
});

const row = (
  code: string,
  notes: BrokerNoteRow[],
  o: Partial<Omit<BrokerScanRow, "notes">> = {},
): BrokerScanRow => ({
  code,
  name: `${code} Ltd`,
  sector: null,
  listed: true,
  notes: notes.map((n) => ({ ...n, company_code: code })),
  valuation: null,
  legs: { concallScore: 6, growthScore: 6, valuationScore: 5 },
  ...o,
});

// ── Revisions: pairing, guard, direction, price-moved mark ───────────────────

const pairOf = (rows: BrokerNoteRow[]) => targetRevisions(rows, NOW);

test("revisions: a note with no stated move forms no listed pair and is counted unchecked (D7)", () => {
  const out = pairOf([tgt("A", "2026-08-01", 1000, 10), tgt("A", "2026-11-01", 1100, null)]);
  assert.equal(out.revisions.length, 0);
  assert.equal(out.unchecked, 1);
  assert.equal(out.rejected, 0);
  assert.equal(pairOf([tgt("A", "2026-08-01", 1000, null), tgt("A", "2026-11-01", 1100, 10)]).unchecked, 1);
});

test("revisions: a 2:1 split (implied-price ratio 0.5) is rejected and counted, never a −50% cut", () => {
  // Written at 1,000 then at 500 (after the split): targets 1,100 → 550.
  const out = pairOf([tgt("A", "2026-08-01", 1100, 10), tgt("A", "2026-11-01", 550, 10)]);
  assert.equal(out.revisions.length, 0);
  assert.equal(out.rejected, 1);
  assert.equal(out.unchecked, 0);
  // A downside of 100% implies no price at all: rejected, not unchecked.
  const dead = pairOf([tgt("A", "2026-08-01", 1100, 10), tgt("A", "2026-11-01", 100, 100, { direction: "DOWNSIDE" })]);
  assert.equal(dead.rejected, 1);
});

test("revisions: the previous target pairs at 365 days before the new one, not at 366 (D8)", () => {
  // New note 2026-11-01; 365 days earlier is 2025-11-01.
  assert.equal(pairOf([tgt("A", "2025-11-01", 1000, 10), tgt("A", "2026-11-01", 1100, 10)]).revisions.length, 1);
  const far = pairOf([tgt("A", "2025-10-31", 1000, 10), tgt("A", "2026-11-01", 1100, 10)]);
  assert.equal(far.revisions.length, 0);
  assert.equal(far.unchecked + far.rejected, 0, "no pair formed, nothing counted");
});

test("revisions: only a new target from the last 90 days pairs; a broker pairs with itself only", () => {
  // 2026-09-01 is exactly 90 days before 30 Nov; 2026-08-31 is 91.
  assert.equal(pairOf([tgt("A", "2026-06-01", 1000, 10), tgt("A", "2026-09-01", 1050, 10)]).revisions.length, 1);
  assert.equal(pairOf([tgt("A", "2026-06-01", 1000, 10), tgt("A", "2026-08-31", 1050, 10)]).revisions.length, 0);
  assert.equal(pairOf([tgt("A", "2026-08-01", 1000, 10), tgt("B", "2026-11-01", 1050, 10)]).revisions.length, 0);
  // Two new targets in 90 days: each pairs with the one before it.
  const chain = pairOf([tgt("A", "2026-06-01", 1000, 10), tgt("A", "2026-09-15", 1050, 10), tgt("A", "2026-11-15", 1100, 10)]);
  assert.deepEqual(chain.revisions.map((r) => [r.from.price, r.to.price]), [[1050, 1100], [1000, 1050]]);
  // A note without a target is not a "previous target".
  const skip = pairOf([tgt("A", "2026-06-01", 1000, 10), note({ broker: "A", report_date: "2026-10-01" }), tgt("A", "2026-11-01", 1100, 10)]);
  assert.deepEqual(skip.revisions.map((r) => r.from.date), ["2026-06-01"]);
});

test("revisions: under 1% is unchanged; ±1.0% is raised / cut (D9)", () => {
  assert.equal(revisionDirection(1000, 1009.9), "unchanged", "+0.99%");
  assert.equal(revisionDirection(1000, 1010), "raised", "+1.0%");
  assert.equal(revisionDirection(1000, 990), "cut", "−1.0%");
  assert.equal(revisionDirection(700, 707), "raised", "+1.0% on other numbers");
  assert.equal(revisionDirection(1250, 1250), "unchanged");
  const out = pairOf([tgt("A", "2026-08-01", 1000, 10), tgt("A", "2026-11-01", 1009.9, 10)]);
  assert.equal(out.revisions[0].direction, "unchanged");
  close(out.revisions[0].changePct, 0.99);
});

test("revisions: a pair whose implied price moved more than 15% is marked (D19)", () => {
  // Old note written at 1,000 (1,100 at 10%); the new one at 1,000 × ratio.
  const moved = (ratio: number) =>
    pairOf([tgt("A", "2026-08-01", 1100, 10), tgt("A", "2026-11-01", 1000 * ratio * 1.1, 10)]).revisions[0];
  close(moved(0.84).priceMovedPct, -16, "0.84 marked");
  assert.equal(moved(0.86).priceMovedPct, null, "0.86 not marked");
  close(moved(1.16).priceMovedPct, 16, "1.16 marked");
  assert.equal(moved(0.84).direction, "cut");
});

// ── Targets raised / cut builder (D10) ───────────────────────────────────────

test("revision scan: Raised / Cut / Mixed groups, their orders, unchanged-only counted not listed", () => {
  const pair = (broker: string, from: number, to: number) => [
    tgt(broker, "2026-08-01", from, 10),
    tgt(broker, "2026-11-01", to, 10),
  ];
  const scan = buildTargetRevisionScan(
    [
      row("SMALLUP", pair("A", 1000, 1050)),
      row("BIGUP", [...pair("A", 1000, 1300), ...pair("B", 1000, 1100), ...pair("C", 1000, 1000)]),
      row("MILDCUT", pair("A", 1000, 950)),
      row("DEEPCUT", pair("A", 1000, 700)),
      // One deep cut and two small raises: Mixed, never "raised".
      row("ONEDEEP", [...pair("A", 1000, 700), ...pair("B", 1000, 1020), ...pair("C", 1000, 1030)]),
      row("TWOMIX", [...pair("A", 1000, 900), ...pair("B", 1000, 1100)]),
      row("FLAT", [...pair("A", 1000, 1005), ...pair("B", 1000, 1000)]),
      row("UNCHECKED", [tgt("A", "2026-08-01", 1000, null), tgt("A", "2026-11-01", 1200, 10)]),
      row("NONE", []),
    ],
    NOW,
  );
  assert.deepEqual(scan.groups.raised.map((r) => r.code), ["BIGUP", "SMALLUP"], "biggest median rise first");
  assert.deepEqual(scan.groups.cut.map((r) => r.code), ["DEEPCUT", "MILDCUT"], "deepest median cut first");
  assert.deepEqual(scan.groups.mixed.map((r) => r.code), ["ONEDEEP", "TWOMIX"], "most brokers first");
  assert.equal(scan.unchangedOnly, 1, "FLAT counted, not listed");
  assert.equal(scan.listed, 6);
  assert.equal(scan.unchecked, 1);
  const bigUp = scan.groups.raised[0];
  close(bigUp.medianPct, 20, "median of the raises (+30%, +10%), the unchanged pair aside");
  assert.equal(bigUp.revisions.length, 3, "every broker's old → new is on the row, unchanged too");
  assert.deepEqual([bigUp.raised, bigUp.cut, bigUp.unchanged, bigUp.brokerCount], [2, 0, 1, 3]);
  close(scan.groups.cut[0].medianPct, -30);
  assert.equal(scan.groups.mixed[0].medianPct, null);
});

// ── Under the radar (D14 / D20) ──────────────────────────────────────────────

test("under radar: 0 notes and 1 broker listed, 2 brokers not; ordered by the live Read, no Read last", () => {
  const legs = (c: number | null, g: number | null, v: number | null) => ({ concallScore: c, growthScore: g, valuationScore: v });
  const legsByCode = {
    NONOTES: legs(7, 7, 6),
    ONE: legs(8, 8, 7),
    TWO: legs(9, 9, 9),
    OLDNOTES: legs(5, 5, 5),
    NOREAD: legs(null, null, null),
    NOQUARTER: legs(null, 7, 6),
  } as const;
  const notesByCode: Record<keyof typeof legsByCode, BrokerNoteRow[]> = {
    NONOTES: [],
    // "A" and "a " are one firm to the tab.
    ONE: [note({ broker: "A", report_date: "2026-10-01" }), note({ broker: "a ", report_date: "2026-09-01" })],
    TWO: [note({ broker: "A" }), note({ broker: "B" })],
    OLDNOTES: [note({ broker: "A", report_date: "2026-03-01" }), note({ broker: "B", report_date: "2026-02-01" })],
    NOREAD: [],
    NOQUARTER: [],
  };
  const codes = Object.keys(legsByCode) as Array<keyof typeof legsByCode>;
  const scan = buildUnderRadarScan(codes.map((code) => row(code, notesByCode[code], { legs: legsByCode[code] })), NOW);
  assert.equal(scan.scanned, 6, "the universe is the company list, notes or not");
  assert.deepEqual(scan.rows.map((r) => r.code), ["ONE", "NONOTES", "NOQUARTER", "OLDNOTES", "NOREAD"]);
  assert.deepEqual(
    scan.rows.map((r) => r.brokerCount),
    [1, 0, 0, 0, 0],
    "the tab's count: distinct brokers (case-folded) in 180 days; older notes don't count",
  );
  assert.equal(scan.noNotes, 4);
  assert.equal(scan.rows.find((r) => r.code === "OLDNOTES")?.latestNoteDate, "2026-03-01");
  assert.equal(scan.rows.find((r) => r.code === "NONOTES")?.latestNoteDate, null);
  for (const r of scan.rows) {
    const expected = classifyBoardRead(legsByCode[r.code as keyof typeof legsByCode]);
    assert.equal(r.readScore, expected.score, `${r.code}: the Read is classifyBoardRead's`);
    assert.equal(r.readLabel, BOARD_READS[expected.key].label);
  }
  assert.equal(scan.rows[scan.rows.length - 1].readScore, null, "no Read sorts last");
  assert.equal(scan.rows.find((r) => r.code === "NOQUARTER")?.readLabel, "No read", "a score without a quarter has no named Read");
});

test("under radar copy: the archive we track, never 'brokers ignore' (D14)", () => {
  const blurb = SCAN_META["under-radar"].blurb;
  assert.match(blurb, /archive/);
  assert.match(blurb, /one channel/);
  assert.doesNotMatch(blurb, /ignore/i);
  for (const text of [BROKER_SCAN_COPY.underRadarIntro, BROKER_SCAN_COPY.underRadarEmpty(false), BROKER_SCAN_COPY.underRadarEmpty(true)]) {
    assert.match(text, /archive we track/);
    assert.doesNotMatch(text, /ignore/i);
  }
  assert.doesNotMatch(BROKER_SCAN_COPY.underRadarIntro, /no analyst cover/i);
});

test("broker scan copy: no IRR, no buy / sell words, and the tab's real price-fit rule (O10)", () => {
  const texts = [
    ...BROKER_SCANS.flatMap((id) => [SCAN_META[id].label, SCAN_META[id].blurb, SCAN_META[id].countNoun]),
    BROKER_SCAN_COPY.underRadarIntro,
    BROKER_SCAN_COPY.priceFitRule,
    BROKER_SCAN_COPY.revisionGuard,
  ];
  for (const text of texts) {
    assert.doesNotMatch(text, /\bIRR\b/);
    assert.doesNotMatch(text, /\b(buy|sell|recommend\w*)\b/i, text);
  }
  assert.match(BROKER_SCAN_COPY.priceFitRule, /0\.65–1\.55/);
  assert.match(BROKER_SCAN_COPY.priceFitRule, /0\.2–5/);
  assert.match(BROKER_SCAN_COPY.revisionGuard, /cannot tell a split or bonus/);
});

// ── Street vs price (D12 / D15) ──────────────────────────────────────────────

test("fiscal year: the last completed Apr–Mar year rolls on 1 April", () => {
  assert.equal(lastCompletedFiscalYear(new Date("2026-11-30T06:00:00Z")), 2026);
  assert.equal(lastCompletedFiscalYear(new Date("2027-03-31T12:00:00Z")), 2026);
  assert.equal(lastCompletedFiscalYear(new Date("2027-04-01T06:00:00Z")), 2027);
});

test("window parse: FY26-29E, FY26-29II and FY2026-29 start at FY26; empty or prose don't parse", () => {
  assert.equal(cagrWindowStartFy("FY26-29E"), 2026);
  assert.equal(cagrWindowStartFy("FY26-28"), 2026);
  assert.equal(cagrWindowStartFy("FY26-29II"), 2026);
  assert.equal(cagrWindowStartFy(" FY2026–29E"), 2026);
  assert.equal(cagrWindowStartFy("FY25-28E"), 2025);
  assert.equal(cagrWindowStartFy(""), null);
  assert.equal(cagrWindowStartFy(null), null);
  assert.equal(cagrWindowStartFy("3-year"), null);
});

const streetRow = (code: string, figures: Array<[number, string | null]>, o: Partial<Omit<BrokerScanRow, "notes">> = {}, rdcf?: Record<string, unknown>) =>
  row(
    code,
    figures.map(([pat, window], i) => growthNote(`B${i}`, pat, window)),
    { valuation: valuationRow({ code, rdcf }), ...o },
  );

test("street vs price: ahead / behind / inside, gap to the range edge, single-broker point range", () => {
  const scan = buildStreetVsPriceScan(
    [
      streetRow("AHEAD", [[18, "FY26-29E"], [22, "FY26-28E"]], {}, { implied_cagr_pct: 31 }),
      streetRow("BEHIND", [[18, "FY26-29E"], [26, "FY26-28E"]], {}, { implied_cagr_pct: 10 }),
      streetRow("INSIDE", [[18, "FY26-29E"], [26, "FY26-28E"]], {}, { implied_cagr_pct: 20 }),
      streetRow("POINT", [[20, "FY26-28E"]], {}, { implied_cagr_pct: 20 }),
      streetRow("POINTUP", [[20, "FY26-28E"]], {}, { implied_cagr_pct: 24 }),
      streetRow("FARAHEAD", [[10, "FY26-28E"]], {}, { implied_cagr_pct: 40 }),
    ],
    NOW,
  );
  assert.deepEqual(scan.groups.ahead.map((r) => r.code), ["FARAHEAD", "AHEAD", "POINTUP"], "biggest gap first");
  assert.deepEqual(scan.groups.behind.map((r) => r.code), ["BEHIND"]);
  assert.deepEqual(scan.groups.inside.map((r) => r.code), ["INSIDE", "POINT"]);
  const ahead = scan.groups.ahead.find((r) => r.code === "AHEAD")!;
  close(ahead.gapPts, 9, "price-assumes − highest broker figure, not the midpoint");
  assert.deepEqual([ahead.lowPct, ahead.highPct, ahead.brokerCount, ahead.metricLabel], [18, 22, 2, "Profit"]);
  assert.deepEqual(ahead.windows, ["FY26-28E", "FY26-29E"]);
  close(scan.groups.behind[0].gapPts, 8, "lowest − price-assumes");
  assert.equal(scan.groups.inside[0].gapPts, null);
  assert.equal(scan.comparable, 6);
  assert.equal(scan.baseYear, "FY26");
});

test("street vs price: only windows starting at the last completed FY count; the rest are counted", () => {
  const scan = buildStreetVsPriceScan(
    [
      streetRow("MIXED", [[18, "FY26-29E"], [40, "FY25-28E"], [35, ""], [33, null]], {}, { implied_cagr_pct: 30 }),
      streetRow("OLDBASE", [[20, "FY25-28E"]], {}, { implied_cagr_pct: 30 }),
      streetRow("ODD", [[20, "FY26-29II"]], {}, { implied_cagr_pct: 30 }),
    ],
    NOW,
  );
  const mixed = scan.groups.ahead.find((r) => r.code === "MIXED")!;
  assert.deepEqual([mixed.lowPct, mixed.highPct, mixed.brokerCount], [18, 18, 1], "range recomputed from FY26 figures only");
  assert.ok(scan.groups.ahead.some((r) => r.code === "ODD"), "FY26-29II parses as FY26");
  assert.equal(scan.excludedFigures, 4, "FY25, empty and missing windows (MIXED) + FY25 (OLDBASE)");
  assert.equal(scan.droppedCompanies, 1, "OLDBASE has nothing left to compare");
  assert.equal(scan.comparable, 2);
  // After 1 April 2027 the base year is FY27, so FY26 windows stop counting.
  const april = buildStreetVsPriceScan(
    [row("NEXTYEAR", [growthNote("A", 20, "FY26-29E", { report_date: "2027-03-20" })], {
      valuation: valuationRow({ code: "NEXTYEAR", pricedAsOf: "2027-03-30" }),
    })],
    new Date("2027-04-01T06:00:00Z"),
  );
  assert.equal(april.comparable, 0);
  assert.equal(april.baseYear, "FY27");
  assert.equal(april.droppedCompanies, 1);
});

test("street vs price: rebased and residual-income valuations are not compared; a stale price is held back", () => {
  const scan = buildStreetVsPriceScan(
    [
      streetRow("REBASED", [[20, "FY26-29E"]], {}, {
        ladder_rebase: { metric: "pat", fy_label: "FY26", scenarios_as_stated: { base: 0.25 } },
      }),
      streetRow("RESIDUAL", [[20, "FY26-29E"]], {}, { zone_basis: "delivered_roe" }),
      streetRow("STALE", [[20, "FY26-29E"]], { valuation: valuationRow({ code: "STALE", pricedAsOf: "2026-11-10" }) }),
      streetRow("FRESH", [[20, "FY26-29E"]]),
    ],
    NOW,
  );
  assert.equal(scan.comparable, 1);
  assert.equal(scan.groups.ahead[0]?.code, "FRESH");
  assert.equal(scan.staleCount, 1, "priced 20 days ago: held back and counted");
});

test("street vs price: ?sort= flips which side leads", () => {
  assert.deepEqual(streetGroupsInOrder("ahead"), ["ahead", "behind", "inside"]);
  assert.deepEqual(streetGroupsInOrder("behind"), ["behind", "ahead", "inside"]);
  assert.equal(parseStreetSort("behind"), "behind");
  assert.equal(parseStreetSort("ahead"), "ahead");
  assert.equal(parseStreetSort(undefined), "ahead");
  assert.equal(parseStreetSort("nope"), "ahead");
});

// ── Upside to target (D11 / D17 / D18) ───────────────────────────────────────

const upRow = (code: string, notes: BrokerNoteRow[], o: Partial<Omit<BrokerScanRow, "notes">> = {}) =>
  row(code, notes, { valuation: valuationRow({ code }), ...o });

test("upside: 2 recent targets → main list; 1 broker → fold; a target over 90 days old → fold as older targets", () => {
  const scan = buildBrokerUpsideScan(
    [
      upRow("TWO", [tgt("A", "2026-11-01", 1200, 20), tgt("B", "2026-10-15", 1300, 25)]),
      upRow("LOWER", [tgt("A", "2026-11-01", 1050, 5), tgt("B", "2026-10-15", 1100, 10)]),
      upRow("ONE", [tgt("A", "2026-11-01", 1500, 50)]),
      upRow("OLDER", [tgt("A", "2026-11-01", 1200, 20), tgt("B", "2026-07-01", 1250, 25)]),
      // The third broker's target fails the price-fit check (a 2:1 split since): not counted.
      upRow("GUARDED", [tgt("A", "2026-11-01", 1100, 10), tgt("B", "2026-11-10", 1150, 15), tgt("C", "2026-11-12", 2400, 20)]),
    ],
    NOW,
  );
  assert.deepEqual(scan.main.map((r) => r.code), ["TWO", "GUARDED", "LOWER"], "biggest upside first");
  assert.deepEqual(scan.fold.map((r) => [r.code, r.foldReason]), [["ONE", "1 broker"], ["OLDER", "older targets"]]);
  const two = scan.main[0];
  assert.equal(two.kind, "median");
  assert.equal(two.target, 1250);
  close(two.upsidePct, 25);
  assert.equal(two.recentCount, 2);
  const guarded = scan.main.find((r) => r.code === "GUARDED")!;
  assert.equal(guarded.brokerCount, 2, "the out-of-band target is not counted");
  assert.equal(guarded.excludedCount, 1);
  assert.equal(guarded.target, 1125);
  // OLDER keeps the tab's median over both counted targets, with its date range.
  const older = scan.fold.find((r) => r.code === "OLDER")!;
  assert.equal(older.target, 1225);
  assert.deepEqual([older.asOfFrom, older.asOfTo], ["2026-07-01", "2026-11-01"]);
});

test("upside: figures equal the tab's TargetBlock; a stale or missing price holds the company back, counted", () => {
  const notes = [tgt("A", "2026-11-01", 1200, 20), tgt("B", "2026-10-15", 1300, 25)];
  const scan = buildBrokerUpsideScan(
    [
      upRow("FRESH", notes),
      upRow("STALE", notes, { valuation: valuationRow({ code: "STALE", pricedAsOf: "2026-11-15" }) }),
      upRow("NOPRICE", notes, { valuation: null }),
      upRow("NOTARGET", [note({ broker: "A" })]),
    ],
    NOW,
  );
  assert.deepEqual(scan.main.map((r) => r.code), ["FRESH"]);
  assert.equal(scan.staleCount, 1);
  assert.equal(scan.noPriceCount, 1);
  const tab = normalizeBrokerNotes(
    notes.map((n) => ({ ...n, company_code: "FRESH" })),
    normalizeValuationCheck(valuationRow({ code: "FRESH" }) as unknown as ValuationCheckRow),
    NOW,
  );
  assert.equal(tab.kind, "notes");
  const block = tab.kind === "notes" ? tab.target! : null;
  assert.equal(scan.main[0].target, block?.value);
  assert.equal(scan.main[0].upsidePct, block?.upsideFromPrice?.pct);
  assert.equal(scan.main[0].pricedAsOf, "2026-11-27");
});

test("upside rows: the date label comes from the tab's asOfFrom / asOfTo (D17)", () => {
  assert.equal(targetDateRangeLabel("2026-06-12", "2026-11-03"), "targets Jun–Nov 2026");
  assert.equal(targetDateRangeLabel("2026-11-01", "2026-11-20"), "targets Nov 2026");
  assert.equal(targetDateRangeLabel("2025-12-20", "2026-02-02"), "targets Dec 2025–Feb 2026");
  const scan = buildBrokerUpsideScan([upRow("X", [tgt("A", "2026-09-05", 1200, 20), tgt("B", "2026-11-01", 1300, 25)])], NOW);
  assert.equal(targetDateRangeLabel(scan.main[0].asOfFrom, scan.main[0].asOfTo), "targets Sep–Nov 2026");
});

// ── The loader's narrow rows (D2) ────────────────────────────────────────────

/** What PostgREST returns for BROKER_VALUATION_SELECT on a full row: each `->` path or null. */
const project = (full: { company_code: string; priced_as_of: string | null; price_at_run: number | null; reverse_dcf: Record<string, unknown> | null }) =>
  brokerValuationFromSelect({
    company_code: full.company_code,
    priced_as_of: full.priced_as_of,
    price_at_run: full.price_at_run,
    ...Object.fromEntries(BROKER_VALUATION_PATHS.map((p) => [p, full.reverse_dcf?.[p] ?? null])),
  });

test("narrow valuation: the projected row normalizes to the same target and growth blocks as the full row", () => {
  const fullRdcf = {
    solve_status: "solved",
    zone_vs_phase5: "within",
    anchor_variable: "pat",
    implied_cagr: 0.305,
    implied_cagr_pct: 30.5,
    reading: "long prose the scan never reads",
    held_constant: { margin: 0.12 },
    delivered_cagr: { "5y": 18 },
    delivered_profit_cagr: { "5y": 22 },
    ladder_basis: "earnings",
    ladder_metric: "pat",
    phase5_scenarios: { downside: 0.1, base: 0.4095, upside: 0.5 },
    phase5_revenue_scenarios: { base: 0.2 },
  };
  const fullRow = (rdcf: Record<string, unknown> | null) => ({
    company_code: "TEST",
    priced_as_of: "2026-11-27",
    price_at_run: 1000,
    reverse_dcf: rdcf,
    relative_valuation: { pe: { current: 30 } },
    market_data: { eps_summary: { cagr_5y: 0.2 } },
    verdict: "FAIRLY",
    score: 55,
  });
  const notes = [
    growthNote("A", 22.8, "FY26-28E", { target_price: 1200, direction: "UPSIDE", stated_upside_pct: 20, ebitda_cagr_pct: 19, revenue_cagr_pct: 15 }),
    growthNote("B", 30, "FY26-29E", { target_price: 1300, direction: "UPSIDE", stated_upside_pct: 30, ebitda_cagr_pct: 24, revenue_cagr_pct: 18 }),
  ];
  const cases: Array<[string, Record<string, unknown> | null]> = [
    ["earnings / PAT", fullRdcf],
    ["EBITDA", { ...fullRdcf, ladder_metric: "ebitda" }],
    ["revenue", { ...fullRdcf, ladder_basis: "revenue", ladder_metric: null }],
    ["rebased", { ...fullRdcf, ladder_rebase: { metric: "pat", fy_label: "FY26", ttm_end: "Sep 2026", ttm_over_fy: 1.3, scenarios_as_stated: { base: 0.25 } } }],
    ["residual income", { ...fullRdcf, zone_basis: "delivered_roe" }],
    ["null implied", { ...fullRdcf, implied_cagr_pct: null }],
    ["no reverse DCF", null],
  ];
  for (const [label, rdcf] of cases) {
    const full = fullRow(rdcf);
    const viaFull = normalizeBrokerNotes(notes, normalizeValuationCheck(full as unknown as ValuationCheckRow), NOW);
    const viaNarrow = normalizeBrokerNotes(notes, normalizeValuationCheck(project(full) as unknown as ValuationCheckRow), NOW);
    assert.equal(viaFull.kind, "notes");
    assert.equal(viaNarrow.kind, "notes");
    if (viaFull.kind !== "notes" || viaNarrow.kind !== "notes") continue;
    assert.deepEqual(viaNarrow.target, viaFull.target, `${label}: target block`);
    assert.deepEqual(viaNarrow.growth, viaFull.growth, `${label}: growth block`);
  }
  // The select asks for exactly those paths, each with `->` so a number stays a number.
  assert.equal(
    BROKER_VALUATION_SELECT,
    "company_code, priced_as_of, price_at_run, ladder_basis:reverse_dcf->ladder_basis, ladder_metric:reverse_dcf->ladder_metric, " +
      "ladder_rebase:reverse_dcf->ladder_rebase, phase5_scenarios:reverse_dcf->phase5_scenarios, " +
      "implied_cagr_pct:reverse_dcf->implied_cagr_pct, zone_basis:reverse_dcf->zone_basis",
  );
});

test("narrow notes: every column but headline, and headline put back as null parses", () => {
  const cols = BROKER_NOTE_SCAN_SELECT.split(", ");
  assert.equal(cols.length, 20);
  assert.ok(!cols.includes("headline"));
  const { headline: _h, ...withoutHeadline } = note({ headline: "never cached" });
  void _h;
  const restored = brokerNoteForScan(withoutHeadline);
  assert.equal(restored.headline, null);
  assert.ok(brokerNoteRowSchema.safeParse(restored).success);
});

// ── One read, failure isolation (D4) ─────────────────────────────────────────

test("buildScans: brokerRows null → all four broker scans null; the six others unchanged", () => {
  const base: ScanInputs = {
    redFlagRows: [{ code: "AAA", name: "AAA", sector: null, listed: true, flags: [], watches: [], assessed: 3 }],
    pegRows: [],
    guidance: null,
    trendRows: [],
    garpRows: null,
    orderBookRows: [],
    brokerRows: null,
  };
  const failed = buildScans(base, listedScope, { fy: 2027, qtr: 3, label: "Q3 FY27" }, NOW);
  assert.deepEqual(
    [failed.underRadar, failed.targetRevisions, failed.streetVsPrice, failed.brokerUpside],
    [null, null, null, null],
  );
  const withBroker = buildScans({ ...base, brokerRows: [row("AAA", [])] }, listedScope, { fy: 2027, qtr: 3, label: "Q3 FY27" }, NOW);
  const six = (c: ReturnType<typeof scanCounts>) => [c["red-flags"], c.peg, c.guidance, c.trend, c.garp, c["order-book"]];
  assert.deepEqual(six(scanCounts(failed)), six(scanCounts(withBroker)));
  assert.deepEqual(six(scanCounts(failed)), [0, 0, null, 0, null, 0]);
  assert.equal(scanCounts(withBroker)["under-radar"], 1);
});

// ── Registry, kill switch, indexing (D16 / D21) ──────────────────────────────

const ON = { BROKER_NOTES_ENABLED: "1" };
const OFF = {};

test("flag off: six scans, broker pages 404, no broker read", () => {
  assert.deepEqual([...visibleScans(OFF)], ["red-flags", "peg", "garp", "guidance", "trend", "order-book"]);
  for (const id of BROKER_SCANS) assert.equal(toScanId(id, OFF), null, `${id} 404s with the flag off`);
  assert.equal(toScanId("peg", OFF), "peg");
  assert.equal(wantsBrokerRows([...BROKER_SCANS], OFF), false, "never read broker_notes with the flag off");
  assert.equal(wantsBrokerRows(["peg"], OFF), false);
});

test("flag on: ten scans; one broker read whenever any broker scan is wanted", () => {
  assert.equal(visibleScans(ON).length, 10);
  assert.deepEqual(visibleScans(ON).slice(6), ["under-radar", "target-revisions", "street-vs-price", "broker-upside"]);
  for (const id of BROKER_SCANS) assert.equal(toScanId(id, ON), id);
  assert.equal(wantsBrokerRows(["street-vs-price"], ON), true);
  assert.equal(wantsBrokerRows(visibleScans(ON), ON), true, "the index reads it once for all four");
  assert.equal(wantsBrokerRows(["peg", "garp"], ON), false);
});

test("index groups: the broker four are their own cohort after the six; one group with the flag off", () => {
  const on = scanGroups(ON);
  assert.deepEqual(on.map((g) => g.id), ["research", "broker"]);
  assert.deepEqual([...on[1].scans], [...BROKER_SCANS]);
  assert.deepEqual(on.flatMap((g) => g.scans), [...visibleScans(ON)], "every visible scan listed once, in order");
  const off = scanGroups(OFF);
  assert.deepEqual(off.map((g) => g.id), ["research"], "no empty broker group when the flag is off");
  assert.deepEqual([...off[0].scans], [...visibleScans(OFF)]);
  assert.match(SCAN_GROUP_META.broker.note, /archive we track/);
  assert.doesNotMatch(SCAN_GROUP_META.broker.note, /ignore/i);
});

test("indexing: broker scans out of the sitemap and noindex while BROKER_SCANS_INDEXED is false (D21)", () => {
  assert.equal(BROKER_SCANS_INDEXED, false);
  const paths = sitemapScanPaths(ON);
  assert.equal(paths.length, 6);
  for (const id of BROKER_SCANS) assert.ok(!paths.includes(`/scanners/${id}`), `${id} not in the sitemap`);
  assert.ok(paths.includes("/scanners/peg"));
  assert.equal(sitemapScanPaths(ON, true).length, 10, "flipping the constant lists them");
  assert.equal(sitemapScanPaths(OFF, true).length, 6, "the flag still wins");
  assert.deepEqual(scanMetadata("broker-upside").robots, { index: false, follow: true });
  assert.deepEqual(scanMetadata("under-radar").robots, { index: false, follow: true });
  assert.equal(scanMetadata("peg").robots, undefined, "the six base scans stay indexable");
  assert.equal(scanMetadata("broker-upside", true).robots, undefined);
  assert.equal(scanMetadata("street-vs-price").alternates?.canonical, "/scanners/street-vs-price");
});

console.log("All broker scanner tests passed.");
