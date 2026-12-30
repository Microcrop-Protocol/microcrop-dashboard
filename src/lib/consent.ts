/**
 * Presentation helpers for farmer consent (Kenya Data Protection Act 2019).
 *
 * ############################################################################
 * # NOTHING IN THIS FILE IS CONSENT WORDING, AND NOTHING MAY BECOME IT.      #
 * # The only text a farmer may be shown is `ConsentDocument.body` as the API #
 * # returns it. Every document in the backend registry is a placeholder with #
 * # `body: null`, `approved: false` and an `UNAPPROVED-PLACEHOLDER` version, #
 * # so today there is nothing to show and the UI must say exactly that. The  #
 * # strings below describe the STATE OF THE RECORD and the CAPTURE METHOD —  #
 * # operator-facing labels — never what the farmer is agreeing to.           #
 * ############################################################################
 */
import type { ConsentMethod, ConsentStatus } from '@/types';
import type { StatusBadgeProps } from '@/components/ui/status-badge';

/**
 * Every method the backend `CONSENT_METHODS` / Prisma `ConsentMethod` enum holds, with its
 * operator-facing label. This is the LABEL map, not the picker: a record that already carries a
 * method must render as words whether or not that method can still be chosen, so nothing here
 * is ever removed while the enum holds it.
 */
export const CONSENT_METHOD_LABELS: Record<ConsentMethod, string> = {
  IN_PERSON_VERBAL_ATTESTED: 'In person — verbal, attested by the agent',
  IN_PERSON_SIGNATURE: 'In person — farmer signature',
  SMS_REPLY: 'SMS reply',
  USSD: 'USSD',
  WEB_FORM: 'Web form',
  PAPER_RECORD_IMPORT: 'Paper record import (backfill)',
};

/**
 * Methods a method the backend will NOT see from the interactive consent control, and why.
 *
 * USSD: MicroCrop does not operate a USSD channel. There is no `POST /api/ussd`, no USSD
 * session is ever created, and no farmer has ever enrolled or consented over one. Offering it
 * here asked a field agent to attest that consent was captured through a channel that does not
 * exist, and the resulting record would be indistinguishable from one that was. The enum member
 * and the backend validator are untouched — removing those is a data decision, not a UI one, and
 * bulk import still accepts USSD because there a PARTNER is attesting its OWN historical
 * capture rather than claiming MicroCrop's.
 */
const NOT_OFFERED_INTERACTIVELY: ConsentMethod[] = ['USSD'];

/**
 * How the consent was captured — the options an operator may actually choose. A subset of the
 * backend enum: offering a method the server refuses is a control that 400s in a farmer's face,
 * and offering one MicroCrop cannot perform is worse than that.
 */
export const CONSENT_METHOD_OPTIONS: { value: ConsentMethod; label: string }[] = (
  Object.keys(CONSENT_METHOD_LABELS) as ConsentMethod[]
)
  .filter((value) => !NOT_OFFERED_INTERACTIVELY.includes(value))
  .map((value) => ({ value, label: CONSENT_METHOD_LABELS[value] }));

/** Every enum member, for the places that must still accept what the server accepts. */
export const CONSENT_METHOD_ALL: ConsentMethod[] = Object.keys(CONSENT_METHOD_LABELS) as ConsentMethod[];

/**
 * The consent document ids the backend registry knows (`src/config/consent.js`). Bulk import
 * refuses the whole file on any other id, so the import preparer checks rows against this list.
 */
export const CONSENT_DOCUMENT_IDS = ['FARMER_DATA_PROCESSING', 'FARMER_POLICY_TERMS'] as const;

export function consentMethodLabel(method: ConsentMethod | string): string {
  // Reads the LABEL map, not the picker — a stored or imported USSD record still renders as
  // words even though USSD can no longer be chosen.
  return CONSENT_METHOD_LABELS[method as ConsentMethod] ?? String(method);
}

/**
 * The four derived states, each with its own badge treatment and its own plain
 * explanation of what actually happened.
 *
 * REVOKED MUST NEVER READ AS NOT_GIVEN. "Never asked" and "asked, agreed, then
 * exercised the right to withdraw" are different facts about a person, and an
 * operator who mistakes the second for the first will re-ask a farmer who already
 * said no. They therefore get different colours, different labels and different
 * explanatory text — no shared "no consent" bucket anywhere in the UI.
 */
export const CONSENT_STATUS_PRESENTATION: Record<
  ConsentStatus,
  { label: string; variant: StatusBadgeProps['variant']; explanation: string }
> = {
  GRANTED: {
    label: 'GRANTED',
    variant: 'success',
    explanation: 'Consent is on record against the document version currently in force.',
  },
  NOT_GIVEN: {
    label: 'NOT GIVEN',
    variant: 'default',
    explanation: 'This farmer has never been asked for this consent. Nothing is on record.',
  },
  REVOKED: {
    label: 'REVOKED',
    variant: 'error',
    explanation:
      'The farmer gave this consent and then withdrew it. This is not the same as never ' +
      'having been asked — the withdrawal is part of the record and stands until the ' +
      'farmer consents again.',
  },
  SUPERSEDED: {
    label: 'SUPERSEDED',
    variant: 'warning',
    explanation:
      'Consent was given against an older version of this document. The version now in ' +
      'force has not been consented to, so a fresh capture is needed.',
  },
};

export function consentStatusPresentation(status: ConsentStatus | string) {
  return (
    CONSENT_STATUS_PRESENTATION[status as ConsentStatus] ?? {
      label: String(status),
      variant: 'default' as StatusBadgeProps['variant'],
      explanation: 'Unrecognised consent state returned by the API.',
    }
  );
}

/**
 * Whether there is a standing grant that could be withdrawn. The backend 404s a
 * withdrawal with no grant behind it (it refuses to fabricate a revocation), so the
 * control is only offered where it would succeed.
 */
export function canWithdraw(status: ConsentStatus | string): boolean {
  return status === 'GRANTED' || status === 'SUPERSEDED';
}

/** Format an ISO timestamp for display; returns null rather than "Invalid Date". */
export function formatConsentTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
}
