import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  UserPlus, ShieldCheck, MapPin, Calculator,
  FileCheck, Smartphone, Loader2, Check, FileWarning,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription,
} from '@/components/ui/form';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { notifySuccess, notifyError } from '@/lib/notify';
import { FarmerConsentPanel } from '@/components/farmers/FarmerConsentPanel';
import { api } from '@/lib/api';
import { isSimulatedTransaction } from '@/lib/simulated';
import { SimulatedBanner } from '@/components/ui/simulated-badge';
import type {
  Farmer, Herd, LivestockPolicyQuote, Policy, IBLISeason, CoverageType,
} from '@/types';
import {
  pastoralistRegistrationSchemaFor, herdRegistrationSchemaFor, livestockPolicyConfigSchema,
  type PastoralistRegistrationData, type HerdRegistrationData, type LivestockPolicyConfigData,
} from '@/lib/validations/livestock-onboarding';
import { useOrgMarket } from '@/hooks/useOrgMarket';
import { formatMoney as formatMarketMoney, phoneHint, type Market } from '@/lib/market';
import { marketSamples } from '@/lib/market-samples';
import { useCatalogue } from '@/hooks/useCatalogue';
import {
  findCatalogueItem, notSellableReason, productLabel, soldUnderLabel, tluFor,
} from '@/lib/catalogue';
import {
  CatalogueItemDetails, CatalogueSelectItems, CatalogueStatusBadge, CatalogueUnknownNote,
} from '@/components/catalogue/CatalogueOptions';
import { OnboardingStepper } from './OnboardingStepper';
import { SavedRecordNote } from './SavedRecordNote';
import { MissingPrerequisites } from './MissingPrerequisites';
import {
  livestockActionMissing, livestockStepDone, quoteInputsMatch, useSingleFlight, useStepProgress,
  type LivestockStepState,
} from './step-access';

/**
 * IBLI premiums, herd values and fees are LOCAL currency — the backend prices livestock per TLU
 * and mobile money collects in the same currency. Not USDC: the stablecoin leg is settlement
 * plumbing.
 *
 * LIVESTOCK IS KENYA-ONLY TODAY, AND THE LABEL IS STILL DERIVED. The old justification — "a
 * Kenya-only product, so the label is fixed, not guessed" — makes the currency a function of a
 * fact that is enforced somewhere else: `markets.js` carries `livestockEnabled`, Ghana has it
 * false, and the backend's LIVESTOCK_UNDERWRITING capability ANDs with it. If that ever changes
 * for a market, this file would be a hardcoded `KES` sitting quietly behind a gate that has
 * opened. Deriving it costs nothing and cannot go stale.
 *
 * `makeFormatMoney` keeps the original defensive shape: `undefined.toLocaleString()` throws, and
 * a throw inside a step renderer is caught by the app-level ErrorBoundary, which unmounts the
 * wizard and loses every step of state the field agent has collected. A dash is far cheaper.
 */
function makeFormatMoney(market: Market | null) {
  return (value: number | string | null | undefined): string => {
    const amount = Number(value);
    if (value == null || !Number.isFinite(amount)) return market ? `${market.currency} —` : '—';
    return formatMarketMoney(amount, market);
  };
}

/**
 * A pastoralist is a farmer: the same personal data, the same Data Protection Act
 * obligation. Leaving consent out of this second onboarding path would have meant
 * anyone onboarded through the livestock product was never asked at all.
 */
const STEPS = [
  { id: 'register', title: 'Register', icon: UserPlus },
  { id: 'consent', title: 'Consent', icon: FileWarning },
  { id: 'kyc', title: 'Verify', icon: ShieldCheck },
  { id: 'herd', title: 'Herd', icon: MapPin },
  { id: 'quote', title: 'Quote', icon: Calculator },
  { id: 'purchase', title: 'Purchase', icon: FileCheck },
] as const;

type StepId = (typeof STEPS)[number]['id'];

/** Steps are addressed by name so inserting one cannot mis-target a transition. */
function stepIndex(id: StepId): number {
  return STEPS.findIndex((step) => step.id === id);
}

function stepTitle(id: StepId): string {
  return STEPS[stepIndex(id)]?.title ?? id;
}

function hasErrors(errors: object): boolean {
  return Object.keys(errors).length > 0;
}

