/**
 * The wizard's consent step, as a step: that it exists, that it lands between
 * registration and identity verification, and that it does not pretend to gate
 * anything the backend does not actually gate.
 *
 * The consent panel itself is stubbed here — its behaviour is covered in
 * components/farmers/__tests__/FarmerConsentPanel.test.tsx. What this file pins is
 * the WIRING, which is the part that was missing: the backend has had a full consent
 * API for a while and no screen in this dashboard called it.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  registerFarmer: vi.fn(),
  fieldVerifyKyc: vi.fn(),
  getMyCapabilities: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  api: {
    registerFarmer: mocks.registerFarmer,
    fieldVerifyKyc: mocks.fieldVerifyKyc,
    getMyCapabilities: mocks.getMyCapabilities,
  },
}));

// The capability query is skipped without an org on the user, and a skipped query resolves
// to `unknown`, not to a grant — so the wizard would stop at Review. The other onboarding
// suites already stand up this user; this one needed it once the coverage steps became
// capability-dependent.
vi.mock('@/stores/authStore', () => {
  const state = { user: { id: 'u1', role: 'ORG_FIELD_AGENT', organizationId: 'org-ke' } };
  const useAuthStore = (selector?: (s: unknown) => unknown) => (selector ? selector(state) : state);
  return { useAuthStore };
});

vi.mock('@/lib/notify', () => ({
  notifySuccess: vi.fn(),
  notifyError: vi.fn(),
}));

// Stubbed: this test is about the step's place in the flow, not the panel's contents.
vi.mock('@/components/farmers/FarmerConsentPanel', () => ({
  FarmerConsentPanel: ({ farmerId }: { farmerId: string }) => (
    <div data-testid="consent-panel">consent panel for {farmerId}</div>
  ),
}));

// mapbox-gl needs a real WebGL context; the boundary steps are never reached here,
// but the module is imported eagerly by the wizard.
vi.mock('@/components/onboarding/BoundaryReviewMap', () => ({
  BoundaryReviewMap: () => <div />,
}));
vi.mock('@/components/onboarding/BoundaryWalkStep', () => ({
  BoundaryWalkStep: () => <div />,
}));

import { OnboardingWizard } from '../OnboardingWizard';

const FARMER = {
  id: 'farmer-1',
  organizationId: 'org-1',
  firstName: 'Wanjiku',
  lastName: 'Mwangi',
  phoneNumber: '+254700000000',
  nationalId: '12345678',
  county: 'Nakuru',
  kycStatus: 'PENDING',
};

function renderWizard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <OnboardingWizard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/**
 * Fields are found by LABEL, not by placeholder.
 *
 * The phone placeholder and the two administrative-division labels are now derived from the
 * organization's market, so a test that searched for the literal `+254712345678` was asserting
 * a hardcoded Kenyan placeholder — the exact thing the market work removed. In this test the
 * market never resolves (the api is mocked and no organization is fetched), so the phone
 * placeholder is deliberately EMPTY rather than Kenyan, and the division labels fall back to the
 * default market's wording.
 *
 * Labels are the stable handle: they are what a user reads and what a screen reader announces.
 */
async function registerAFarmer() {
  fireEvent.change(screen.getByPlaceholderText('Jane'), { target: { value: 'Wanjiku' } });
  // By label: the last-name placeholder is a per-market example now, and empty here because the
  // market never resolves — the same reason the phone field is found by label.
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Mwangi' } });
  fireEvent.change(screen.getByLabelText(/phone number/i), {
    target: { value: '+254700000000' },
  });
  fireEvent.change(screen.getByPlaceholderText('30000001'), { target: { value: '12345678' } });
  fireEvent.change(screen.getByLabelText(/^county/i), { target: { value: 'Nakuru' } });
  fireEvent.change(screen.getByLabelText(/^sub-county/i), { target: { value: 'Njoro' } });
  fireEvent.click(screen.getByRole('button', { name: /register farmer/i }));
  await waitFor(() => expect(mocks.registerFarmer).toHaveBeenCalled());
}

beforeEach(() => {
  // The crop coverage steps exist only for an org that sells crop cover; Review ends the
  // visit for one that does not. These suites drive the selling flow, so they say so.
  mocks.getMyCapabilities.mockReset().mockResolvedValue({
    capabilities: [{ capability: 'CROP_UNDERWRITING', enabled: true }],
  });
  mocks.registerFarmer.mockReset().mockResolvedValue(FARMER);
  mocks.fieldVerifyKyc.mockReset().mockResolvedValue({ id: 'farmer-1', kycStatus: 'APPROVED' });
});

describe('OnboardingWizard consent step', () => {
  it('lists Consent as a step in the stepper', () => {
    renderWizard();
    expect(screen.getByText('Consent')).toBeInTheDocument();
  });

  it('reports the step count including the consent step', async () => {
    renderWizard();
    // "of 8" only once CROP_UNDERWRITING resolves: without it the wizard ends at Review.
    expect(await screen.findByText(/Step 1 of 8: Register/)).toBeInTheDocument();
  });

  /**
   * Consent comes before the plot walk, the GPS boundary and the KYC check, all of
   * which collect more personal data about the same person.
   */
  it('goes to consent immediately after registration, before identity verification', async () => {
    renderWizard();
    await registerAFarmer();

    expect(await screen.findByText(/Step 2 of 8: Consent/)).toBeInTheDocument();
    expect(screen.getByTestId('consent-panel')).toHaveTextContent('farmer-1');
    expect(screen.queryByRole('button', { name: /confirm identity verification/i })).not.toBeInTheDocument();
  });

  /**
   * The backend reports `enforcedOnPurchase: false` and refuses to capture against
   * its unapproved placeholder documents in production. A wizard that blocked here
   * would both lie about the product and be unusable in prod on day one.
   */
  it('does not block onboarding on consent, and says why', async () => {
    renderWizard();
    await registerAFarmer();

    await screen.findByTestId('consent-panel');
    expect(screen.getByText(/not enforced on purchase/i)).toBeInTheDocument();

    const continueButton = screen.getByRole('button', { name: /^continue$/i });
    expect(continueButton).toBeEnabled();
    fireEvent.click(continueButton);

    expect(await screen.findByText(/Step 3 of 8: Verify/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm identity verification/i })).toBeInTheDocument();
  });

  it('keeps the rest of the flow reachable after consent', async () => {
    renderWizard();
    await registerAFarmer();

    fireEvent.click(await screen.findByRole('button', { name: /^continue$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm identity verification/i }));

    await waitFor(() => expect(mocks.fieldVerifyKyc).toHaveBeenCalledWith('farmer-1'));
    expect(await screen.findByText(/Step 4 of 8: Plot/)).toBeInTheDocument();
  });
});
