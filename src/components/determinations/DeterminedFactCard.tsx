/**
 * FACT 1 — WHAT MICROCROP DETERMINED.
 *
 * This is the artifact a Determination-tier partner actually bought, so it is the first card on
 * the page and it is identical in both tiers. It states the measured loss, the methodology it
 * was measured under, the canonical hash, the signer and the notary anchor — the things a third
 * party needs to re-derive the result without asking MicroCrop for anything.
 *
 * `verifiable: false` is surfaced rather than hidden: a legacy EVM-only record still exports,
 * but cannot be independently re-verified, and a partner relying on the package for an audit
 * has to know which kind it is holding.
 */
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TriggeredBadge } from './FactBadges';
import { EvidencePackageActions } from './EvidencePackageActions';
import { determinationKindLabel } from '@/lib/determinations';
import { formatBasisPoints } from '@/lib/money-minor';
import { formatDate } from '@/lib/utils';
import { BadgeCheck, ExternalLink, FileWarning, ScrollText } from 'lucide-react';
import { stellarNetworkLabel, stellarTxUrl } from '@/lib/explorer';
import type { DeterminationNotary, DeterminedFact } from '@/types';

/** A `dt`/`dd` pair. Long hashes wrap and break rather than forcing the page to scroll. */
function Field({
  label,
  children,
  mono,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="space-y-1">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={mono ? 'break-all font-mono text-xs' : 'text-sm'}>{children ?? '—'}</dd>
    </div>
  );
}

/** Stellar anchors name their chain and network; any other provider keeps its own name. */
function isStellarNotary(notary: DeterminationNotary): boolean {
  return notary.provider?.toLowerCase() === 'stellar';
}

function notaryLabel(notary: DeterminationNotary): string {
  if (isStellarNotary(notary)) return `Notary (${stellarNetworkLabel(notary.network)})`;
  return `Notary${notary.provider ? ` (${notary.provider})` : ''}`;
}

/**
 * The anchor reference. A Stellar anchor links to its transaction on stellar.expert, on the
 * network the RECEIPT names (a testnet anchor looked up on mainnet is a 404 that reads as "not
 * anchored"). Anything else — the private-log provider, a receipt with no tx hash — is text.
 */
function NotaryAnchor({ notary }: { notary: DeterminationNotary }) {
  const text = notary.reference ?? notary.txHash ?? '—';
  const href = isStellarNotary(notary) ? stellarTxUrl(notary.txHash, notary.network) : null;
  if (!href) return <>{text}</>;
  return (
    <a
      className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
      href={href}
      target="_blank"
      rel="noreferrer"
      title={`View the anchoring transaction on ${stellarNetworkLabel(notary.network)} (stellar.expert)`}
    >
      {text}
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
    </a>
  );
}

export function DeterminedFactCard({
  determinationId,
  determined,
}: {
  determinationId: string;
  determined: DeterminedFact;
}) {
  const notary = determined.notary;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ScrollText className="h-4 w-4" aria-hidden="true" />
              What MicroCrop determined
            </CardTitle>
            {/* NOT "independently verifiable": this description renders on both branches,
                including the one below that says the package cannot be independently
                re-verified from its contents alone. */}
            <CardDescription>
              The signed result MicroCrop determined. This is what MicroCrop asserts, and it is
              the same under either service plan.
            </CardDescription>
          </div>
          <TriggeredBadge triggered={determined.triggered} />
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Kind">{determinationKindLabel(determined.kind)}</Field>
          <Field label="Measured loss">{formatBasisPoints(determined.damagePercentBp)}</Field>
          <Field label="Policy trigger">
            {determined.thresholdBp === null
              ? '—'
              : formatBasisPoints(determined.thresholdBp)}
          </Field>
          <Field label="Methodology">{determined.methodologyVersion}</Field>
          <Field label="Assessed">{formatDate(determined.assessedAt, 'MMM d, yyyy')}</Field>
          <Field label="Determined">
            {formatDate(determined.determinedAt, 'MMM d, yyyy HH:mm')}
          </Field>
          {determined.unitCode && <Field label="Insurance unit">{determined.unitCode}</Field>}
        </dl>

        {/*
          * NOT headed "Proof", and no reassuring icon on the heading. This block holds the
          * signature, the canonical hash and the chain anchor — origin and integrity. It does
          * NOT establish that the methodology was approved, that the input provenance is
          * complete, or that the index is a good proxy for the farmer's actual loss. A single
          * green shield over all of that is the collapse `FactBadges.tsx` exists to prevent,
          * and it was collapsing checks that are not even reported on this page.
          */}
        <div className="space-y-4 rounded-lg border p-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <ScrollText className="h-4 w-4" aria-hidden="true" />
            Signature and notary record
          </p>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Canonical hash" mono>
              {determined.canonicalHash ?? '—'}
            </Field>
            <Field label="Signer" mono>
              {determined.signerAddress ?? '—'}
            </Field>
            {notary && (
              <>
                <Field label={notaryLabel(notary)} mono>
                  <NotaryAnchor notary={notary} />
                </Field>
                <Field label="Anchored">
                  {notary.anchoredAt ? formatDate(notary.anchoredAt, 'MMM d, yyyy HH:mm') : '—'}
                </Field>
              </>
            )}
          </dl>

          {/* Stated in both directions, with an icon that matches the branch. This previously
              rendered a check badge on BOTH, including the one saying the package cannot be
              re-verified — a check mark on "cannot verify". A partner presenting this to a
              regulator has to know which kind it is holding. */}
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            {determined.evidence.verifiable ? (
              <BadgeCheck
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
                data-testid="verifiability-icon"
                data-state="verifiable"
              />
            ) : (
              <FileWarning
                className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                aria-hidden="true"
                data-testid="verifiability-icon"
                data-state="not-verifiable"
              />
            )}
            {determined.evidence.verifiable
              ? 'The evidence package carries the canonical signed determination: anyone can ' +
                're-derive the hash and recover the signer without MicroCrop.'
              : 'This determination predates the chain-neutral canonical format. The evidence ' +
                'package still downloads, but it cannot be independently re-verified from its ' +
                'contents alone.'}
          </p>

          {/* What a valid signature does and does not establish. Without this, "signature
              verified" reads as "the number is right". */}
          {/* A signature identifies a KEY, not a legal person, and the notary records that a
              hash existed at a time — neither says the result is right or that anyone was
              paid. Spelled out because "signature verified" otherwise reads as "the number is
              correct". */}
          <p className="text-xs text-muted-foreground">
            A valid signature shows which key signed this determination and that its contents
            have not changed since. A notary record shows that this hash existed at a point in
            time. Neither establishes that the methodology was approved, that the input data is
            complete, that the measured index matches the loss on the ground, or that any
            payment was made to the farmer.
          </p>

          <EvidencePackageActions
            determinationId={determinationId}
            available={determined.evidence.available}
          />
        </div>
      </CardContent>
    </Card>
  );
}
