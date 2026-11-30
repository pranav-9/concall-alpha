// Street vs price — the growth today's price assumes (our reverse DCF) against the
// brokers' growth forecasts on the same metric, kept only when a broker's window starts
// at the last completed fiscal year (D15). The gap is measured to the edge of the
// brokers' range (D12). Figures come off the Broker Notes tab's GrowthBlock.

import Link from "next/link";
import type { ReactNode } from "react";

import { BROKER_NOTES_FOOTER } from "@/app/company/components/broker-notes-section";
import { formatNoteDate, formatPct } from "@/lib/broker-notes/normalize";
import {
  streetGroupsInOrder,
  type StreetGroupKey,
  type StreetRow,
  type StreetSort,
  type StreetVsPriceScan,
} from "@/lib/scanners/broker";
import { VALUATION_STALE_AFTER_DAYS } from "@/lib/valuation-check/normalize";
import { cn } from "@/lib/utils";

const GROUP_LABEL: Record<StreetGroupKey, string> = {
  ahead: "Price ahead of every broker",
  behind: "Price behind every broker",
  inside: "Inside the brokers' range",
};
// Neutral on purpose: ahead or behind the brokers is a description, not a verdict.
const GROUP_TONE: Record<StreetGroupKey, string> = {
  ahead: "text-[var(--ink)]",
  behind: "text-[var(--ink)]",
  inside: "text-[var(--ink-soft)]",
};
const SORT_LABEL: Record<StreetSort, string> = { ahead: "price ahead", behind: "price behind" };

const GRID =
  "grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-[minmax(0,1fr)_7rem_10rem_6rem] sm:items-center sm:gap-y-0";

