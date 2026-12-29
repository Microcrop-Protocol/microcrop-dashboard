import { StatusBadge } from "@/components/ui/status-badge";
import type { StatusBadgeProps } from "@/components/ui/status-badge";
import type { DeterminationStatus } from "@/types";

// DeterminationStatus -> presentation.
//
// CONFIRMED and UNDERFUNDED are LEGACY BASE states. MicroCrop settled on Base; Base is retired,
// so new cover is not expected to reach either — stated that way rather than as a guarantee,
// because Base is a reversible build-time switch (VITE_BASE_SETTLEMENT_ENABLED) and whether the
// backend can still produce these rows is not knowable from the dashboard. UNDERFUNDED's help text used to promise that the payout
// "settles automatically once the reserve is topped up" — there is no reserve to top up
// (ReservePage: "Depositing capital into a platform-held wallet has been removed") and nothing
// settles automatically, because MicroCrop no longer settles at all.
const META: Record<
  DeterminationStatus,
  { label: string; variant: StatusBadgeProps["variant"]; help: string }
> = {
  RECEIVED: { label: "Received", variant: "pending", help: "Determination received; awaiting on-chain submission." },
  SUBMITTING: { label: "Submitting", variant: "processing", help: "On-chain settlement transaction in flight." },
  CONFIRMED: {
    label: "Confirmed",
    variant: "completed",
    help: "Legacy record: MicroCrop's settlement was confirmed on Base before it was retired. The chain may have been testnet — check the settlement record. This does not verify that the farmer was paid.",
  },
  FAILED: { label: "Failed", variant: "failed", help: "Settlement did not complete. See the failure reason on the determination." },
  UNDERFUNDED: {
    label: "Underfunded",
    variant: "error",
    // NOT "paying the farmer is your organization's obligation": that is true of
    // DETERMINATION_ONLY and was copied here, but UNDERFUNDED rows are legacy Tier 2 cover that
    // MicroCrop sold as settle-on-its-behalf. tier.ts:21 is explicit that a tier change must not
    // retroactively reassign liability for cover already sold, and this dashboard cannot know
    // who owes what on an individual legacy policy.
    help: "Legacy (Base): the platform-held reserve was insufficient before Base was retired. There is no reserve to top up and MicroCrop no longer settles. This record says nothing about whether the farmer was paid.",
  },
  // NEUTRAL, and deliberately not `error` or `failed`. This is the terminal SUCCESS state of
  // the Determination plan: we determined, we signed, and we did not settle because settling is
  // the partner's obligation under the plan it bought. Rendering it in the same red as FAILED or
  // UNDERFUNDED would tell a Tier 1 partner its product is broken on every determination it ever
  // receives. See lib/determinations.ts — the three facts must never collapse into one badge.
  DETERMINATION_ONLY: {
    label: "Determination only",
    variant: "info",
    help: "MicroCrop determined the outcome and did not settle. Under the Determination plan, paying the farmer is your organization's obligation, settled off-platform.",
  },
};

interface DeterminationStatusBadgeProps {
  status: DeterminationStatus;
  className?: string;
}

export function DeterminationStatusBadge({ status, className }: DeterminationStatusBadgeProps) {
  const meta = META[status] ?? { label: status, variant: "default" as const, help: "" };
  return (
    <StatusBadge variant={meta.variant} className={className} title={meta.help}>
      {meta.label}
    </StatusBadge>
  );
}
