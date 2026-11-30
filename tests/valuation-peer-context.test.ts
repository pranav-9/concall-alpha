import assert from "node:assert/strict";

import { normalizeValuationCheck } from "../lib/valuation-check/normalize";
import type { ValuationCheckRow } from "../lib/valuation-check/types";

// 2026-11-30: Screener's peers API died; concallyser now reads the company page's embedded
// peer table, whose median row covers the peers Screener curates for the company, not the
// whole industry. The section's copy must follow `peers.median_basis`.
const base = {
  company_code: "COFORGE",
  relative_valuation: {},
  reverse_dcf: {},
  market_data: { eps_summary: null },
};

const peerSet = normalizeValuationCheck({
  ...base,
  peers: { industry_median_pe: 17.3, industry_n: 16, median_basis: "peer_set", source: "page_embedded" },
} as unknown as ValuationCheckRow);
assert.equal(peerSet?.peerContext?.peerSet, true);
assert.equal(peerSet?.peerContext?.medianPe, 17.3);
assert.equal(peerSet?.peerContext?.industryN, 16);

const legacy = normalizeValuationCheck({
  ...base,
  peers: { industry_median_pe: 18.0, industry_n: 72 },
} as unknown as ValuationCheckRow);
assert.equal(legacy?.peerContext?.peerSet, false, "rows scraped before 2026-11-30 keep the industry wording");

console.log("valuation-peer-context: all assertions passed");
