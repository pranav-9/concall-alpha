import { compareNewest, impliedNotePrice, noteAgeDays } from "./normalize";
import type { BrokerNoteRow } from "./types";

/**
 * Target revisions for the Targets raised / cut scan (/scanners/target-revisions). PURE.
 *
 * For each company + broker, every target note dated within NEW_TARGET_DAYS of `now` is
 * paired with that broker's previous target note, when that one is at most
 * PREVIOUS_TARGET_MAX_GAP_DAYS older. Each pair then runs a ladder:
 *
 *   both notes state a move? ── no ──► unchecked (counted, not listed)            (D7)
 *        │ yes
 *   both imply a price, and new ÷ old implied price inside 0.65–1.55?
 *        │ no ──► rejected (counted, not listed): a split, a bonus or a bad value  (D7)
 *        │ yes
 *   new ÷ old target: under 1% either way = unchanged, else raised / cut            (D9)
 *        │
 *   implied price moved more than 15% between the notes? ──► marked "price moved"  (D19)
 *
 * The implied price is the tab's own helper (impliedNotePrice), so the scan and the tab's
 * price-fit guard use one formula. Brokers are grouped the way the tab groups them
 * (trimmed, case-folded name). The check cannot tell a split or bonus inside the band
 * from a real price move; the scan's footnote says so.
 */

/** A new target counts when its note is at most this many days old. */
export const NEW_TARGET_DAYS = 90;
/** The broker's previous target pairs only when it is at most this many days before the new one (D8). */
export const PREVIOUS_TARGET_MAX_GAP_DAYS = 365;
/** Split guard: new ÷ old implied note price must sit inside this band (the tab's PRICE_FIT_BAND). */
export const REVISION_PRICE_BAND = { low: 0.65, high: 1.55 } as const;
/** A move under this fraction either way is "unchanged" (D9). */
export const UNCHANGED_BELOW = 0.01;
/** Outside this implied-price band (but inside the guard) a pair is marked "price moved" (D19). */
export const PRICE_MOVED_BAND = { low: 0.85, high: 1.15 } as const;

const DAY_MS = 86_400_000;

export type RevisionDirection = "raised" | "cut" | "unchanged";

export type TargetRevision = {
  companyCode: string;
  broker: string;
  from: { price: number; date: string; messageId: number };
  to: { price: number; date: string; messageId: number };
  /** (new ÷ old target − 1) × 100. */
  changePct: number;
  direction: RevisionDirection;
  /** (new ÷ old implied note price − 1) × 100 when it moved more than 15% either way; else null. */
  priceMovedPct: number | null;
};

export type TargetRevisions = {
  /** Every pair that passed the guard, newest new-note first. */
  revisions: TargetRevision[];
  /** Pairs where either note states no move, so the split guard can't run (D7). */
  unchecked: number;
  /** Pairs the split guard threw out (implied-price ratio outside 0.65–1.55, or no implied price). */
  rejected: number;
};

const daysBetween = (older: string, newer: string) =>
  Math.round((Date.parse(`${newer}T00:00:00Z`) - Date.parse(`${older}T00:00:00Z`)) / DAY_MS);

const hasStatedMove = (row: BrokerNoteRow) => row.stated_upside_pct !== null && row.direction !== null;

/** Rounded to 1e-9 so a change of exactly 1% never falls to the wrong side on float noise. */
const fraction = (x: number) => Math.round(x * 1e9) / 1e9;

export function revisionDirection(oldTarget: number, newTarget: number): RevisionDirection {
  const change = fraction(newTarget / oldTarget - 1);
  if (Math.abs(change) < UNCHANGED_BELOW) return "unchanged";
  return change > 0 ? "raised" : "cut";
}

export function targetRevisions(rows: readonly BrokerNoteRow[], now: Date = new Date()): TargetRevisions {
  const byBroker = new Map<string, BrokerNoteRow[]>();
  for (const row of rows) {
    if (row.target_price === null) continue;
    const key = `${row.company_code.trim().toUpperCase()}|${row.broker.trim().toLowerCase()}`;
    const list = byBroker.get(key) ?? [];
    list.push(row);
    byBroker.set(key, list);
  }

  const revisions: TargetRevision[] = [];
  let unchecked = 0;
  let rejected = 0;

  for (const list of byBroker.values()) {
    const sorted = [...list].sort(compareNewest);
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const next = sorted[i];
      if (noteAgeDays(next.report_date, now) > NEW_TARGET_DAYS) break; // newest first: the rest are older
      const prev = sorted[i + 1];
      if (daysBetween(prev.report_date, next.report_date) > PREVIOUS_TARGET_MAX_GAP_DAYS) continue;
      if (!hasStatedMove(next) || !hasStatedMove(prev)) {
        unchecked += 1;
        continue;
      }
      const nextImplied = impliedNotePrice(next);
      const prevImplied = impliedNotePrice(prev);
      if (nextImplied === null || prevImplied === null) {
        rejected += 1;
        continue;
      }
      const priceRatio = fraction(nextImplied / prevImplied);
      if (priceRatio < REVISION_PRICE_BAND.low || priceRatio > REVISION_PRICE_BAND.high) {
        rejected += 1;
        continue;
      }
      const newTarget = next.target_price as number;
      const oldTarget = prev.target_price as number;
      revisions.push({
        companyCode: next.company_code.trim().toUpperCase(),
        broker: next.broker,
        from: { price: oldTarget, date: prev.report_date, messageId: prev.message_id },
        to: { price: newTarget, date: next.report_date, messageId: next.message_id },
        changePct: (newTarget / oldTarget - 1) * 100,
        direction: revisionDirection(oldTarget, newTarget),
        priceMovedPct:
          priceRatio < PRICE_MOVED_BAND.low || priceRatio > PRICE_MOVED_BAND.high ? (priceRatio - 1) * 100 : null,
      });
    }
  }

  revisions.sort(
    (a, b) =>
      (a.to.date === b.to.date ? b.to.messageId - a.to.messageId : a.to.date < b.to.date ? 1 : -1) ||
      a.broker.localeCompare(b.broker),
  );
  return { revisions, unchecked, rejected };
}
