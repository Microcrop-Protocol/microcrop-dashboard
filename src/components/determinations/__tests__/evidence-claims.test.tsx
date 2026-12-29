/**
 * The signature block must not overclaim.
 *
 * It was headed "Proof" under a green `ShieldCheck`, and it rendered a `BadgeCheck` on BOTH
 * branches of the verifiability sentence — including the branch that says the package
 * "cannot be independently re-verified from its contents alone". A check mark on "cannot
 * verify" is the collapsed-signal failure `FactBadges.tsx` exists to prevent, and it was
 * collapsing checks this page does not even report: methodology approval and input provenance.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DeterminedFactCard } from '../DeterminedFactCard';
import type { DeterminedFact } from '@/types';
import { DeterminationStatusBadge } from '../../payouts/DeterminationStatusBadge';
import { SettlementBreakdownCard } from '../../payouts/SettlementBreakdownCard';
import { SETTLEMENT_STATUS_META } from '@/lib/determinations';

vi.mock('@/lib/api', () => ({ api: { getDeterminationEvidence: vi.fn() } }));

const fact = (verifiable: boolean): DeterminedFact => ({
  kind: 'CROP_DAMAGE',
  schemaVersion: '1',
  methodologyVersion: 'm1',
  unitCode: null,
  triggered: true,
  thresholdBp: 3000,
  damagePercentBp: 4000,
  assessedAt: null,
  determinedAt: null,
  canonicalHash: '0xhash',
  signerAddress: '0xsigner',
  notary: null,
  evidence: { available: false, href: '/x', verifiable },
});

describe('the signature block', () => {
  it('is not headed "Proof"', () => {
    // "Proof" of what? The block holds origin and integrity, not correctness.
    render(<DeterminedFactCard determinationId="d1" determined={fact(true)} />);
    expect(screen.queryByText(/^proof$/i)).not.toBeInTheDocument();
  });

  it('does not describe the result as independently verifiable regardless of branch', () => {
    // The card description rendered on BOTH branches, including the one that says the package
    // cannot be independently re-verified.
    render(<DeterminedFactCard determinationId="d1" determined={fact(false)} />);
    expect(screen.queryByText(/independently verifiable/i)).not.toBeInTheDocument();
  });

  it('denies each thing a signature does not establish, separately', () => {
    render(<DeterminedFactCard determinationId="d1" determined={fact(true)} />);
    const copy = document.body.textContent ?? '';
    expect(copy).toMatch(/methodology was approved/i);
    expect(copy).toMatch(/input data is complete/i);
    expect(copy).toMatch(/matches the loss on the ground/i);
    expect(copy).toMatch(/payment was made to the farmer/i);
  });

  it('carries no check mark on a determination that cannot be re-verified', () => {
    // Asserted on an explicit data-state, not on lucide's class names: those are renamed and
    // aliased across versions, and a rename would make the "no check mark" assertion pass
    // vacuously — the exact failure mode this test exists to catch.
    render(<DeterminedFactCard determinationId="d1" determined={fact(false)} />);
    expect(screen.getByText(/cannot be independently re-verified/i)).toBeInTheDocument();
    expect(screen.getByTestId('verifiability-icon')).toHaveAttribute(
      'data-state',
      'not-verifiable',
    );
  });

  it('still carries a check mark when the package genuinely is re-verifiable', () => {
    render(<DeterminedFactCard determinationId="d1" determined={fact(true)} />);
    expect(screen.getByText(/anyone can re-derive the hash/i)).toBeInTheDocument();
    expect(screen.getByTestId('verifiability-icon')).toHaveAttribute('data-state', 'verifiable');
  });
});

describe('legacy settlement status copy', () => {
  // The same false promise shipped from THREE places: this badge, the settlement breakdown
  // card, and the settlement status map in lib/determinations. There is no reserve to top up
  // (ReservePage: depositing into a platform-held wallet was removed) and MicroCrop no longer
  // settles, so no surface may say either. Asserted on rendered output, per surface.

  it('the UNDERFUNDED badge promises no top-up and assigns no liability', () => {
    render(<DeterminationStatusBadge status="UNDERFUNDED" />);
    const copy = document.body.textContent + (document.body.innerHTML ?? '');
    expect(copy).not.toMatch(/topped up/i);
    expect(copy).not.toMatch(/settles automatically/i);
    // UNDERFUNDED rows are legacy Tier 2 cover MicroCrop sold as settle-on-its-behalf, so the
    // dashboard must not say the partner owes the farmer. That is DETERMINATION_ONLY's copy.
    expect(copy).not.toMatch(/your organization's obligation/i);
  });

  it('the settlement breakdown card promises no top-up', () => {
    render(<SettlementBreakdownCard breakdown={{ UNDERFUNDED: 2 }} />);
    const copy = document.body.textContent ?? '';
    expect(copy).toMatch(/2 payouts underfunded/i);
    expect(copy).not.toMatch(/topped up/i);
    expect(copy).not.toMatch(/settles automatically/i);
  });

  it('the settlement status map promises no top-up', () => {
    expect(JSON.stringify(SETTLEMENT_STATUS_META)).not.toMatch(/topped up/i);
    expect(JSON.stringify(SETTLEMENT_STATUS_META)).not.toMatch(/settles automatically/i);
  });
});
