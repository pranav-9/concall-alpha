// Upside to target — the Broker Notes tab's target figure (one broker's target, or the
// median of the counted targets) against our latest valuation price, shown only when
// that price is fresh. Ranked only where two or more counted targets were set in the
// last 90 days (D18); every other company sits in the "Fewer recent targets" fold,
// marked why. Each row prints when its targets were set (D17). The brokers' figures,
// credited to them — not ours, and not advice.

import Link from "next/link";
import type { ReactNode } from "react";

import { BROKER_NOTES_FOOTER } from "@/app/company/components/broker-notes-section";
import { formatInr, formatNoteDate, formatPct } from "@/lib/broker-notes/normalize";
import {
  BROKER_SCAN_COPY,
  targetDateRangeLabel,
  type BrokerUpsideScan,
  type UpsideRow,
} from "@/lib/scanners/broker";
import { VALUATION_STALE_AFTER_DAYS } from "@/lib/valuation-check/normalize";
import { cn } from "@/lib/utils";

const GRID =
  "grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-[minmax(0,1fr)_10rem_6.5rem_7rem] sm:items-center sm:gap-y-0";

const signedPct = (pct: number) => `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${formatPct(Math.abs(pct))}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function BrokerUpsideScanView({
  scan,
  mine,
  filter,
}: {
  scan: BrokerUpsideScan;
  /** Scanning the reader's watchlist companies instead of the covered universe. */
  mine: boolean;
  filter: ReactNode;
}) {
  const n = scan.main.length;
  const latest = scan.latestPricedAsOf ? formatNoteDate(scan.latestPricedAsOf) : null;
  return (
    <section aria-labelledby="upside-heading">
      <h2 id="upside-heading" className="house-display max-w-3xl text-[22px] leading-[1.12] sm:text-[30px]">
        <span className="text-[var(--signal)]">{n}</span> {mine ? "of your watchlist companies" : "companies"} with
        two or more broker targets from the last 90 days, ranked by the brokers&rsquo; median target against
        today&rsquo;s price
      </h2>
      <p className="mt-2.5 max-w-2xl text-[13px] leading-[1.55] text-[var(--ink-soft)] sm:text-[14px]">
        The Broker Notes tab&rsquo;s own figure: the median of each broker&rsquo;s latest counted target from the
        last 180 days, against our latest valuation price. Ranked only where at least two of those targets were set
        in the last 90 days, so an old target after a price fall can&rsquo;t lead the list; the rest sit in the fold
        below. These are the brokers&rsquo; published views, credited to them.
      </p>

      <div className="mt-5">{filter}</div>

      {n > 0 ? (
        <UpsideTable rows={scan.main} />
      ) : (
        <p className="mt-4 text-[13px] text-[var(--ink-soft)]">
          {mine
            ? "None of your watchlist companies has two or more recent broker targets against a fresh price right now."
            : "No covered company has two or more recent broker targets against a fresh price right now."}
        </p>
      )}

      {scan.fold.length > 0 ? (
        <details className="group mt-6">
          <summary className="house-data inline-flex cursor-pointer list-none items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--ink-soft)] hover:text-[var(--ink)] [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="inline-block transition-transform group-open:rotate-90">
              ›
            </span>
            Fewer recent targets &middot; {scan.fold.length}
          </summary>
          <p className="mt-2 max-w-2xl text-[12px] leading-[1.5] text-[var(--ink-soft)]">
            Companies whose figure rests on one broker&rsquo;s target, or on fewer than two targets from the last 90
            days. Same order, same figures as above.
          </p>
          <UpsideTable rows={scan.fold} />
        </details>
      ) : null}

      <ul className="house-data mt-4 max-w-2xl space-y-1.5 text-[10.5px] leading-[1.5] text-[var(--ink-soft)]">
        <li>{BROKER_SCAN_COPY.priceFitRule} A target that fails is left out of the median and counted on the row.</li>
        {scan.staleCount > 0 ? (
          <li>
            {plural(scan.staleCount, "company is", "companies are")} held back: priced more than{" "}
            {VALUATION_STALE_AFTER_DAYS} days ago, so today&rsquo;s price is out of date.
          </li>
        ) : null}
        {scan.noPriceCount > 0 ? (
          <li>{plural(scan.noPriceCount, "company has", "companies have")} a broker target but no published price to measure from.</li>
        ) : null}
        {latest ? <li>Latest pricing {latest}.</li> : null}
        <li>{BROKER_NOTES_FOOTER}</li>
      </ul>
    </section>
  );
}

function UpsideTable({ rows }: { rows: UpsideRow[] }) {
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--paper-2)]">
      <div
        aria-hidden
        className={cn(
          GRID,
          "house-data hidden border-b border-[var(--rule)] px-5 py-2.5 text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-soft)] sm:grid",
        )}
      >
        <span>Company</span>
        <span className="text-right">Brokers&rsquo; target</span>
        <span className="text-right">To target</span>
        <span className="text-right">Our price</span>
      </div>
      <ul>
        {rows.map((row) => (
          <li key={row.code} className="border-b border-[var(--rule)] last:border-b-0">
            <UpsideRowView row={row} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function UpsideRowView({ row }: { row: UpsideRow }) {
  const targetNote =
    row.kind === "median"
      ? `${formatInr(row.low)}–${formatInr(row.high)} · ${plural(row.brokerCount, "broker")}`
      : "1 broker";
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
        <p className="house-data mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] uppercase tracking-[0.08em] text-[var(--ink-soft)]">
          <span className="truncate">
            {row.code}
            {row.sector ? ` · ${row.sector}` : ""}
          </span>
          <span className="normal-case tracking-normal">· {targetDateRangeLabel(row.asOfFrom, row.asOfTo)}</span>
          {row.foldReason ? (
            <span className="rounded-[3px] border border-[var(--rule)] px-1 py-px text-[8.5px] leading-tight">
              {row.foldReason}
            </span>
          ) : null}
        </p>
      </div>
      <Cell
        label="Brokers' target"
        value={`${row.kind === "median" ? "Median " : ""}${formatInr(row.target)}`}
        note={
          row.excludedCount > 0
            ? `${targetNote} · ${row.excludedCount} left out`
            : targetNote
        }
      />
      <Cell
        label="To target"
        value={signedPct(row.upsidePct)}
        note={row.upsidePct >= 0 ? "above our price" : "below our price"}
      />
      <Cell
        label="Our price"
        value={formatInr(row.price)}
        note={formatNoteDate(row.pricedAsOf)}
        className="col-span-2 sm:col-span-1"
      />
    </Link>
  );
}

function Cell({
  label,
  value,
  note,
  className,
}: {
  label: string;
  value: string;
  note: string | null;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 sm:text-right", className)}>
      <p className="house-data text-[9px] uppercase tracking-[0.12em] text-[var(--ink-soft)] sm:hidden">{label}</p>
      <p className="house-data text-[15px] leading-none text-[var(--ink)]">{value}</p>
      {note ? <p className="house-data mt-1 truncate text-[10px] text-[var(--ink-soft)]">{note}</p> : null}
    </div>
  );
}
