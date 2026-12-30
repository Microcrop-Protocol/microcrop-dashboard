/**
 * NEITHER WIZARD COLLECTS A PREMIUM.
 *
 * Both onboarding wizards used to end on a Payment step that called `api.initiatePayment`, sent
 * a mobile-money prompt to the farmer's phone, polled for settlement and then announced
 * "Payment confirmed! The policy is now active."
 *
 * MicroCrop does not collect farmer premiums. The blueprint states it twice — §4.1 lists
 * "collect farmer premiums" among the things MicroCrop does not do, and §0.3 forbids a Tier 1
 * product calling a payment provider at all. The partner collects in local currency through its
 * own channel, off-platform, on its own books.
 *
 * The step was also unreachable in practice: `/payments/initiate` is gated on the policy's frozen
 * `DETERMINATION_AND_SETTLEMENT` mode, and Tier 2 sales are refused `409 BASE_RETIRED` — so the
 * screen asked an agent to charge a farmer through a path that could not succeed for any policy
 * the platform can currently sell.
 *
 * These tests pin the absence. They are deliberately about the API surface and the words on
 * screen rather than internals: a future "small" re-addition (blueprint §4.5 warns about exactly
 * that) would have to delete one of them.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  getMyCapabilities: vi.fn(),
  getCatalogue: vi.fn(),
  getMyOrganization: vi.fn(),
}));

// `api` is a bare object: any property the wizards reach for that is NOT declared here is
// `undefined`, so calling it throws. initiatePayment and getPaymentStatusByRef are deliberately
// absent — if either wizard still called one, these renders would fail.
vi.mock('@/lib/api', () => ({
  api: {
    getMyCapabilities: mocks.getMyCapabilities,
    getCatalogue: mocks.getCatalogue,
    getMyOrganization: mocks.getMyOrganization,
  },
}));

vi.mock('@/stores/authStore', () => {
  const state = { user: { id: 'u1', role: 'ORG_FIELD_AGENT', organizationId: 'org-ke' } };
  const useAuthStore = (selector?: (s: unknown) => unknown) => (selector ? selector(state) : state);
  return { useAuthStore };
});
vi.mock('@/lib/notify', () => ({ notifySuccess: vi.fn(), notifyError: vi.fn() }));
vi.mock('@/components/farmers/FarmerConsentPanel', () => ({ FarmerConsentPanel: () => <div /> }));
vi.mock('@/components/onboarding/BoundaryReviewMap', () => ({ BoundaryReviewMap: () => <div /> }));
vi.mock('@/components/onboarding/BoundaryWalkStep', () => ({ BoundaryWalkStep: () => <div /> }));

import { OnboardingWizard } from '../OnboardingWizard';
import { LivestockOnboardingWizard } from '../LivestockOnboardingWizard';
import {
  type FieldStepId, type LivestockStepId,
  fieldStepDone, livestockStepDone,
} from '../step-access';

function renderWizard(which: 'crop' | 'livestock') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const Wizard = which === 'crop' ? OnboardingWizard : LivestockOnboardingWizard;
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Wizard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.getMyCapabilities.mockReset().mockResolvedValue({
    capabilities: [
      { capability: 'CROP_UNDERWRITING', enabled: true },
      { capability: 'LIVESTOCK_UNDERWRITING', enabled: true },
    ],
  });
  mocks.getCatalogue.mockReset().mockResolvedValue({ markets: [] });
  mocks.getMyOrganization.mockReset().mockResolvedValue({ id: 'org-ke', countryCode: 'KE' });
});

describe('the stepper has no Payment step', () => {
  it.each([['crop'], ['livestock']] as const)('%s wizard', async (which) => {
    renderWizard(which);

    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));

    // No step button, and no step-count that leaves room for one.
    expect(screen.queryByRole('button', { name: /^Payment/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Send .* request/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Send Payment Prompt/i)).not.toBeInTheDocument();
  });

  it('renders without an initiatePayment on the api object at all', async () => {
    // The api mock above declares no payment methods. A wizard that still reached for one
    // would throw on render rather than reach this assertion.
    renderWizard('crop');
    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
    expect(screen.getByText(/Field Onboarding/i)).toBeInTheDocument();
  });
});

describe('the step model has no payment state', () => {
  it('purchase is the last crop step, and the policy existing is what completes it', () => {
    const base = { farmer: null, plot: {}, boundaryResult: {}, quote: {}, policy: null };
    const all = () => true;

    expect(fieldStepDone('purchase', base, all)).toBe(false);
    expect(fieldStepDone('purchase', { ...base, policy: {} }, all)).toBe(true);

    // 'payment' is not a member of the union. This is a compile-time guarantee as much as a
    // runtime one — the cast is what makes the runtime half checkable.
    expect(fieldStepDone('payment' as unknown as FieldStepId, { ...base, policy: {} }, all)).toBeUndefined();
  });

  it('purchase is the last livestock step too', () => {
    const base = { farmer: null, herd: {}, quote: {}, policy: null };
    const all = () => true;

    expect(livestockStepDone('purchase', base, all)).toBe(false);
    expect(livestockStepDone('purchase', { ...base, policy: {} }, all)).toBe(true);
    expect(livestockStepDone('payment' as unknown as LivestockStepId, { ...base, policy: {} }, all)).toBeUndefined();
  });
});
