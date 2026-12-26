/**
 * FIELD ONBOARDING — register a farmer and walk the plot; sell crop cover only if the
 * organization sells crop cover.
 *
 * CROP_UNDERWRITING IS NO LONGER GATED HERE. It used to be, with good intent: the wizard's
 * quote and purchase steps call `policy.service`, which asserts the capability, so gating at
 * the page saved an agent from registering a farmer and walking a boundary on a phone in a
 * field only to be refused at the end. But it gated the WHOLE page, and the page is not only
 * about selling. Registering a farmer and capturing their plot boundary is the observation
 * service; a partner who buys observation and not underwriting could not onboard anybody.
 *
 * The wizard now ends at Review, and offers cover as a continuation only when the capability
 * is held — so the late-refusal problem is solved where it belongs, at the step that sells,
 * without taking onboarding away from everyone else.
 *
 * The route already requires the `farmer:create` / `plot:create` PERMISSIONS, which answer a
 * different question (may this user) and carry different copy (ask your administrator).
 */
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';

export default function FieldOnboardingPage() {
  return <OnboardingWizard />;
}
