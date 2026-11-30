// What each scan is called and how it introduces itself — on the /scanners index
// card, as its own page's title, and in its metadata. One table so the three
// can't drift.

import type { Metadata } from "next";

import { BROKER_SCANS_INDEXED, isBrokerScan, type ScanGroupId, type ScanId } from "./href";

export type ScanMeta = {
  label: string;
  /** The rule in one line — the index card and the page's meta description. */
  blurb: string;
  /** What the index card's number counts ("21 pass"). */
  countNoun: string;
};

export const SCAN_META: Record<ScanId, ScanMeta> = {
  "red-flags": {
    label: "Red flags",
    blurb: "Companies whose forensic checks trip on the annual numbers — cash conversion, debt, pledges and more.",
    countNoun: "flagged",
  },
  peg: {
    label: "PEG ratio",
    blurb: "Priced under 1× PEG on both forward growth and the growth actually delivered.",
    countNoun: "under 1×",
  },
  garp: {
    label: "GARP",
    blurb: "Growth at a reasonable price: a Solid-or-better growth score with a Fair-or-better valuation.",
    countNoun: "pass",
  },
  guidance: {
    label: "Guidance upgrades",
    blurb: "Management raised a live target on the latest call.",
    countNoun: "raised",
  },
  trend: {
    label: "Price trend",
    blurb: "Every company's current price phase — rising, sideways or falling — and whether earnings or the P/E drove it.",
    countNoun: "scanned",
  },
  "order-book": {
    label: "Order book vs market cap",
    blurb: "Signed-but-unbilled work set against today's market value, with how fast the book is growing.",
    countNoun: "disclose a book",
  },
  // The broker scans read the Broker Notes tab's data: sell-side notes from the research
  // archive we track (one channel). Their copy credits the brokers and claims only what
  // that archive shows (D14) — never that brokers ignore a company.
  "under-radar": {
    label: "Under the radar",
    blurb:
      "Companies with the fewest broker notes in the research archive we track (one channel): at most one broker in the last 180 days, best Read first.",
    countNoun: "little-noted",
  },
  "target-revisions": {
    label: "Targets raised / cut",
    blurb:
      "Where a broker's newest target, set in the last 90 days, moved against that same broker's previous target — raised, cut or mixed.",
    countNoun: "with a change",
  },
  "street-vs-price": {
    label: "Street vs price",
    blurb:
      "The growth today's price assumes against the brokers' growth forecasts on the same metric and starting year: ahead of every broker, behind every broker, or inside their range.",
    countNoun: "compared",
  },
  "broker-upside": {
    label: "Upside to target",
    blurb:
      "The brokers' median price target against today's price, for companies with two or more recent targets. The brokers' published views, not ours.",
    countNoun: "ranked",
  },
};

/**
 * The index's group headings. Shown only when both groups are listed; the broker note
 * keeps the scans' own rule: the archive is one channel and the views are the brokers'.
 */
export const SCAN_GROUP_META: Record<ScanGroupId, { heading: string; note: string }> = {
  research: {
    heading: "From our research",
    note: "Read off each company's own page: its forensic checks, valuation, guidance, price and order book.",
  },
  broker: {
    heading: "From broker notes",
    note: "Read off the sell-side notes in the research archive we track (one channel). The brokers' published views, credited to them, not ours.",
  },
};

/** A scan page's metadata. Broker scans stay out of search until BROKER_SCANS_INDEXED (D21). */
export function scanMetadata(id: ScanId, brokerScansIndexed: boolean = BROKER_SCANS_INDEXED): Metadata {
  const { label, blurb } = SCAN_META[id];
  return {
    title: `${label} – Scanners – Story of a Stock`,
    description: blurb,
    alternates: { canonical: `/scanners/${id}` },
    ...(isBrokerScan(id) && !brokerScansIndexed ? { robots: { index: false, follow: true } } : {}),
  };
}
