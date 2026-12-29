/**
 * A plot with no reading must say why, and a column that cannot populate must not exist.
 *
 * Registering a plot does NOT immediately produce a reading: `monitorAllPlots` queues every
 * plot of an active organisation — cover is NOT required, since observation is not on the money
 * path — but the batch is a cron with nothing enqueuing at onboarding or activation, and a
 * reading also needs an NDVI provider. A bare "-" sent partners looking for a fault.
 *
 * The "Temp (°C)" column was worse: `latestTemperature` comes from the newest WeatherEvent row,
 * and the only writer of WeatherEvent in the backend is the demo seeder. It populated in the
 * demo org and was permanently blank everywhere else.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Plot } from '@/types';

const mocks = vi.hoisted(() => ({ getPlots: vi.fn() }));

vi.mock('@/lib/api', () => ({ api: mocks }));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ user: { organizationId: 'org-1' } }),
}));
vi.mock('@/hooks/useCatalogue', () => ({ useCatalogue: () => ({ market: null }) }));
// Mapbox GL does not run in jsdom, and the chart is irrelevant here.
vi.mock('@/components/maps/PlotMap', () => ({ PlotMap: () => <div data-testid="plot-map" /> }));
vi.mock('@/components/charts/PieChart', () => ({ PieChart: () => <div data-testid="pie" /> }));

import PlotsPage from '../PlotsPage';

const plot = (over: Partial<Plot> = {}): Plot =>
  ({
    id: 'plot-1',
    farmerId: 'f-1',
    farmerName: 'Wanjiku Mwangi',
    name: 'Upper field',
    latitude: '-1.2921',
    longitude: '36.8219',
    acreage: '2.5',
    cropType: 'MAIZE',
    policiesCount: 0,
    createdAt: '2026-12-01T00:00:00Z',
    ...over,
  }) as Plot;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PlotsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.getPlots.mockReset();
});

describe('plot readings', () => {
  it('explains an absent NDVI reading instead of showing a bare dash', async () => {
    mocks.getPlots.mockResolvedValue({ data: [plot()], total: 1 });
    renderPage();

    await screen.findByText('Upper field');
    const cell = await waitFor(() => {
      const el = document.querySelector('[title*="queued for monitoring"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(cell.textContent).toBe('—');
    const title = cell.getAttribute('title') ?? '';
    // The copy must NOT make cover the precondition. It said so until the backend stopped
    // gating the monitor on an ACTIVE, premiumPaid policy; leaving it would send a partner to
    // sell a policy to fix something a policy does not fix.
    expect(title).toMatch(/cover is not required/i);
    expect(title).not.toMatch(/premium/i);
    // And it must still decline to promise a reading: production had no NDVI provider
    // credentials, so a queued plot can show nothing for reasons the partner cannot act on.
    expect(title).toMatch(/does not guarantee a reading/i);
  });

  it('renders a real NDVI reading when one exists', async () => {
    mocks.getPlots.mockResolvedValue({ data: [plot({ latestNdvi: 0.62 })], total: 1 });
    renderPage();

    await waitFor(() => expect(screen.getByText('0.62')).toBeInTheDocument());
    expect(document.querySelector('[title*="queued for monitoring"]')).toBeNull();
  });

  it('has no temperature column, because nothing in production writes one', async () => {
    // The only writer of WeatherEvent is scripts/seed-demo-org.js. If ground-weather ingestion
    // ships, the column comes back — and this test should be deleted deliberately, not quietly.
    mocks.getPlots.mockResolvedValue({
      data: [plot({ latestTemperature: 24.3 })],
      total: 1,
    });
    renderPage();

    await screen.findByText('Upper field');
    expect(screen.queryByText(/Temp \(°C\)/)).not.toBeInTheDocument();
    expect(screen.queryByText('24.3')).not.toBeInTheDocument();
  });

  it('tells the reader that registering a plot does not start monitoring', async () => {
    mocks.getPlots.mockResolvedValue({ data: [], total: 0 });
    renderPage();

    expect(
      await screen.findByText(/Registering a plot does not start satellite monitoring/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ground-weather readings are not collected yet/i)).toBeInTheDocument();
    // And it must not promise that eligibility produces a reading.
    expect(screen.getByText(/Eligibility is not a guarantee/i)).toBeInTheDocument();
  });
});