export function LivestockOnboardingWizard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Wizard state
  const {
    currentStep, visitedSteps, submitBlocked, setCurrentStep, showSubmitBlocked, clearSubmitBlocked,
  } = useStepProgress();
  // One request at a time from the click that starts it; every mutation releases on settle.
  const flight = useSingleFlight();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [herd, setHerd] = useState<Herd | null>(null);
  const [quote, setQuote] = useState<LivestockPolicyQuote | null>(null);
  // The season and peril `quote` was calculated from. Purchase sends these, not the live form.
  const [quotedValues, setQuotedValues] = useState<LivestockPolicyConfigData | null>(null);
  const [policy, setPolicy] = useState<Policy | null>(null);

  // The organization's market: its currency, its phone format and what its administrative
  // divisions are called.
  const { market, level1Label, level2Label, mobileMoneyLabel } = useOrgMarket();
  const formatMoney = makeFormatMoney(market);
  const samples = marketSamples(market);

  // The market's LIVESTOCK line: which species may be insured here, with their TLU factors.
  const catalogue = useCatalogue();
  const catalogueMarket = catalogue.market;
  const countryName = catalogueMarket?.countryName ?? market?.countryName ?? 'your market';

  // ── Queries ──────────────────────────────────────────────

  /**
   * The ORGANIZATION'S market's units only. This used to fetch every active unit and offer an
   * "All countries" filter, which let a herd be attached to a unit in a market the organization
   * does not operate in. Not fetched until the market is known, so the list cannot briefly hold
   * another country's units.
   */
  const { data: insuranceUnits } = useQuery({
    queryKey: ['insurance-units', 'active', market?.countryCode ?? null],
    queryFn: () => api.getActiveInsuranceUnits(market?.countryCode),
    select: (res) => res.data,
    enabled: Boolean(market),
  });

  // ── Forms ──────────────────────────────────────────────

  const farmerForm = useForm<PastoralistRegistrationData>({
    // Market-driven: the phone is validated against THIS organization's market and the two
    // administrative-division messages use its own labels. See lib/validations/onboarding.
    resolver: zodResolver(pastoralistRegistrationSchemaFor(market)),
    defaultValues: {
      // Seeded from the market rather than with a Kenyan dialling code. Empty while the market
      // resolves, rather than wrong.
      phoneNumber: '',
      nationalId: '',
      firstName: '',
      lastName: '',
      county: '',
      subCounty: '',
      ward: '',
      village: '',
    },
    mode: 'onChange',
  });

  const herdForm = useForm<HerdRegistrationData>({
    // `null` until the catalogue is known: the schema then accepts no species rather than any.
    resolver: zodResolver(
      herdRegistrationSchemaFor(catalogue.state === 'known' ? catalogue.livestock : null),
    ),
    defaultValues: {
      name: '',
      // No pre-selected species: the default was CATTLE, a value from a global list rather than
      // from this market's catalogue.
      livestockType: '',
      headCount: 1,
      estimatedValue: 15000,
      insuranceUnitId: '',
    },
    mode: 'onChange',
  });

  const quoteForm = useForm<LivestockPolicyConfigData>({
    resolver: zodResolver(livestockPolicyConfigSchema),
    defaultValues: {
      season: 'LRLD',
      coverageType: 'DROUGHT',
    },
    mode: 'onChange',
  });

  /**
   * The quote, while it still prices what the season and peril selects say. Changing either
   * after a quote makes this null: the breakdown goes, and Purchase locks until it is
   * recalculated. Once the policy exists the selects are closed, so the bought quote stands.
   */
  const watchedQuoteValues = useWatch({ control: quoteForm.control });
  const currentQuote = quote && (policy != null || quoteInputsMatch(watchedQuoteValues, quotedValues))
    ? quote
    : null;

  /**
   * What each step's action reads. `livestockActionMissing(step, stepState)` is the one answer
   * to "can this be submitted?" — the submit handlers, the inline notices and the mutation
   * backstops below all ask it.
   */
  const stepState: LivestockStepState = {
    farmer, herd, quote: currentQuote, staleQuote: quote != null && currentQuote == null, policy,
  };
  const missingFor = (id: StepId) => livestockActionMissing(id, stepState);
  /** Backstop inside a mutation: never send a request whose prerequisites are missing. */
  const assertReady = (id: StepId) => {
    const missing = missingFor(id);
    if (missing.length) throw new Error(`${missing[0].label} first`);
  };

  // ── Mutations ──────────────────────────────────────────

  const registerMutation = useMutation({
    mutationFn: (data: PastoralistRegistrationData) => {
      // The register step closes once a pastoralist exists; this is the backstop.
      if (farmer) throw new Error('This pastoralist is already registered');
      return api.registerFarmer({
        ...data,
        subCounty: data.subCounty || undefined,
        ward: data.ward || undefined,
        village: data.village || undefined,
      });
    },
    onSuccess: (result) => {
      setFarmer(result);
      setCurrentStep(stepIndex('consent'));
      notifySuccess('Pastoralist registered', `${result.firstName} ${result.lastName} has been registered.`);
    },
    onError: (error) => {
      notifyError(error, "Couldn't register the pastoralist.");
    },
    onSettled: flight.release,
  });

  const kycMutation = useMutation({
    mutationFn: () => {
      assertReady('kyc');
      if (!farmer) throw new Error('No pastoralist registered');
      return api.fieldVerifyKyc(farmer.id);
    },
    onSuccess: () => {
      if (farmer) setFarmer({ ...farmer, kycStatus: 'APPROVED' });
      setCurrentStep(stepIndex('herd'));
      notifySuccess('KYC recorded', 'Your organization recorded this pastoralist\'s KYC check.');
    },
    onError: (error) => {
      notifyError(error, "Couldn't verify the pastoralist's identity.");
    },
    onSettled: flight.release,
  });

  const createHerdMutation = useMutation({
    mutationFn: (data: HerdRegistrationData) => {
      // The submit handler checks these first and says what is missing; this is the backstop.
      assertReady('herd');
      if (!farmer) throw new Error('No pastoralist registered');
      if (herd) throw new Error('This herd is already registered');
      return api.createHerd({
        farmerId: farmer.id,
        name: data.name,
        livestockType: data.livestockType,
        headCount: data.headCount,
        estimatedValue: data.estimatedValue,
        insuranceUnitId: data.insuranceUnitId,
      });
    },
    onSuccess: (result) => {
      setHerd(result);
      setCurrentStep(stepIndex('quote'));
      notifySuccess('Herd registered', `"${result.name}" has been registered.`);
    },
    onError: (error) => {
      notifyError(error, "Couldn't register the herd.");
    },
    onSettled: flight.release,
  });

  const quoteMutation = useMutation({
    mutationFn: (data: LivestockPolicyConfigData) => {
      assertReady('quote');
      if (!farmer || !herd) throw new Error('Missing pastoralist or herd data');
      return api.getPolicyQuote({
        farmerId: farmer.id,
        herdId: herd.id,
        productType: 'LIVESTOCK',
        // Pass dummy sumInsured and duration as the backend ignores it for livestock and computes from TLU
        sumInsured: herd.headCount * Number(herd.estimatedValue),
        durationDays: 180, 
        coverageType: data.coverageType as CoverageType,
        season: data.season as IBLISeason,
      }) as unknown as Promise<LivestockPolicyQuote>;
    },
    onSuccess: (result, data) => {
      setQuote(result);
      setQuotedValues(data);
    },
    onError: (error) => {
      notifyError(error, "Couldn't get a premium quote.");
    },
    onSettled: flight.release,
  });

  const purchaseMutation = useMutation({
    mutationFn: () => {
      if (policy) throw new Error('This policy has already been purchased');
      assertReady('purchase');
      if (!farmer || !herd) throw new Error('Missing data');
      // Buy exactly what was quoted. Selects changed since the quote leave `currentQuote` null,
      // and the purchase click asks for a new quote; this is the backstop.
      const values = quotedValues;
      if (!currentQuote || !values) throw new Error('Calculate the premium for these values first');
      return api.purchasePolicy({
        farmerId: farmer.id,
        herdId: herd.id,
        productType: 'LIVESTOCK',
        sumInsured: currentQuote.sumInsured,
        durationDays: 180,
        coverageType: values.coverageType as CoverageType,
        season: values.season as IBLISeason,
      });
    },
    onSuccess: (result) => {
      // `paymentInstructions` on the purchase response is ignored. MicroCrop does not collect
      // farmer premiums (blueprint §4.1); the partner collects in local currency through its
      // own channel, off-platform. Purchase is the last step of onboarding.
      setPolicy(result.policy);
      notifySuccess('Policy created', `Policy ${result.policy.policyNumber} has been created.`);
    },
    onError: (error) => {
      notifyError(error, "Couldn't create the policy.");
    },
    onSettled: flight.release,
  });


  // ── Unsaved changes warning ────────────────────────────

  const hasData = !!farmer || !!herd;
  useEffect(() => {
    if (!hasData || policy != null) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasData, policy]);

  // ── Stepper ────────────────────────────────────────────

  /**
   * Once the policy exists, nothing before it may be submitted again: a second POST would
   * register a second pastoralist, herd or policy. Those steps render their saved values
   * read-only. The same holds for any record already saved — the wizard has no edit path, so
   * revisiting the register or herd step shows the saved record instead of a form that would
   * POST again.
   */
  const purchased = policy != null;
  const busy = registerMutation.isPending || kycMutation.isPending || createHerdMutation.isPending
    || quoteMutation.isPending || purchaseMutation.isPending;

  const doneState = stepState;
  const visited = (id: StepId) => visitedSteps.includes(stepIndex(id));

  /** In-step navigation. Like the stepper, it waits while a request is in flight. */
  const goTo = (id: StepId) => {
    if (!busy) setCurrentStep(stepIndex(id));
  };

  /**
   * Start a step's action only when nothing it needs is missing; otherwise make no request and
   * say what is missing instead. `start` runs at most once until its mutation settles.
   */
  const submitIfReady = (id: StepId, start: () => void) => {
    if (missingFor(id).length) {
      showSubmitBlocked();
      return;
    }
    clearSubmitBlocked();
    flight.run(start);
  };

  /** The refusal shown on the current step after a submit with gaps, read live. */
  const renderSubmitBlocked = (id: StepId, action: string, fieldsIncomplete = false) => (
    submitBlocked && STEPS[currentStep]?.id === id ? (
      <MissingPrerequisites
        action={action}
        missing={missingFor(id)}
        fieldsIncomplete={fieldsIncomplete}
        stepTitle={stepTitle}
        onGoTo={goTo}
      />
    ) : null
  );

  /** Shown on arrival at a step that has nothing meaningful to show without earlier data. */
  const renderMissingNotice = (id: StepId, action: string) => (
    <MissingPrerequisites
      variant="notice"
      action={action}
      missing={missingFor(id)}
      stepTitle={stepTitle}
      onGoTo={goTo}
    />
  );

  const renderStepper = () => (
    <OnboardingStepper
      steps={STEPS}
      currentIndex={currentStep}
      busy={busy}
      isComplete={(id) => livestockStepDone(id, doneState, visited)}
      onSelect={setCurrentStep}
      className="overflow-x-auto pb-4"
      listClassName="min-w-[600px]"
    />
  );

  // ══════════════════════════════════════════════════════
  // STEP RENDERERS
  // ══════════════════════════════════════════════════════

  // ── Step: Register Pastoralist ──────────────────────────

  const renderRegisterStep = () => (farmer ? renderSavedFarmer() : renderRegisterForm());

  /** The register step once the pastoralist exists: re-submitting would register them twice. */
  const renderSavedFarmer = () => (
    <Card>
      <CardHeader>
        <CardTitle>Pastoralist Registered</CardTitle>
        <CardDescription>The details saved for this pastoralist</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {farmer && (
          <dl className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-4 text-sm">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{farmer.firstName} {farmer.lastName}</dd>
            <dt className="text-muted-foreground">ID Number</dt>
            <dd className="font-medium">{farmer.nationalId}</dd>
            <dt className="text-muted-foreground">Phone</dt>
            <dd className="font-medium">{farmer.phoneNumber}</dd>
            <dt className="text-muted-foreground">{level1Label}</dt>
            <dd className="font-medium">{farmer.county}</dd>
          </dl>
        )}
        <SavedRecordNote>
          This pastoralist is already registered, so the form is closed. Correct their details from
          the farmer&apos;s page — registering again here would create a second record.
        </SavedRecordNote>
        <Button className="w-full" onClick={() => goTo('consent')}>
          Continue
        </Button>
      </CardContent>
    </Card>
  );

  const renderRegisterForm = () => (
    <Card>
      <CardHeader>
        <CardTitle>Register Pastoralist</CardTitle>
        <CardDescription>Enter the pastoralist&apos;s details to create their account</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...farmerForm}>
          <form
            onSubmit={farmerForm.handleSubmit(
              (data) => submitIfReady('register', () => registerMutation.mutate(data)),
              showSubmitBlocked,
            )}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={farmerForm.control} name="firstName" render={({ field }) => (
                <FormItem>
                  <FormLabel>First Name <span className="text-destructive">*</span></FormLabel>
                  <FormControl><Input placeholder="Jane" autoComplete="off" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={farmerForm.control} name="lastName" render={({ field }) => (
                <FormItem>
                  <FormLabel>Last Name <span className="text-destructive">*</span></FormLabel>
                  <FormControl><Input placeholder={samples?.lastName ?? ''} autoComplete="off" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <FormField control={farmerForm.control} name="phoneNumber" render={({ field }) => (
              <FormItem>
                <FormLabel>Phone Number <span className="text-destructive">*</span></FormLabel>
                <FormControl>
                  <Input placeholder={market?.phoneExample ?? ''} autoComplete="off" {...field} />
                </FormControl>
                <FormDescription>{phoneHint(market)}</FormDescription>
                <FormMessage />
              </FormItem>
            )} />

            <FormField control={farmerForm.control} name="nationalId" render={({ field }) => (
              <FormItem>
                <FormLabel>National ID <span className="text-destructive">*</span></FormLabel>
                <FormControl><Input placeholder="30000001" autoComplete="off" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={farmerForm.control} name="county" render={({ field }) => (
                <FormItem>
                  <FormLabel>{level1Label} <span className="text-destructive">*</span></FormLabel>
                  <FormControl><Input placeholder={samples?.pastoralLevel1 ?? ''} autoComplete="off" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={farmerForm.control} name="subCounty" render={({ field }) => (
                <FormItem>
                  <FormLabel>{level2Label} <span className="text-destructive">*</span></FormLabel>
                  <FormControl><Input placeholder={samples?.pastoralLevel2 ?? ''} autoComplete="off" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            {renderSubmitBlocked('register', 'register the pastoralist', hasErrors(farmerForm.formState.errors))}
            <Button type="submit" className="w-full" disabled={registerMutation.isPending}>
              {registerMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Register Pastoralist
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );

  // ── Step: Consent ───────────────────────────────────────

  /**
   * Non-blocking, for the same two reasons as the crop wizard: the backend reports
   * `enforcedOnPurchase: false`, and it refuses to capture against the unapproved
   * placeholder documents in production. See OnboardingWizard's consent step.
   */
  const renderConsentStep = () => (
    <Card>
      <CardHeader>
        <CardTitle>Record Consent</CardTitle>
        <CardDescription>
          Record what this pastoralist has agreed to, and how that agreement was captured
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {farmer ? (
          <FarmerConsentPanel farmerId={farmer.id} />
        ) : (
          renderMissingNotice('consent', 'record consent')
        )}

        <div className="space-y-2">
          <Button className="w-full" onClick={() => goTo('kyc')}>
            Continue
          </Button>
          <p className="text-xs text-muted-foreground text-center">
            Consent is not enforced on purchase, so onboarding continues either way.
            Whatever is recorded here stays on the pastoralist&apos;s record.
          </p>
        </div>
      </CardContent>
    </Card>
  );

  // ── Step: KYC Verification ──────────────────────────────

  const renderKycStep = () => (
    <Card>
      <CardHeader>
        <CardTitle>Verify Identity (KYC)</CardTitle>
        <CardDescription>Verify the pastoralist&apos;s physical identification documents</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {farmer && (
          <div className="rounded-lg bg-muted p-4">
            <h3 className="font-medium">Pastoralist Details</h3>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="font-medium">{farmer.firstName} {farmer.lastName}</dd>
              <dt className="text-muted-foreground">ID Number</dt>
              <dd className="font-medium">{farmer.nationalId}</dd>
              <dt className="text-muted-foreground">Phone</dt>
              <dd className="font-medium">{farmer.phoneNumber}</dd>
              <dt className="text-muted-foreground">Location</dt>
              <dd className="font-medium">{farmer.county}</dd>
            </dl>
          </div>
        )}

        {farmer?.kycStatus === 'APPROVED' ? (
          <>
            <SavedRecordNote>Your organization recorded a KYC check for this pastoralist.</SavedRecordNote>
            <div className="flex gap-4">
              <Button variant="outline" className="flex-1" onClick={() => goTo('consent')}>Back</Button>
              <Button className="flex-1" onClick={() => goTo('herd')}>Continue</Button>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-lg border border-warning/50 bg-warning/10 p-4 text-warning">
              <div className="flex items-center gap-2 font-medium">
                <ShieldCheck className="h-5 w-5" /> Physical Verification Required
              </div>
              <p className="mt-1 text-sm">
                By proceeding, you confirm that you have physically verified the pastoralist&apos;s original national ID card and that the details match.
              </p>
            </div>

            {renderSubmitBlocked('kyc', "verify the pastoralist's identity")}
            <div className="flex gap-4">
              <Button variant="outline" className="flex-1" onClick={() => goTo('consent')}>Back</Button>
              <Button
                className="flex-1"
                onClick={() => submitIfReady('kyc', () => kycMutation.mutate())}
                disabled={kycMutation.isPending}
              >
                {kycMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Approve & Continue
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );

  // ── Step: Register Herd ─────────────────────────────────

  /** The herd step once the herd exists: re-submitting would register a second herd. */
  const renderSavedHerd = (saved: Herd) => (
    <Card>
      <CardHeader>
        <CardTitle>Herd Registered</CardTitle>
        <CardDescription>The details saved for this herd</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-4 text-sm">
          <dt className="text-muted-foreground">Herd</dt>
          <dd className="font-medium">{saved.name}</dd>
          <dt className="text-muted-foreground">Animals</dt>
          <dd className="font-medium">{saved.headCount} × {productLabel(catalogueMarket, 'LIVESTOCK', saved.livestockType)}</dd>
          <dt className="text-muted-foreground">Value per head</dt>
          <dd className="font-medium">{formatMoney(saved.estimatedValue)}</dd>
        </dl>
        <SavedRecordNote>
          This herd is already registered, so the form is closed. Registering it again here would
          create a second herd.
        </SavedRecordNote>
        <Button className="w-full" onClick={() => goTo('quote')}>
          Continue
        </Button>
      </CardContent>
    </Card>
  );

  const renderHerdStep = () => {
    if (herd) return renderSavedHerd(herd);
    const headCount = herdForm.watch('headCount');
    const livestockType = herdForm.watch('livestockType');
    const estimatedValue = herdForm.watch('estimatedValue');
    
    // TLU from the catalogue's factor for the chosen species. Null (rendered as a dash) until a
    // species is chosen — never a zero that reads as a worthless herd.
    const selectedItem = findCatalogueItem(catalogueMarket, 'LIVESTOCK', livestockType);
    const tlu = tluFor(selectedItem, headCount);
    const totalValue = headCount * estimatedValue;
    const visibleUnits = insuranceUnits ?? [];

    return (
      <Card>
        <CardHeader>
          <CardTitle>Register Herd</CardTitle>
          <CardDescription>Register the livestock to be insured</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...herdForm}>
            <form
              onSubmit={herdForm.handleSubmit(
                (data) => submitIfReady('herd', () => createHerdMutation.mutate(data)),
                showSubmitBlocked,
              )}
              className="space-y-4"
            >
              <FormField control={herdForm.control} name="name" render={({ field }) => (
                <FormItem>
                  <FormLabel>Herd Name/Identifier <span className="text-destructive">*</span></FormLabel>
                  <FormControl><Input placeholder="Main cattle herd" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={herdForm.control} name="insuranceUnitId" render={({ field }) => (
                <FormItem>
                  <FormLabel>Coverage Region (Insurance Unit) <span className="text-destructive">*</span></FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select region" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {visibleUnits.map((unit) => (
                        <SelectItem key={unit.id} value={unit.id}>
                          {unit.county} {unit.subCounty ? ` - ${unit.subCounty}` : ''} ({unit.unitCode})
                        </SelectItem>
                      ))}
                      {!visibleUnits.length && (
                        <SelectItem value="none" disabled>No active insurance units found</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    Livestock insurance covers forage failure across a whole insurance unit, not an individual herd.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )} />

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={herdForm.control} name="livestockType" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Livestock Type <span className="text-destructive">*</span></FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                      disabled={catalogue.state !== 'known'}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={catalogue.state === 'loading' ? 'Loading types…' : 'Select type'}
                          />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <CatalogueSelectItems
                          items={catalogue.livestock}
                          countryName={countryName}
                          emptyMessage={`No livestock is offered in ${countryName}`}
                        />
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />

                <FormField control={herdForm.control} name="headCount" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Number of Animals <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <Input type="number" min={1} {...field} onChange={e => field.onChange(parseInt(e.target.value) || 0)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              {catalogue.state === 'unknown' && <CatalogueUnknownNote onRetry={catalogue.refetch} />}
              <CatalogueItemDetails item={selectedItem} countryName={countryName} />

              <FormField control={herdForm.control} name="estimatedValue" render={({ field }) => (
                <FormItem>
                  <FormLabel>Estimated value per head{market ? ` in ${market.currency}` : ''} <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Input type="number" min={100} {...field} onChange={e => field.onChange(parseInt(e.target.value) || 0)} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <div className="rounded-lg bg-muted/50 p-4 border grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="text-sm text-muted-foreground">Calculated TLU</div>
                  <div className="text-2xl font-bold">{tlu == null ? '—' : tlu.toFixed(2)}</div>
                  <div className="text-xs text-muted-foreground">Tropical Livestock Units</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Total Herd Value</div>
                  <div className="text-2xl font-bold">{formatMoney(totalValue)}</div>
                </div>
              </div>

              {renderSubmitBlocked('herd', 'register the herd', hasErrors(herdForm.formState.errors))}
              <Button type="submit" className="w-full" disabled={createHerdMutation.isPending}>
                {createHerdMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Register Herd
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    );
  };

  // ── Step: Get Quote ─────────────────────────────────────

  /** Why this herd's species cannot be quoted, or null. See the crop wizard's plotCropReason. */
  const herdReason = notSellableReason(catalogueMarket, 'LIVESTOCK', herd?.livestockType);
  const herdItem = findCatalogueItem(catalogueMarket, 'LIVESTOCK', herd?.livestockType);

  const renderQuoteStep = () => {
    if (purchased) return renderPurchasedQuote();
    // Determine the current season dynamically
    const currentMonth = new Date().getMonth() + 1; // 1-12
    const suggestedSeason = (currentMonth >= 3 && currentMonth <= 9) ? 'LRLD' : 'SRSD';

    return (
      <Card>
        <CardHeader>
          <CardTitle>Policy Quote</CardTitle>
          <CardDescription>Configure livestock IBLI coverage</CardDescription>
        </CardHeader>
        <CardContent>
          {herdReason && (
            <div role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-200">
              {herdReason}
            </div>
          )}
          <CatalogueItemDetails item={herdItem} countryName={countryName} className="mb-4" />
          <Form {...quoteForm}>
            <form
              onSubmit={quoteForm.handleSubmit(
                (data) => submitIfReady('quote', () => quoteMutation.mutate(data)),
                showSubmitBlocked,
              )}
              className="space-y-6"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={quoteForm.control} name="season" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Insurance Season</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value || suggestedSeason}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select season" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="LRLD">LRLD (Long Rains Long Dry)</SelectItem>
                        <SelectItem value="SRSD">SRSD (Short Rains Short Dry)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormDescription>Livestock policies cover a specific season.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />

                <FormField control={quoteForm.control} name="coverageType" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Coverage Peril</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select coverage" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="DROUGHT">Drought / Forage Failure (IBLI)</SelectItem>
                        <SelectItem value="COMPREHENSIVE">Comprehensive</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              {renderSubmitBlocked('quote', 'get a quote', hasErrors(quoteForm.formState.errors))}
              {!currentQuote ? (
                <Button type="submit" className="w-full" disabled={quoteMutation.isPending || Boolean(herdReason)}>
                  {quoteMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Calculate Premium
                </Button>
              ) : (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
                  <div className="rounded-lg border bg-card text-card-foreground shadow-sm">
                    <div className="p-6">
                      <h3 className="text-lg font-semibold mb-4">Premium Breakdown</h3>
                      <div className="space-y-3">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Tropical Livestock Units (TLU)</span>
                          <span className="font-medium">{Number(currentQuote.tluCount).toFixed(2)} TLU</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Premium Rate (per TLU)</span>
                          <span className="font-medium">{formatMoney(currentQuote.premiumPerTLU)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Base Premium</span>
                          <span className="font-medium">{formatMoney(currentQuote.premium)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Platform Fee</span>
                          <span className="font-medium">{formatMoney(currentQuote.platformFee)}</span>
                        </div>
                        <div className="my-2 h-px bg-border" />
                        <div className="flex justify-between text-base font-bold">
                          <span>Total Amount Due</span>
                          <span className="text-primary">{formatMoney(currentQuote.totalCost)}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <Button variant="outline" className="flex-1" onClick={() => { setQuote(null); setQuotedValues(null); }} type="button">
                      Recalculate
                    </Button>
                    <Button className="flex-1" onClick={() => goTo('purchase')} type="button" disabled={Boolean(herdReason)}>
                      Proceed to Purchase
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </Form>
        </CardContent>
      </Card>
    );
  };

  /**
   * The quote step once the policy is bought: Recalculate would clear the quote the purchase
   * was made on, and the season and peril selects feed the purchase summary.
   */
  const renderPurchasedQuote = () => {
    const values = quotedValues ?? quoteForm.getValues();
    return (
      <Card>
        <CardHeader>
          <CardTitle>Policy Quote</CardTitle>
          <CardDescription>The coverage the policy was created with</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border p-4 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Season</span><span>{values.season}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Coverage</span><span>{values.coverageType}</span></div>
            {quote && (
              <div className="flex justify-between border-t pt-2 font-bold">
                <span>Total Amount Due</span>
                <span>{formatMoney(quote.totalCost)}</span>
              </div>
            )}
          </div>
          <SavedRecordNote>The policy has been created, so this quote can no longer be changed.</SavedRecordNote>
          <Button className="w-full" onClick={() => goTo('purchase')}>
            Continue
          </Button>
        </CardContent>
      </Card>
    );
  };

  // ── Step: Purchase Policy ───────────────────────────────

  const renderPurchaseStep = () => {
    // Rendered even with gaps: the summary shows what exists, and Create Policy says what is missing.
    const season = (quotedValues ?? quoteForm.getValues()).season;
    
    return (
      <Card>
        <CardHeader>
          <CardTitle>Confirm Purchase</CardTitle>
          <CardDescription>Review policy details before final purchase</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="rounded-lg bg-muted p-4 space-y-4">
            <div>
              <h4 className="text-sm font-medium text-muted-foreground mb-1">Policyholder</h4>
              <p className="font-medium">
                {farmer ? `${farmer.firstName} ${farmer.lastName} (${farmer.phoneNumber})` : '—'}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h4 className="text-sm font-medium text-muted-foreground mb-1">Herd</h4>
                <p className="font-medium">{herd?.name ?? '—'}</p>
                {herd && (
                  <p className="flex flex-wrap items-center gap-1 text-sm">
                    {herd.headCount} × {productLabel(catalogueMarket, 'LIVESTOCK', herd.livestockType)}
                    <CatalogueStatusBadge status={herdItem?.status} />
                  </p>
                )}
              </div>
              <div>
                <h4 className="text-sm font-medium text-muted-foreground mb-1">Coverage</h4>
                <p className="font-medium">IBLI {season}</p>
                <p className="text-sm">Unit: {currentQuote?.insuranceUnitCode ?? '—'}</p>
              </div>
            </div>
          </div>

          {policy ? (
            <>
              <SavedRecordNote>
                Policy <span className="font-mono">{policy.policyNumber}</span> has been created.
                Creating it again here would issue a second policy.
              </SavedRecordNote>
              <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground space-y-2">
                <p className="font-medium text-foreground">Collect the premium through your own channel.</p>
                <p>
                  MicroCrop does not collect farmer premiums. Your organisation collects this
                  premium in local currency through the channel it already uses, on its own books.
                  Nothing on this dashboard sends a prompt to the pastoralist&apos;s phone.
                </p>
                <p>
                  The policy exists and is recorded. It becomes active when your organisation
                  confirms the premium was received.
                </p>
              </div>
            </>
          ) : (
            <>
            {renderSubmitBlocked('purchase', 'create the policy')}
            <Button
              className="w-full"
              size="lg"
              onClick={() => submitIfReady('purchase', () => purchaseMutation.mutate())}
              disabled={purchaseMutation.isPending || Boolean(herdReason)}
            >
              {purchaseMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Create Policy
            </Button>
            </>
          )}
        </CardContent>
      </Card>
    );
  };


  // ══════════════════════════════════════════════════════

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight">Livestock Onboarding</h1>
        <p className="text-muted-foreground">Register pastoralists, herds, and issue IBLI policies.</p>
      </div>

      {renderStepper()}

      <div className="mt-8">
        {/* Keyed off the step id, not its ordinal, so a reorder cannot render the
            wrong screen. */}
        {STEPS[currentStep]?.id === 'register' && renderRegisterStep()}
        {STEPS[currentStep]?.id === 'consent' && renderConsentStep()}
        {STEPS[currentStep]?.id === 'kyc' && renderKycStep()}
        {STEPS[currentStep]?.id === 'herd' && renderHerdStep()}
        {STEPS[currentStep]?.id === 'quote' && renderQuoteStep()}
        {STEPS[currentStep]?.id === 'purchase' && renderPurchaseStep()}
      </div>
    </div>
  );
}
