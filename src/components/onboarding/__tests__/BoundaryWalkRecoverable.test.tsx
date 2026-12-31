/**
 * A REJECTED WALK IS HELD, NOT THROWN AWAY.
 *
 * On 2026-12-31 a field agent walked the same plot twice and lost both walks. The server
 * refused the boundary ("Polygon is self-intersecting"), and the step reset itself to `idle`:
 * the recorded points were dropped, the only explanation was a generic "Something went wrong"
 * toast, and the one route forward was to walk the whole plot again.
 *
 * The server side of that is fixed separately (the walk is smoothed before it is read as a
 * ring). This file covers the part that is the dashboard's: a refusal must leave the agent
 * holding their walk, told why, and one tap from retrying it.
 *
 * WHY `Try again` MATTERS SEPARATELY FROM `Walk again`. Not every refusal is about the shape of
 * the walk — a timeout or a dropped connection rejects a perfectly good one. Resending the same
 * points costs seconds; re-walking a plot costs the visit.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ submitGpsTrack: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: mocks }));
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

import { ApiError } from '@/lib/api/client';
import { BoundaryWalkStep } from '../BoundaryWalkStep';

/** The refusal the backend now sends when a walk cannot be read as a ring. */
const SELF_INTERSECTING = () =>
  new ApiError(
    'This walk crosses itself, so it cannot be read as a plot boundary. Walk it again in the open, ' +
      'keep moving, and stop as soon as you reach your start point.',
    400,
    'INVALID_INPUT',
  );

/** Drive navigator.geolocation.watchPosition by hand so a walk can be recorded in a test. */
let emit: (lat: number, lon: number) => void;
function installGeolocation() {
  let cb: ((p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void) | null = null;
  emit = (latitude, longitude) => cb?.({ coords: { latitude, longitude, accuracy: 4 } });
  Object.defineProperty(globalThis.navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition: (success: typeof cb) => {
        cb = success;
        return 1;
      },
      clearWatch: vi.fn(),
    },
  });
}

function renderStep(onComplete = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return {
    onComplete,
    ...render(
      <QueryClientProvider client={client}>
        <BoundaryWalkStep plotId="plot-1" onComplete={onComplete} />
      </QueryClientProvider>,
    ),
  };
}

/** Record a five-point walk and stop. */
async function walkAndStop() {
  fireEvent.click(screen.getByRole('button', { name: /start walking/i }));
  await act(async () => {
    [[-1.28, 36.8], [-1.28, 36.8004], [-1.2797, 36.8004], [-1.2797, 36.8], [-1.2799, 36.8]].forEach(
      ([lat, lon]) => emit(lat, lon),
    );
  });
  await screen.findByRole('button', { name: /stop walking/i });
  fireEvent.click(screen.getByRole('button', { name: /stop walking/i }));
}

beforeEach(() => {
  vi.clearAllMocks();
  installGeolocation();
  sessionStorage.clear();
});

describe('when the server refuses the boundary', () => {
  beforeEach(() => {
    mocks.submitGpsTrack.mockRejectedValue(SELF_INTERSECTING());
  });

  it('does not send the agent back to the start', async () => {
    renderStep();
    await walkAndStop();

    await screen.findByText(/this walk was not saved/i);
    // The step did not reset: Start Walking is gone, the walk is still held.
    expect(screen.queryByRole('button', { name: /start walking/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /walk again/i })).toBeInTheDocument();
  });

  // The backend keeps this refusal short and plain BECAUSE of getErrorMessage: anything over
  // 160 characters, or anything that reads as machine output, is replaced with the generic
  // "Some details look incorrect" — which would tell the agent nothing about what to do.
  it('shows the reason the server gave, not just "something went wrong"', async () => {
    renderStep();
    await walkAndStop();
    expect(await screen.findByText(/this walk crosses itself/i)).toBeInTheDocument();
    expect(await screen.findByText(/walk it again in the open/i)).toBeInTheDocument();
  });

  it('keeps the walk, so Try again resends the same points', async () => {
    renderStep();
    await walkAndStop();
    await screen.findByText(/this walk was not saved/i);

    const sentFirst = mocks.submitGpsTrack.mock.calls[0][1].points;
    expect(sentFirst).toHaveLength(5);

    mocks.submitGpsTrack.mockResolvedValueOnce({ plot: {}, metadata: {} });
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    await waitFor(() => expect(mocks.submitGpsTrack).toHaveBeenCalledTimes(2));
    expect(mocks.submitGpsTrack.mock.calls[1][1].points).toEqual(sentFirst);
  });

  it('a successful retry completes the step', async () => {
    const onComplete = vi.fn();
    renderStep(onComplete);
    await walkAndStop();
    await screen.findByText(/this walk was not saved/i);

    mocks.submitGpsTrack.mockResolvedValueOnce({ plot: {}, metadata: {} });
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
  });

  it('writes the walk to session storage, so even a reload can recover it', async () => {
    renderStep();
    await walkAndStop();
    await screen.findByText(/this walk was not saved/i);

    const backup = JSON.parse(sessionStorage.getItem('gps-walk-backup') ?? 'null');
    expect(backup).toHaveLength(5);
  });

  it('Walk again discards the walk and offers a fresh one', async () => {
    renderStep();
    await walkAndStop();
    await screen.findByText(/this walk was not saved/i);

    fireEvent.click(screen.getByRole('button', { name: /walk again/i }));

    expect(await screen.findByRole('button', { name: /start walking/i })).toBeInTheDocument();
    expect(screen.queryByText(/this walk was not saved/i)).not.toBeInTheDocument();
    expect(sessionStorage.getItem('gps-walk-backup')).toBeNull();
  });
});

describe('when the server accepts the boundary', () => {
  it('completes the step and leaves no walk behind in storage', async () => {
    mocks.submitGpsTrack.mockResolvedValue({ plot: {}, metadata: {} });
    const onComplete = vi.fn();
    renderStep(onComplete);
    await walkAndStop();

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/this walk was not saved/i)).not.toBeInTheDocument();
    expect(sessionStorage.getItem('gps-walk-backup')).toBeNull();
  });
});
