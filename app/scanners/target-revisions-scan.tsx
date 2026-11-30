// Targets raised / cut — each broker's newest target from the last 90 days against
// that same broker's previous target, grouped Raised / Cut / Mixed (D10). Every target
// is a broker's published figure; the pairing, the split check and the 1% rule live in
// lib/broker-notes/revisions.ts.

import Link from "next/link";
import type { ReactNode } from "react";

import { BROKER_NOTES_FOOTER } from "@/app/company/components/broker-notes-section";
import { formatInr, formatNoteDate, formatPct } from "@/lib/broker-notes/normalize";
import type { TargetRevision } from "@/lib/broker-notes/revisions";
import {
  BROKER_SCAN_COPY,
  REVISION_GROUPS,
  type RevisionCompanyRow,
  type RevisionGroupKey,
  type TargetRevisionScan,
} from "@/lib/scanners/broker";
import { cn } from "@/lib/utils";

const GROUP_LABEL: Record<RevisionGroupKey, string> = {
  raised: "Raised",
  cut: "Cut",
  mixed: "Mixed",
};
const GROUP_NOTE: Record<RevisionGroupKey, string> = {
  raised: "at least one raise and no cut · biggest median rise first",
  cut: "at least one cut and no raise · deepest median cut first",
  mixed: "raises and cuts from different brokers · most brokers first",
};
const GROUP_TONE: Record<RevisionGroupKey, string> = {
  raised: "text-[var(--signal)]",
  cut: "text-[var(--alarm)]",
  mixed: "text-[var(--ink)]",
};

