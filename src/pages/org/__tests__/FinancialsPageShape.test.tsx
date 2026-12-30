/**
 * THE FINANCIALS PAGE READS THE SHAPE THE SERVER ACTUALLY SENDS.
 *
 * Every tile on this page rendered 0 for every organization, and the chart was permanently in
 * its empty state, because the page read a FLAT response — `data.totalPremiums`, `data.lossRatio`,
 * `data.timeseries` — that `GET /dashboard/org/financials` has never returned. The endpoint has
 * always answered `{ period, allTime, timeSeries, granularity }`.
 *
 * It was not caught because the `FinancialSummary` interface DECLARED the flat shape, so
 * `data?.totalPremiums` typechecked as a number and `undefined ?? 0` rendered as "0". A type that
 * asserts an unverified contract is worse than no type: it buys silence.
 *
 * So these tests feed the real server shape and assert the figures reach the screen. A
 * regression to any flat field, or to `timeseries`, puts the zeros back and fails here.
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

    await screen.findByText('Premiums');
    await waitFor(() => expect(screen.getByText('125K')).toBeInTheDocument());
    expect(screen.getByText('385')).toBeInTheDocument();
    expect(screen.getByText('6.3K')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('3 policies written')).toBeInTheDocument();
  });

  it('asks the server for the window it then names', async () => {
    mocks.getFinancialSummary.mockResolvedValue(summary());
    renderPage();

    await screen.findByText('Premiums');
    expect(mocks.getFinancialSummary).toHaveBeenCalledWith({ period: '30d' });
    expect(screen.getByText(/last 30 days/i)).toBeInTheDocument();
  });

  it('says "policy" for one', async () => {
    mocks.getFinancialSummary.mockResolvedValue(summary({ policyCount: 1 }));
    renderPage();

    await waitFor(() => expect(screen.getByText('1 policy written')).toBeInTheDocument());
  });
});

describe('the loss ratio', () => {
  it('shows a dash and the server reason when there is no USDC basis — never 0%', async () => {
    mocks.getFinancialSummary.mockResolvedValue(
      summary({
        lossRatio: null,
        lossRatioUnavailableReason: 'No policy in this period carries a USDC premium (premiumUsdc).',
      }),
    );
    renderPage();

    await screen.findByText('Loss Ratio');
    await waitFor(() => expect(screen.getByText(/carries a USDC premium/)).toBeInTheDocument());
    // The specific falsehood: a book with no computable ratio reading as no losses.
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('flags a ratio above 0.8 on the tile', async () => {
    mocks.getFinancialSummary.mockResolvedValue(summary({ lossRatio: 0.95 }));
    const { container } = renderPage();

    await waitFor(() => expect(screen.getByText('95%')).toBeInTheDocument());
    expect(container.querySelector('.border-error')).not.toBeNull();
  });

  it('does not flag a null ratio as a bad one', async () => {
    mocks.getFinancialSummary.mockResolvedValue(
      summary({ lossRatio: null, lossRatioUnavailableReason: 'No policies were written in this period.' }),
    );
    const { container } = renderPage();

    await screen.findByText('Loss Ratio');
    await waitFor(() => expect(screen.getByText(/No policies were written/)).toBeInTheDocument());
    expect(container.querySelector('.border-error')).toBeNull();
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
        { date: '2026-12-01', premiums: 41666.67, payouts: 0 },
        { date: '2026-12-02', premiums: 83333.33, payouts: 385 },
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
      expect(JSON.parse(chart.textContent || '[]')).toEqual([{ date: '2026-12-01', premiums: 0, payouts: 0 }]),
    );
  });
});
