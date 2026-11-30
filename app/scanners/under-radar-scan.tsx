// Under the radar — companies with notes from at most one broker in the last 180 days
// in the research archive we track (one channel), best live Read first. The broker
// count is the Broker Notes tab's own header count; the Read is the Overall board's.
// The archive is not analyst coverage, and the copy never says it is (D14).

import Link from "next/link";
import type { ReactNode } from "react";

import { BROKER_NOTES_FOOTER } from "@/app/company/components/broker-notes-section";
import { BOARD_READS } from "@/lib/board-read";
import { formatNoteDate } from "@/lib/broker-notes/normalize";
import { BROKER_SCAN_COPY, type UnderRadarRow, type UnderRadarScan } from "@/lib/scanners/broker";
import { cn } from "@/lib/utils";

const GRID =
  "grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-[minmax(0,1fr)_11rem_7.5rem_7.5rem] sm:items-center sm:gap-y-0";

export function UnderRadarScanView({
  scan,
  mine,
  filter,
}: {
  scan: UnderRadarScan;
  /** Scanning the reader's watchlist companies instead of the covered universe. */
  mine: boolean;
  filter: ReactNode;
}) {
  const n = scan.rows.length;
  return (
    <section aria-labelledby="under-radar-heading">
      <h2 id="under-radar-heading" className="house-display max-w-3xl text-[22px] leading-[1.12] sm:text-[30px]">
        <span className="text-[var(--signal)]">{n}</span> of {mine ? "your " : ""}
        {scan.scanned} {mine ? "watchlist companies" : "companies"} {n === 1 ? "has" : "have"} notes from at most one
        broker in the archive we track
      </h2>
      <p className="mt-2.5 max-w-2xl text-[13px] leading-[1.55] text-[var(--ink-soft)] sm:text-[14px]">
        {BROKER_SCAN_COPY.underRadarIntro} Ordered by the live Read &mdash; the Overall board&rsquo;s own number from
        the quarter, the growth outlook and the valuation &mdash; best first.
      </p>

      <div className="mt-5">{filter}</div>

      {n > 0 ? (
        <div className="mt-4 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--paper-2)]">
          <div
            aria-hidden
            className={cn(
              GRID,
              "house-data hidden border-b border-[var(--rule)] px-5 py-2.5 text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-soft)] sm:grid",
            )}
          >
            <span>Company</span>
            <span className="text-right">Read</span>
            <span className="text-right">Brokers, 180 days</span>
            <span className="text-right">Latest note</span>
          </div>
          <ul>
            {scan.rows.map((row) => (
              <li key={row.code} className="border-b border-[var(--rule)] last:border-b-0">
                <UnderRadarRowView row={row} />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-4 text-[13px] text-[var(--ink-soft)]">{BROKER_SCAN_COPY.underRadarEmpty(mine)}</p>
      )}

      <ul className="house-data mt-4 max-w-2xl space-y-1.5 text-[10.5px] leading-[1.5] text-[var(--ink-soft)]">
        <li>
          Brokers: distinct firms with a note of any kind in the last 180 days, the Broker Notes tab&rsquo;s own
          count.{scan.noNotes > 0 ? ` ${scan.noNotes} of these have no note at all in that window.` : ""}
        </li>
        <li>Read: the live Read on the Overall board. A company with no Read sorts last.</li>
        <li>{BROKER_NOTES_FOOTER}</li>
      </ul>
    </section>
  );
}

function UnderRadarRowView({ row }: { row: UnderRadarRow }) {
  const tone = BOARD_READS[row.readKey].textClass;
  return (
    <Link
      href={`/company/${encodeURIComponent(row.code)}#broker-notes`}
      prefetch={false}
      className={cn(
        GRID,
        "px-4 py-3.5 transition-colors hover:bg-[var(--paper)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--signal)] sm:px-5 sm:py-3",
      )}
    >
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <p className="truncate text-[14.5px] font-semibold leading-tight text-[var(--ink)]">{row.name ?? row.code}</p>
        <p className="house-data mt-1 truncate text-[10px] uppercase tracking-[0.08em] text-[var(--ink-soft)]">
          {row.code}
          {row.sector ? ` · ${row.sector}` : ""}
        </p>
      </div>
      <div className="min-w-0 sm:text-right">
        <p className="house-data text-[9px] uppercase tracking-[0.12em] text-[var(--ink-soft)] sm:hidden">Read</p>
        <p className="house-data flex items-baseline gap-1.5 sm:justify-end">
          <span className="text-[16px] leading-none text-[var(--ink)]">
            {row.readScore != null ? row.readScore.toFixed(1) : "—"}
          </span>
          <span className={cn("truncate text-[10.5px]", tone)}>{row.readLabel}</span>
        </p>
      </div>
      <div className="min-w-0 sm:text-right">
        <p className="house-data text-[9px] uppercase tracking-[0.12em] text-[var(--ink-soft)] sm:hidden">
          Brokers, 180 days
        </p>
        <p className="house-data text-[13px] text-[var(--ink)]">
          {row.brokerCount === 0 ? "None" : "1 broker"}
          <span className="text-[var(--ink-soft)] sm:hidden">
            {row.latestNoteDate ? ` · latest ${formatNoteDate(row.latestNoteDate)}` : " · no notes on record"}
          </span>
        </p>
      </div>
      <p className="house-data hidden text-right text-[11px] text-[var(--ink-soft)] sm:block">
        {row.latestNoteDate ? formatNoteDate(row.latestNoteDate) : "None on record"}
      </p>
    </Link>
  );
}
