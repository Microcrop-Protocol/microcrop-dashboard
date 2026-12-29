/**
 * BASE RETIRED: Determination & Settlement was a Base plan and the backend now refuses Tier 2
 * upgrades, quotes and sales with 409 BASE_RETIRED. With the switch off the dashboard must not
 * sell it (no upsell on Tier 1) nor tell a legacy Tier 2 org MicroCrop settles for it. The
 * switch set to "true" restores the original copy.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  TIER1_NO_SETTLEMENT_BODY,
  TIER1_UPGRADE_BODY,
  TIER2_RETIRED_NOTE,
  tier1UpgradeBody,
} from '@/lib/tier';

const tierState = vi.hoisted(() => ({ current: { state: 'determination', tier: 'DETERMINATION' } }));

vi.mock('@/hooks/useServiceTier', () => ({ useServiceTier: () => tierState.current }));
vi.mock('@/hooks/useCapabilities', () => ({
  useCapabilities: () => ({
    statuses: null,
    isLoading: true,
    isError: false,
    stateOf: () => 'loading',
    refetch: vi.fn(),
  }),
}));

import { OrgPlanPanel } from '@/components/settings/OrgPlanPanel';
import { SettlementNotOnPlanCard } from '../TierGate';

afterEach(() => {
  vi.unstubAllEnvs();
});

const renderCard = () =>
  render(
    <MemoryRouter>
      <SettlementNotOnPlanCard />
    </MemoryRouter>,
  );

describe('with Base retired (default)', () => {
  it('tier1UpgradeBody does not sell settlement', () => {
    vi.stubEnv('VITE_BASE_SETTLEMENT_ENABLED', '');
    expect(tier1UpgradeBody()).toBe(TIER1_NO_SETTLEMENT_BODY);
    expect(tier1UpgradeBody()).toMatch(/does not settle/);
  });

  it('the Tier 1 copy never claims MicroCrop verifies the payment', () => {
    // It said "MicroCrop verifies and records it on Stellar". There is no code path that can
    // express "MicroCrop verified this" — `verificationStatus` is a one-valued enum and
    // `verifiedByMicrocrop` is a hardcoded false — so the plan page must not say otherwise.
    // This pins the property, not the sentence: reword freely, just never claim verification.
    expect(TIER1_NO_SETTLEMENT_BODY).not.toMatch(/MicroCrop verifies/i);
    expect(TIER1_NO_SETTLEMENT_BODY).toMatch(/does not verify|cannot confirm|unverified/i);
    // Nor may it claim the amount owed is on-chain. The notary anchors a hash of the signed
    // determination; the amount is derived from the policy's own terms off-chain.
    expect(TIER1_NO_SETTLEMENT_BODY).not.toMatch(/owes? on Stellar|owed on Stellar/i);
  });

  it('the Tier 1 plan card carries no upsell', () => {
    vi.stubEnv('VITE_BASE_SETTLEMENT_ENABLED', '');
    renderCard();
    expect(screen.getByText(TIER1_NO_SETTLEMENT_BODY)).toBeInTheDocument();
    expect(screen.queryByText(TIER1_UPGRADE_BODY)).not.toBeInTheDocument();
  });

  it('the plan panel: Tier 1 gets no upsell, legacy Tier 2 gets the retired note', () => {
    vi.stubEnv('VITE_BASE_SETTLEMENT_ENABLED', '');
    tierState.current = { state: 'determination', tier: 'DETERMINATION' };
    const { unmount } = render(<OrgPlanPanel />);
    expect(screen.getByText(TIER1_NO_SETTLEMENT_BODY)).toBeInTheDocument();
    expect(screen.queryByText(TIER1_UPGRADE_BODY)).not.toBeInTheDocument();
    unmount();

    tierState.current = { state: 'settlement', tier: 'DETERMINATION_AND_SETTLEMENT' };
    render(<OrgPlanPanel />);
    expect(screen.getByText(TIER2_RETIRED_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(/settles the payout to the farmer/)).not.toBeInTheDocument();
  });
});

describe('with the Base switch on', () => {
  it('restores the upsell and the settlement description', () => {
    vi.stubEnv('VITE_BASE_SETTLEMENT_ENABLED', 'true');
    expect(tier1UpgradeBody()).toBe(TIER1_UPGRADE_BODY);

    const card = renderCard();
    expect(screen.getByText(TIER1_UPGRADE_BODY)).toBeInTheDocument();
    card.unmount();

    tierState.current = { state: 'settlement', tier: 'DETERMINATION_AND_SETTLEMENT' };
    render(<OrgPlanPanel />);
    expect(screen.getByText(/settles the payout to the farmer/)).toBeInTheDocument();
    expect(screen.queryByText(TIER2_RETIRED_NOTE)).not.toBeInTheDocument();
  });
});