const signedPct = (pct: number) => `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${formatPct(Math.abs(pct))}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function TargetRevisionsScanView({
  scan,
  mine,
  filter,
}: {
  scan: TargetRevisionScan;
  /** Scanning the reader's watchlist companies instead of the covered universe. */
  mine: boolean;
  filter: ReactNode;
}) {
  const { groups } = scan;
  return (
    <section aria-labelledby="revisions-heading">
      <h2 id="revisions-heading" className="house-display max-w-3xl text-[22px] leading-[1.12] sm:text-[30px]">
        <span className="text-[var(--signal)]">{scan.listed}</span> {mine ? "of your watchlist companies" : "companies"}{" "}
        saw a broker move its target in the last 90 days: {groups.raised.length} raised,{" "}
        {groups.cut.length} cut, {groups.mixed.length} mixed
      </h2>
      <p className="mt-2.5 max-w-2xl text-[13px] leading-[1.55] text-[var(--ink-soft)] sm:text-[14px]">
        Each broker&rsquo;s newest price target from the last 90 days, set against that same broker&rsquo;s previous
        target when that one is no more than a year older. A move of less than 1% either way counts as unchanged.
        Every target is the broker&rsquo;s own published figure.
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {filter}
        <nav
          aria-label="Jump to group"
          className="house-data flex items-center gap-3 text-[10.5px] uppercase tracking-[0.1em] text-[var(--ink-soft)]"
        >
          {REVISION_GROUPS.map((k) => (
            <a key={k} href={`#revisions-${k}`} className="hover:text-[var(--ink)]">
              {GROUP_LABEL[k]} {groups[k].length}
            </a>
          ))}
        </nav>
      </div>

      {scan.listed === 0 ? (
        <p className="mt-4 text-[13px] text-[var(--ink-soft)]">
          {mine
            ? "No broker moved a target on your watchlist companies in the last 90 days, in the notes we track."
            : "No broker moved a target on a covered company in the last 90 days, in the notes we track."}
        </p>
      ) : (
        REVISION_GROUPS.map((k) =>
          groups[k].length > 0 ? (
            <div key={k} id={`revisions-${k}`} className="mt-7 scroll-mt-28">
              <h3 className="house-data flex flex-wrap items-baseline gap-x-2 text-[11px] uppercase tracking-[0.12em] text-[var(--ink-soft)]">
                <span className={cn("text-[13px] font-semibold", GROUP_TONE[k])}>{GROUP_LABEL[k]}</span>
                {groups[k].length}
                <span className="normal-case tracking-normal">· {GROUP_NOTE[k]}</span>
              </h3>
              <ul className="mt-2.5 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--paper-2)]">
                {groups[k].map((row) => (
                  <li key={row.code} className="border-b border-[var(--rule)] last:border-b-0">
                    <RevisionRowView row={row} group={k} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null,
        )
      )}

      <ul className="house-data mt-4 max-w-2xl space-y-1.5 text-[10.5px] leading-[1.5] text-[var(--ink-soft)]">
        <li>{BROKER_SCAN_COPY.revisionGuard}</li>
        <li>
          &ldquo;Price moved&rdquo; marks a change where the price each note was written at moved more than 15%
          between the two notes, so the new target may partly follow the price.
        </li>
        {scan.unchecked > 0 ? (
          <li>
            {plural(scan.unchecked, "change")} left out: one of the two notes states no upside, so the price check
            can&rsquo;t run.
          </li>
        ) : null}
        {scan.rejected > 0 ? (
          <li>
            {plural(scan.rejected, "change")} left out by the price check (a likely split, bonus or bad value).
          </li>
        ) : null}
        {scan.unchangedOnly > 0 ? (
          <li>
            {plural(scan.unchangedOnly, "company", "companies")} had only changes under 1% &mdash; counted, not
            listed.
          </li>
        ) : null}
        <li>{BROKER_NOTES_FOOTER}</li>
      </ul>
    </section>
  );
}

function RevisionRowView({ row, group }: { row: RevisionCompanyRow; group: RevisionGroupKey }) {
  return (
    <Link
      href={`/company/${encodeURIComponent(row.code)}#broker-notes`}
      prefetch={false}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-5 gap-y-2.5 px-4 py-3.5 transition-colors hover:bg-[var(--paper)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--signal)] sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_6.5rem] sm:px-5 sm:py-4"
    >
      <div className="min-w-0">
        <p className="truncate text-[14.5px] font-semibold leading-tight text-[var(--ink)]">{row.name ?? row.code}</p>
        <p className="house-data mt-1 truncate text-[10px] uppercase tracking-[0.08em] text-[var(--ink-soft)]">
          {row.code}
          {row.sector ? ` · ${row.sector}` : ""}
        </p>
      </div>

      <div className="house-data text-right sm:order-last">
        {row.medianPct != null ? (
          <>
            <p className={cn("text-[18px] leading-none", GROUP_TONE[group])}>{signedPct(row.medianPct)}</p>
            <p className="mt-1 whitespace-nowrap text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-soft)]">
              median {group === "raised" ? "rise" : "cut"}
            </p>
          </>
        ) : (
          <>
            <p className="text-[18px] leading-none text-[var(--ink)]">{row.brokerCount}</p>
            <p className="mt-1 whitespace-nowrap text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-soft)]">
              {row.brokerCount === 1 ? "broker" : "brokers"}
            </p>
          </>
        )}
      </div>

      <ul className="col-span-2 min-w-0 space-y-1 sm:col-span-1">
        {row.revisions.map((r) => (
          <li key={`${r.from.messageId}-${r.to.messageId}`}>
            <PairLine pair={r} />
          </li>
        ))}
      </ul>
    </Link>
  );
}

function PairLine({ pair }: { pair: TargetRevision }) {
  const tone =
    pair.direction === "raised"
      ? "text-[var(--signal)]"
      : pair.direction === "cut"
        ? "text-[var(--alarm)]"
        : "text-[var(--ink-soft)]";
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12.5px] leading-snug">
      <span className="font-medium text-[var(--ink)]">{pair.broker}</span>
      <span className="house-data tabular-nums text-[var(--ink)]">
        {formatInr(pair.from.price)} &rarr; {formatInr(pair.to.price)}
      </span>
      <span className={cn("house-data tabular-nums", tone)}>
        {pair.direction === "unchanged" ? "unchanged" : signedPct(pair.changePct)}
      </span>
      <span className="house-data text-[10.5px] text-[var(--ink-soft)]">
        {formatNoteDate(pair.from.date)} &rarr; {formatNoteDate(pair.to.date)}
      </span>
      {pair.priceMovedPct != null ? (
        <span className="house-data rounded-[3px] border border-[var(--rule)] px-1 py-px text-[9.5px] text-[var(--ink-soft)]">
          price moved {signedPct(pair.priceMovedPct)} between the notes
        </span>
      ) : null}
    </p>
  );
}
