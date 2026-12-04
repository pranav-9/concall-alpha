# Business profile pilots — reviewed and published

Prepared and user-approved on 16 September 2026 for NEULANDLAB and CARTRADE.
These files preserve the exact reviewed draft envelopes (including their original
`review_status`) for audit; both backgrounds were promoted to Supabase that day.
They are not test fixtures or a production data override. The development-only route
`/dev/business-snapshot?company=NEULANDLAB` (or `CARTRADE`) renders them. No loader
or production company route imports them.

Scope: replace/review `about_company` only. Existing revenue breakdown, financial
history, moat and other analysis should not be overwritten with this draft
envelope. `about_sources`, source dates and review status are review metadata,
not new database columns. Preserve them in an audit trail at promotion time.

Both drafts were first written under `/tmp/sandbox_business_profile/`, checked
against `concallyser/schemas/business_profile.schema.json` and the producer's
Pydantic models, then copied here to make the preview durable. Content was read
from issuer source texts and checked against original PDF charts where required.

## Neuland

- Source: Q1 FY27 presentation dated 5 August 2026, and the 5 August call filed
  on 10 August. Citation slide numbers are the printed slide numbers (PDF page
  numbers include a one-page filing cover).
- Timeline: presentation slide 15, visually checked. Unit III acquisition in
  2018 is distinct from its 2021 commercialisation. The new peptide facility's
  2025 groundbreaking does not establish that it has commissioned.
- Customer concentration and mix: slide 9, visually checked. Overall top five
  = 70%, top ten = 77%; CMS top five = 96%. CMS share = 44% in Q1 FY26 and 67%
  in Q1 FY27. Rounded reported shares are not forced to sum to 100%.
- CMS commercial revenue and project count: slide 10. ₹120 crore → ₹418 crore
  is the Q1 year-on-year comparison, not sequential growth. 99 active projects
  includes 19 commercial API/intermediate projects, not 99 approved medicines.
- Footprint: slides 12/17; 256 + 389 + 581 = 1,226 kL. Capacity is not utilisation.
- Geography: 92% exports (slide 13) differs from the end-market basis on slide
  16 (Europe 50%, North America 42%). No implied geographic reconciliation.
- R&D: slide 18, with active US DMFs from slide 13. 406 people is the Q1 FY27
  R&D team, not the earlier 434 figure. DMF filings are not drug approvals.
- Expansion: call p. 7 says commissioning "next month" (September relative to
  the August call); slide 18 describes the future 140,000 sq ft R&D centre.
  The draft does not claim either opening has subsequently occurred.

## CarTrade

- Source: Q1 FY27 presentation dated 29 July 2026; 29 July call filed 5 August
  2026. The cached transcript filename says 1 August, but its actual filing cover
  says 5 August; the draft uses the document's dates.
- Timeline: official website's Key Milestones and Q4 FY24 presentation slide 3,
  visually checked. 2010 is labelled business launch, not legal incorporation.
  The SAMIL stake is described as control, avoiding the presentation's separate
  51% / 55.43% footnote bases. The OLX purchase price is omitted because this
  source set was not used to verify the screenshot's amount.
- 2026 milestones: Q1 presentation slides 10/12 explicitly report the Spinny
  announcement and new-auto AI Assist launch. These do not establish that all
  AI features or buyer monetisation plans are complete.
- Audience / traffic / footprint: slide 5. ~80 million is reported across
  platforms; no cross-brand deduplication is established. The 500+ network
  count has a different named scope from the 550+ abSure/Signature figure on
  slide 10, so those numbers are not combined or treated as a growth series.
- Monetisation: call pp. 5/8. Listing fees are established; transaction/margin
  sharing and the future move of all business buyers to paid products are
  distinguished from revenue already earned. No revenue forecast is inferred.

## Review boundaries

