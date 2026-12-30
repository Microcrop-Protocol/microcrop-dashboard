/**
 * The partner-facing dashboard must never turn an absent figure into a confident zero.
 *
 * Every tile on this page used `?? 0`, so a response that omitted a field rendered
 * "Payouts KES 0" — a statement that nothing was paid out. This is the first page a partner
 * sees. `lib/platform-analytics.ts` forbids exactly this on the platform side; these tests
 * are the partner side of the same rule.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { OrganizationStats } from '@/types';

const DASH = '—';

const mocks = vi.hoisted(() => ({
  getOrgDashboardStats: vi.fn(),
  getActivities: vi.fn(),
  getMyKyb: vi.fn(),
}));

vi.mock('@/lib/api', () => ({ api: mocks }));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ user: { organizationId: 'org-1' } }),
}));
vi.mock('@/hooks/useOrgMarket', () => ({
  useOrgMarket: () => ({ market: null, mobileMoneyLabel: 'mobile money' }),
}));

import OrgDashboard from '../OrgDashboard';

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <OrgDashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.getOrgDashboardStats.mockReset();
  mocks.getActivities.mockResolvedValue([]);
  mocks.getMyKyb.mockResolvedValue({ kybStatus: 'VERIFIED' });
});

describe('org dashboard tiles', () => {
  it('renders an absent figure as a dash, never as zero', async () => {
    // What an older backend, a partial response or a failed field actually looks like.
    mocks.getOrgDashboardStats.mockResolvedValue({} as OrganizationStats);
    renderPage();

    await screen.findByText('Total Farmers');
    // Three tiles now, not five: Payouts and Fees are gone — MicroCrop originates no payout and
    // takes no fee out of a premium it never receives, so both were structurally zero.
    await waitFor(() => expect(screen.getAllByText(DASH)).toHaveLength(3));

    // The specific falsehood this replaces: every tile read "0".
    expect(screen.queryByText(/^0$/)).not.toBeInTheDocument();
  });

  it('renders a real zero when the server actually reports zero', async () => {
    // A reported zero IS a fact and must still show. Absent and zero are different claims.
    mocks.getOrgDashboardStats.mockResolvedValue({
      totalFarmers: 0,
      activePolicies: 0,
      totalPremiums: 0,
      totalPayouts: 0,
      totalFees: 0,
      lossRatio: 0,
    } satisfies OrganizationStats);
    renderPage();

    await screen.findByText('Total Farmers');
    await waitFor(() => expect(screen.getAllByText(/^0$/).length).toBeGreaterThan(0));
    expect(screen.queryByText(DASH)).not.toBeInTheDocument();
  });

  it('accepts a Prisma Decimal serialised as a string', async () => {
    // Decimal columns arrive as strings (lib/platform-analytics.ts:54) and the shape of
    // /dashboard/org/overview is unconfirmed. Rejecting a numeric string would hide real money
    // behind a dash — a different kind of wrong from inventing a zero.
    mocks.getOrgDashboardStats.mockResolvedValue({
      totalFarmers: '12',
      activePolicies: '3',
      totalPremiums: '1500.00',
      totalPayouts: '0.00',
      totalFees: '45.50',
      lossRatio: '0.12',
    } satisfies OrganizationStats);
    renderPage();

    await screen.findByText('Total Farmers');
    await waitFor(() => expect(screen.getByText('12')).toBeInTheDocument());
    expect(screen.queryByText(DASH)).not.toBeInTheDocument();
  });

  it('shows no loss ratio, because its unit is not settled', async () => {
    // lossRatio is read as a percent here and as a fraction by FinancialsPage.tsx:35 and
    // OrganizationDetailPage.tsx:249, which multiply by 100. One of the three is wrong by a
    // factor of 100. Until a live call settles it, this page shows no reading at all.
    mocks.getOrgDashboardStats.mockResolvedValue({
      totalFarmers: 10,
      activePolicies: 2,
      totalPremiums: 1000,
      totalPayouts: 120,
      totalFees: 50,
      lossRatio: 0.12,
    } satisfies OrganizationStats);
    renderPage();

    await screen.findByText('Total Farmers');
    expect(screen.queryByText('Loss Ratio')).not.toBeInTheDocument();
    expect(screen.queryByText('0.1%')).not.toBeInTheDocument();
    expect(screen.queryByText('12%')).not.toBeInTheDocument();
  });

  it('does not promise reserve funding, which the product removed', async () => {
    mocks.getMyKyb.mockResolvedValue({ kybStatus: 'PENDING_REVIEW' });
    mocks.getOrgDashboardStats.mockResolvedValue({} as OrganizationStats);
    renderPage();

    await screen.findByText(/KYB under review/);
    expect(screen.queryByText(/reserve funding/i)).not.toBeInTheDocument();
  });
});

describe('the tiles the dashboard no longer claims', () => {
  it('shows no Payouts or Fees tile, whatever the server reports', async () => {
    // Both were figures about money MicroCrop does not move (blueprint §4.1). A zero under
    // "Payouts" on the first page a partner sees reads as "nothing has been claimed", which is
    // a statement about loss experience this platform has not observed.
    mocks.getOrgDashboardStats.mockResolvedValue({
      totalFarmers: 12,
      activePolicies: 4,
      totalPremiums: 125000,
      totalPayouts: 385,
      totalFees: 6250,
      lossRatio: 0.5,
    } satisfies OrganizationStats);
    renderPage();

    await screen.findByText('Total Farmers');
    expect(screen.queryByText(/payout/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Fees$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/loss ratio/i)).not.toBeInTheDocument();
  });

  it('names the premium for what it is, and says who collects it', async () => {
    mocks.getOrgDashboardStats.mockResolvedValue({ totalPremiums: 125000 } as OrganizationStats);
    renderPage();

    expect(await screen.findByText('Written Premium')).toBeInTheDocument();
    expect(screen.getByText(/collected by you/i)).toBeInTheDocument();
  });
});
