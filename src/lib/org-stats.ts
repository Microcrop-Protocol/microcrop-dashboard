/**
 * Reading `OrganizationStats` honestly.
 *
 * `GET /dashboard/org/overview` and the platform org-metrics endpoint both feed
 * `OrganizationStats`, and the shape is NOT confirmed against a live authenticated call. Two
 * rules follow from that, and they are the partner-side counterpart of the ones
 * `lib/platform-analytics.ts` already enforces for the platform analytics endpoints:
 *
 *   - An ABSENT figure is not zero. `?? 0` turned "the server did not send this" into "this is
 *     zero" on every tile of both pages. A "Payouts 0" tile asserts that nothing was paid out,
 *     which neither page has grounds to say from `undefined`. Absent renders as an em dash. A
 *     REPORTED zero is a fact and still renders as zero.
 *   - A numeric STRING is a number. Prisma Decimal columns arrive as strings over the wire
 *     (`lib/platform-analytics.ts:54`), so rejecting them would hide real money behind a dash —
 *     a different kind of wrong from inventing a zero.
 *
 * `lossRatio` deliberately has no formatter here. It is read as a PERCENT by one caller and as
 * a FRACTION by two others, which multiply by 100 (`FinancialsPage.tsx`,
 * `OrganizationDetailPage.tsx`), so one of the three is wrong by a factor of 100 and nothing in
 * the repo settles which. Confirm the unit against a live call before formatting it anywhere
 * new, and see `lib/platform-analytics.ts` on the separate question of its basis.
 */

/** The em dash every absent figure renders as. */
export const ABSENT = '—';

/**
 * A finite number, or null. Accepts a numeric string (Prisma Decimal). Everything else —
 * undefined, null, '', 'abc', NaN, Infinity — is null, i.e. "not reported".
 */
export function statNumber(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** A count, localised — or the em dash when it was not reported. */
export function statCount(value: number | string | null | undefined): string {
  const n = statNumber(value);
  return n === null ? ABSENT : n.toLocaleString();
}

/**
 * Money, through the caller's own market-aware formatter — or the em dash when it was not
 * reported. The formatter is passed in because each page resolves its own market.
 */
export function statMoney(
  value: number | string | null | undefined,
  format: (value: number) => string,
): string {
  const n = statNumber(value);
  return n === null ? ABSENT : format(n);
}