const pts = (x: number) => `${(Math.round(x * 10) / 10).toFixed(1)} pts`;
const range = (row: StreetRow) =>
  row.lowPct === row.highPct ? formatPct(row.lowPct) : `${formatPct(row.lowPct)}–${formatPct(row.highPct)}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function StreetVsPriceScanView({
  scan,
  sort,
  mine,
  filter,
  sortHref,
}: {
  scan: StreetVsPriceScan;
  sort: StreetSort;
  /** Scanning the reader's watchlist companies instead of the covered universe. */
  mine: boolean;
  filter: ReactNode;
  sortHref: (sort: StreetSort) => string;
}) {
  const { groups } = scan;
  const order = streetGroupsInOrder(sort);
  return (
    <section aria-labelledby="street-heading">
      <h2 id="street-heading" className="house-display max-w-3xl text-[22px] leading-[1.12] sm:text-[30px]">
        Of {mine ? "your " : ""}
        {scan.comparable} {mine ? "watchlist companies" : "companies"} we can compare, today&rsquo;s price assumes
        more growth than every broker for <span className="text-[var(--signal)]">{groups.ahead.length}</span> and less
        than every broker for <span className="text-[var(--signal)]">{groups.behind.length}</span>
      </h2>
      <p className="mt-2.5 max-w-2xl text-[13px] leading-[1.55] text-[var(--ink-soft)] sm:text-[14px]">
        Price assumes: the growth a year over the next two years that today&rsquo;s price implies, from our reverse
        DCF. Brokers: each broker&rsquo;s latest read forecast on the same measure (revenue, EBITDA or profit), used
        only when its window starts at {scan.baseYear}, the last completed fiscal year, as ours does. The gap is to
        the edge of the brokers&rsquo; range, so &ldquo;ahead&rdquo; means beyond even the most optimistic broker.
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {filter}
        <p className="house-data flex items-center gap-2 text-[10.5px] uppercase tracking-[0.1em] text-[var(--ink-soft)]">
          Sort
          {(["ahead", "behind"] as const).map((s) => (
            <Link
              key={s}
              href={sortHref(s)}
              scroll={false}
              aria-current={sort === s ? "true" : undefined}
              className={cn(
                "rounded px-1 py-0.5 transition-colors",
                sort === s
                  ? "text-[var(--ink)] underline decoration-[var(--mark)] decoration-2 underline-offset-4"
                  : "hover:text-[var(--ink)]",
              )}
            >
              {SORT_LABEL[s]}
            </Link>
          ))}
        </p>
      </div>

      {scan.comparable === 0 ? (
        <p className="mt-4 text-[13px] text-[var(--ink-soft)]">
          {mine
            ? "None of your watchlist companies has a fresh price-implied growth and a broker forecast on the same footing right now."
            : "No covered company has a fresh price-implied growth and a broker forecast on the same footing right now."}
        </p>
      ) : (
        order.map((k) =>
          groups[k].length > 0 ? (
            <div key={k} id={`street-${k}`} className="mt-7 scroll-mt-28">
              <h3 className="house-data flex items-baseline gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--ink-soft)]">
                <span className={cn("text-[13px] font-semibold normal-case tracking-normal", GROUP_TONE[k])}>
                  {GROUP_LABEL[k]}
                </span>
                {groups[k].length}
              </h3>
              <div className="mt-2.5 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--paper-2)]">
                <div
                  aria-hidden
                  className={cn(
                    GRID,
                    "house-data hidden border-b border-[var(--rule)] px-5 py-2.5 text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-soft)] sm:grid",
                  )}
                >
                  <span>Company</span>
                  <span className="text-right">Price assumes</span>
                  <span className="text-right">Brokers</span>
                  <span className="text-right">Gap</span>
                </div>
                <ul>
                  {groups[k].map((row) => (
                    <li key={row.code} className="border-b border-[var(--rule)] last:border-b-0">
                      <StreetRowView row={row} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null,
        )
      )}

      <ul className="house-data mt-4 max-w-2xl space-y-1.5 text-[10.5px] leading-[1.5] text-[var(--ink-soft)]">
        <li>
          Broker windows differ in length (often three or four years) against our next two years; each row lists the
          windows used.
        </li>
        {scan.excludedFigures > 0 ? (
          <li>
            {plural(scan.excludedFigures, "broker figure")} left out: the window starts in another year than{" "}
            {scan.baseYear}, or couldn&rsquo;t be read
            {scan.droppedCompanies > 0
              ? `, leaving ${plural(scan.droppedCompanies, "company", "companies")} with no figure to compare`
              : ""}
            .
          </li>
        ) : null}
        <li>
          Not compared, as on the Broker Notes tab: companies whose cases are restated from the trailing twelve months,
          and lenders priced on returns rather than growth.
        </li>
        {scan.staleCount > 0 ? (
          <li>
            {plural(scan.staleCount, "company is", "companies are")} held back: priced more than{" "}
            {VALUATION_STALE_AFTER_DAYS} days ago, so what the price assumes is out of date.
          </li>
        ) : null}
        <li>{BROKER_NOTES_FOOTER}</li>
      </ul>
    </section>
  );
}

function StreetRowView({ row }: { row: StreetRow }) {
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
          {row.sector ? ` · ${row.sector}` : ""} · {row.metricLabel} growth
        </p>
      </div>
      <Cell
        label="Price assumes"
        value={formatPct(row.priceAssumesPct)}
        note={row.pricedAsOf ? `priced ${formatNoteDate(row.pricedAsOf)}` : null}
        tone="text-[var(--ink)]"
      />
      <Cell
        label="Brokers"
        value={range(row)}
        note={[plural(row.brokerCount, "broker"), row.windows.join(", ")].filter(Boolean).join(" · ")}
        tone="text-[var(--ink)]"
      />
      <Cell
        label="Gap"
        value={row.gapPts == null ? "inside" : pts(row.gapPts)}
        note={row.group === "ahead" ? "above the highest" : row.group === "behind" ? "below the lowest" : null}
        tone={GROUP_TONE[row.group]}
        className="col-span-2 sm:col-span-1"
      />
    </Link>
  );
}

function Cell({
  label,
  value,
  note,
  tone,
  className,
}: {
  label: string;
  value: string;
  note: string | null;
  tone: string;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 sm:text-right", className)}>
      <p className="house-data text-[9px] uppercase tracking-[0.12em] text-[var(--ink-soft)] sm:hidden">{label}</p>
      <p className={cn("house-data text-[15px] leading-none", tone)}>{value}</p>
      {note ? <p className="house-data mt-1 truncate text-[10px] text-[var(--ink-soft)]">{note}</p> : null}
    </div>
  );
}
