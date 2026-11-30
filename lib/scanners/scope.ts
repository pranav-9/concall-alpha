// Which companies the scans run over, and what each scan finds there. PURE, so
// the watchlist filter's rules are pinned by tests (the signed-in path can't be
// browser-checked headless):
//   - default: the discovery-listed companies (a scanner is a discovery surface);
//   - `mine`: the reader's watchlist companies, listed or NOT — watchlists are
//     user-owned and unfiltered, so a watched large cap still gets scanned.

import type { ReportingQuarter } from "@/lib/current-quarter";

import {
  buildBrokerUpsideScan,
  buildStreetVsPriceScan,
  buildTargetRevisionScan,
  buildUnderRadarScan,
  type BrokerScanRow,
  type BrokerUpsideScan,
  type StreetVsPriceScan,
  type TargetRevisionScan,
  type UnderRadarScan,
} from "./broker";
import { buildGarpScan, type GarpRow, type GarpScan } from "./garp";
import { buildGuidanceUpgradeScan, type GuidanceUpgradeRow, type GuidanceUpgradeScan } from "./guidance-upgrades";
import { buildOrderBookScan, type OrderBookRow, type OrderBookScan } from "./order-book";
import { buildPegScan, type PegRow, type PegScan } from "./peg";
import { buildTrendScan, type TrendRow, type TrendScan } from "./price-trend";
import { buildRedFlagScan, type RedFlagRow, type RedFlagScan, type ScanCompany } from "./red-flags";

export type ScanInputs = {
  redFlagRows: RedFlagRow[] | null;
  pegRows: PegRow[] | null;
  guidance: { rows: GuidanceUpgradeRow[]; readable: ScanCompany[] } | null;
  trendRows: TrendRow[] | null;
  garpRows: GarpRow[] | null;
  orderBookRows: OrderBookRow[] | null;
  /**
   * One read for all four broker scans (getBrokerScanRows), so a page reads the broker
   * rows once however many broker scans it shows; null (not asked for, or a failed read)
   * makes all four unavailable together.
   */
  brokerRows: BrokerScanRow[] | null;
};

export type Scans = {
  redFlags: RedFlagScan | null;
  peg: PegScan | null;
  guidance: GuidanceUpgradeScan | null;
  trend: TrendScan | null;
  garp: GarpScan | null;
  orderBook: OrderBookScan | null;
  underRadar: UnderRadarScan | null;
  targetRevisions: TargetRevisionScan | null;
  streetVsPrice: StreetVsPriceScan | null;
  brokerUpside: BrokerUpsideScan | null;
};

export type ScanCounts = {
  "red-flags": number | null;
  peg: number | null;
  guidance: number | null;
  trend: number | null;
  garp: number | null;
  "order-book": number | null;
  "under-radar": number | null;
  "target-revisions": number | null;
  "street-vs-price": number | null;
  "broker-upside": number | null;
};

export const listedScope = (c: ScanCompany) => c.listed;
export const watchlistScope = (codes: ReadonlySet<string>) => (c: ScanCompany) => codes.has(c.code);

/** Every scan over one universe. A null input (failed read) stays a null scan. */
export function buildScans(
  inputs: ScanInputs,
  scope: (c: ScanCompany) => boolean,
  current: ReportingQuarter,
  now: Date = new Date(),
): Scans {
  return {
    redFlags: inputs.redFlagRows ? buildRedFlagScan(inputs.redFlagRows.filter(scope)) : null,
    peg: inputs.pegRows ? buildPegScan(inputs.pegRows.filter(scope), now) : null,
    guidance: inputs.guidance
      ? buildGuidanceUpgradeScan(
          inputs.guidance.rows.filter(scope),
          inputs.guidance.readable.filter(scope).length,
          current,
        )
      : null,
    trend: inputs.trendRows ? buildTrendScan(inputs.trendRows.filter(scope), now) : null,
    garp: inputs.garpRows ? buildGarpScan(inputs.garpRows.filter(scope), now) : null,
    orderBook: inputs.orderBookRows ? buildOrderBookScan(inputs.orderBookRows.filter(scope), now) : null,
    ...buildBrokerScans(inputs.brokerRows, scope, now),
  };
}

function buildBrokerScans(
  brokerRows: BrokerScanRow[] | null,
  scope: (c: ScanCompany) => boolean,
  now: Date,
): Pick<Scans, "underRadar" | "targetRevisions" | "streetVsPrice" | "brokerUpside"> {
  if (!brokerRows) return { underRadar: null, targetRevisions: null, streetVsPrice: null, brokerUpside: null };
  const rows = brokerRows.filter(scope);
  return {
    underRadar: buildUnderRadarScan(rows, now),
    targetRevisions: buildTargetRevisionScan(rows, now),
    streetVsPrice: buildStreetVsPriceScan(rows, now),
    brokerUpside: buildBrokerUpsideScan(rows, now),
  };
}

/** What each scan tab's count reads. */
export function scanCounts(scans: Scans): ScanCounts {
  return {
    "red-flags": scans.redFlags?.flagged.length ?? null,
    peg: scans.peg?.hits.length ?? null,
    guidance: scans.guidance?.rows.length ?? null,
    // Every fresh company lands in a group, so the tab counts what it scanned.
    trend: scans.trend?.scanned ?? null,
    garp: scans.garp?.hits.length ?? null,
    // Every fresh company with a book is a row, so the card counts what it scanned.
    "order-book": scans.orderBook?.scanned ?? null,
    // Broker scans: what each page lists up top.
    "under-radar": scans.underRadar?.rows.length ?? null,
    "target-revisions": scans.targetRevisions?.listed ?? null,
    "street-vs-price": scans.streetVsPrice?.comparable ?? null,
    // The ranked list only; the "Fewer recent targets" fold is not counted.
    "broker-upside": scans.brokerUpside?.main.length ?? null,
  };
}