Only the reviewed backgrounds were promoted — NEULANDLAB and CARTRADE in the
first pilot, then AEROFLEX, VINYAS and ASTRAMICRO in the batch below. The
promotion script backed up
the prior rows, guarded against concurrent changes, and verified that existing
financial blocks and generation dates were preserved. No all-company backfill
was performed. These profiles do not revalidate older stored financial tables. The pilot preview therefore shows the background being reviewed without
mixing it with synthetic financials or unreviewed older snapshot blocks.

Promotion: `concallyser/scripts/promote_business_profile.py`; local rollback
backup: `concallyser/data/analysis/business_profile_backups/pilots_20260916.json`.
Sources and review timestamp are recorded in `details.business_profile_review`.

## Review batch — 16 September 2026

`AEROFLEX.json`, `VINYAS.json` and `ASTRAMICRO.json` are source-backed profiles
approved and promoted on 16 September 2026. Preview them with
`?company=AEROFLEX`, `?company=VINYAS` or `?company=ASTRAMICRO` on the local
development route.

- Aeroflex uses its Q1 FY27 presentation and call, plus the FY25 annual report.
  The draft separates the operating 17.5 million-metre hose / 9,000-skid base
  from the planned 20 million-metre / 15,000-skid expansion. Its 58% export
  share and the regional split use different denominators and are labelled.
- Vinyas uses the issuer's milestone page, H1 FY26 presentation and Q2 FY26
  call. Industrial growth is a realised mix change; medical, commercial
  aerospace and global expansion targets remain identified as developing.
- Astra Microwave uses its Q1 FY27 presentation and call. The 30 June order
  book is kept distinct from the larger post-July figure, and the proposed
  demerger is described as in-principle rather than completed.

The three outgoing rows were backed up together before promotion. As with the
first pilot batch, only `about_company`, its existing JSON mirror and the review
audit metadata were updated; financial blocks and generation dates were kept.
Rollback backup: `concallyser/data/analysis/business_profile_backups/batch_20260916_aeroflex_vinyas_astramic.json`.

## R R Kabel — 6 October 2026

Built in the RRKABEL deep-track (Step 6) from the Q2 FY24–Q1 FY27 calls and
decks and the FY24–FY26 annual reports; the FY26 report is cited by its
rrkabel.com URL (it is missing from the spider's annual-report list). Promoted
with `promote_business_profile.py` after the business snapshot re-import, which
restored the review record. Customer concentration is not disclosed, so the
customer fact describes the dealer and retail channel instead.
Rollback backup: `concallyser/data/analysis/section_fix_backups/RRKABEL_2026-10-06/business_profile_backup.json`.

## Greaves Cotton and HEG Advanced Materials — 4 December 2026 (new coverage)

Built in the by-hand onboards (no deep-track) from each company's issuer documents
(concallyser `section_fix_backups/<CODE>_2026-12-04/`); both backgrounds are already
live inside `business_snapshot.about_company`. User-approved 4 December 2026; review
records written by `promote_business_profile.py` (rollback backup:
`concallyser/data/analysis/section_fix_backups/business_profile_promote_2026-12-04_GREAVESCOT_HEGAM.json`).

- **GREAVESCOT** uses the Q4 FY26 – Q2 FY27 calls and decks and the FY25 / FY26 annual
  reports. Consolidated view: engines, gensets and Excel Controlinkage as the core,
  Greaves Electric Mobility (Ampere) as the investee. The French microcar OEM is the largest
  export engine customer, not the largest overall; the "63%" figure on the Q4 FY26 call is
  read two ways there and is not used as a market share. GEML's IPO is described as planned,
  with no date.
- **HEGAM** is on a post-demerger basis: the graphite-electrode business left for the new
  HEG Ltd on 1 September 2026, so the background covers hydro and wind power, REPlus
  (battery packs and storage, 74% owned) and TACC (anode plant under construction). The
  Jan 2026 demerger webinar and the Jul 2026 roadshow deck are labelled as such, not as
  quarterly results documents. Electrode history appears only in the 2026 timeline entry.
