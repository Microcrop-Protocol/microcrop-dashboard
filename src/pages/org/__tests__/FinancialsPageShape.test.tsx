/**
 * THE FINANCIALS PAGE READS THE SHAPE THE SERVER SENDS, AND SAYS ONLY WHAT IT MAY.
 *
 * Two separate problems, fixed together.
 *
 * SHAPE. Every tile rendered 0 for every organization and the chart was permanently empty,
 * because the page read a FLAT response — `data.totalPremiums`, `data.lossRatio`,
 * `data.timeseries` — that GET /dashboard/org/financials has never returned. It answers
 * `{ period, allTime, timeSeries, granularity }`. It was not caught because the
 * `FinancialSummary` interface DECLARED the flat shape, so `data?.totalPremiums` typechecked as
 * a number and `undefined ?? 0` rendered as "0". A type that asserts an unverified contract is
 * worse than no type: it buys silence.
 *
 * CLAIMS. Three tiles reported money MicroCrop does not move (blueprint §4.1): Total Payouts
 * (MicroCrop originates none), Total Fees (deducted from a premium it never receives) and Loss
 * Ratio (a ratio of the two). The premiums-vs-payouts chart had the same defect — one series
 * could only ever be a flat zero, which beside a rising line is a claim about loss experience.
 *
 * What remains is WRITTEN PREMIUM: the premium quoted and frozen onto each policy at sale. That
 * is a real figure about cover sold, and it is the partner who collects it.
 *
 * So these tests pin both halves: the real server shape reaches the screen, and the three
 * unsupportable figures are absent.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FinancialSummary } from '@/types';

const mocks = vi.hoisted(() => ({ getFinancialSummary: vi.fn() }));

vi.mock('@/lib/api', () => ({ api: mocks }));
vi.mock('@/hooks/useOrgMarket', () => ({
  useOrgMarket: () => ({ market: null, mobileMoneyLabel: 'mobile money' }),
}));

// The chart is a recharts wrapper; render its data as text so the series can be asserted
// without a layout engine.
vi.mock('@/components/charts/AreaChart', () => ({
  AreaChart: ({ data }: { data: Record<string, unknown>[] }) => (
    <div data-testid="area-chart">{JSON.stringify(data)}</div>
  ),
}));

import FinancialsPage from '../FinancialsPage';

const summary = (over: Partial<FinancialSummary['period']> = {}, rest: Partial<FinancialSummary> = {}): FinancialSummary => ({
  period: {
    premiums: 125000,
    premiumsUsdc: 770,
    payouts: 385,
    fees: 6250,
    avgPremium: 41666.67,
    policyCount: 3,
    lossRatio: 0.5,
    lossRatioUnavailableReason: null,
    ...over,
  },
  allTime: { premiums: 0, payouts: 0, fees: 0 },
  timeSeries: [],
  granularity: 'daily',
  ...rest,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FinancialsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.getFinancialSummary.mockReset();
});

describe('the tiles', () => {
  it('render the figures from period, not zeros', async () => {
    mocks.getFinancialSummary.mockResolvedValue(summary());
    renderPage();

    await screen.findByText('Written Premium');
    await waitFor(() => expect(screen.getByText('125K')).toBeInTheDocument());
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('41.7K')).toBeInTheDocument();
    expect(screen.getByText('policies in this period')).toBeInTheDocument();
  });

  it('asks the server for the window it then names', async () => {
    mocks.getFinancialSummary.mockResolvedValue(summary());
    renderPage();

    await screen.findByText('Written Premium');
    expect(mocks.getFinancialSummary).toHaveBeenCalledWith({ period: '30d' });
    expect(screen.getByText(/last 30 days/i)).toBeInTheDocument();
  });

  it('says "policy" for one', async () => {
    mocks.getFinancialSummary.mockResolvedValue(summary({ policyCount: 1 }));
    renderPage();

    await waitFor(() => expect(screen.getByText('policy in this period')).toBeInTheDocument());
  });

  it('says MicroCrop does not hold or move the premium', async () => {
    mocks.getFinancialSummary.mockResolvedValue(summary());
    renderPage();

    await screen.findByText('Written Premium');
    expect(screen.getByText(/MicroCrop does not hold or move funds/i)).toBeInTheDocument();
    expect(screen.getByText(/Quoted and frozen at sale/i)).toBeInTheDocument();
  });
});

describe('the figures this page may not state', () => {
  // Each of these was a tile. None was imprecise; each was a claim the platform cannot support.
  it('reports no payouts, no fees and no loss ratio, whatever the server sends', async () => {
    mocks.getFinancialSummary.mockResolvedValue(
      summary({ payouts: 385, fees: 6250, lossRatio: 0.5, lossRatioUnavailableReason: null }),
    );
    renderPage();

    await screen.findByText('Written Premium');
    expect(screen.queryByText(/payout/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Total Fees$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/loss ratio/i)).not.toBeInTheDocument();
    // The server's own figures are not rendered anywhere on the page.
    expect(screen.queryByText('50%')).not.toBeInTheDocument();
    expect(screen.queryByText('6.3K')).not.toBeInTheDocument();
  });

  it('plots written premium only — a flat zero payout series is itself a claim', async () => {
    mocks.getFinancialSummary.mockResolvedValue(
      summary({}, {
        timeSeries: [{ date: '2026-12-01T00:00:00.000Z', premiumsCollected: '41666.67', payoutsAmount: '0' }],
      }),
    );
    renderPage();

    const chart = await screen.findByTestId('area-chart');
    await waitFor(() =>
      expect(JSON.parse(chart.textContent || '[]')).toEqual([{ date: '2026-12-01', premiums: 41666.67 }]),
    );
  });
});

describe('the chart', () => {
  it('maps timeSeries column names onto the series the chart plots', async () => {
    mocks.getFinancialSummary.mockResolvedValue(
      summary({}, {
        timeSeries: [
          { date: '2026-12-01T00:00:00.000Z', premiumsCollected: '41666.67', payoutsAmount: '0', feesGenerated: '2083.33' },
          { date: '2026-12-02T00:00:00.000Z', premiumsCollected: 83333.33, payoutsAmount: 385, feesGenerated: 4166.67 },
        ],
      }),
    );
    renderPage();

    const chart = await screen.findByTestId('area-chart');
    await waitFor(() =>
      expect(JSON.parse(chart.textContent || '[]')).toEqual([
        { date: '2026-12-01', premiums: 41666.67 },
        { date: '2026-12-02', premiums: 83333.33 },
      ]),
    );
  });

  it('an absent series is an empty chart, not a crash', async () => {
    mocks.getFinancialSummary.mockResolvedValue(summary({}, { timeSeries: undefined as never }));
    renderPage();

    const chart = await screen.findByTestId('area-chart');
    expect(chart.textContent).toBe('[]');
  });

  it('an unparseable figure contributes 0 rather than NaN', async () => {
    mocks.getFinancialSummary.mockResolvedValue(
      summary({}, { timeSeries: [{ date: '2026-12-01', premiumsCollected: null, payoutsAmount: 'n/a' }] }),
    );
    renderPage();

    const chart = await screen.findByTestId('area-chart');
    await waitFor(() =>
      expect(JSON.parse(chart.textContent || '[]')).toEqual([{ date: '2026-12-01', premiums: 0 }]),
    );
  });
});
