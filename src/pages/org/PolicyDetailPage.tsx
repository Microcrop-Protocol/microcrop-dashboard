import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge, getStatusVariant } from "@/components/ui/status-badge";
import { ArrowLeft, Loader2 } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { isSimulatedPayout, isSimulatedPolicy } from "@/lib/simulated";
import { SimulatedBadge, SimulatedBanner } from "@/components/ui/simulated-badge";
import { SettlementFactBadge } from "@/components/determinations/FactBadges";
import { formatOwed } from "@/lib/determinations";
import { useOrgMarket } from "@/hooks/useOrgMarket";
import { formatMoney } from "@/lib/market";
import { useCatalogue } from "@/hooks/useCatalogue";
import { policyCropCode, policyCropLabel, soldUnderLabel } from "@/lib/catalogue";

export default function PolicyDetailPage() {
  const { policyId } = useParams();
  const { user } = useAuthStore();
  const orgId = user?.organizationId || "";
  // This organization's own currency; null until it resolves, and formatMoney then renders the
  // amount with no currency token rather than guessing at KES.
  const { market } = useOrgMarket();
  const { market: catalogue } = useCatalogue();

  const { data: policy, isLoading: policyLoading } = useQuery({
    queryKey: ["policy", policyId],
    queryFn: () => api.getPolicy(policyId!),
    enabled: !!policyId,
  });

  const { data: determinationsData } = useQuery({
    queryKey: ["determinations", "policy", policyId],
    queryFn: () => api.getDeterminations({ policyId }),
    enabled: !!orgId,
  });

  const { data: damageData } = useQuery({
    queryKey: ["damage"],
    queryFn: () => api.getDamageAssessments(),
  });

  if (policyLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!policy) return <div className="p-8 text-center">Policy not found</div>;

  const policyDeterminations = determinationsData?.data ?? [];
  const policyDamage = damageData?.data?.filter((d) => d.policyId === policyId) ?? [];
  const simulated = isSimulatedPolicy(policy);

  return (
    <div className="space-y-6">
      {/* Mirrors the FarmerDetailPage header: wrap below sm, never squeeze the back
          button, and let a long policy number break instead of pushing the badge off. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Button variant="ghost" size="icon" className="shrink-0" asChild>
          <Link to="/org/policies"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold break-words">{policy.policyNumber}</h1>
          <p className="text-muted-foreground">
            {policy.farmerName} • {policy.plotName}
            {/* The plot's crop, from the payload's `plot.cropType`, labelled or as its raw code. */}
            {policyCropCode(policy) ? ` • ${policyCropLabel(catalogue, policy)}` : ""}
          </p>
          {/* Frozen at purchase: what this policy was sold as, whatever the crop's status today. */}
          {soldUnderLabel(policy.catalogueStatus) && (
            <p className="text-sm text-muted-foreground">Sold as: {soldUnderLabel(policy.catalogueStatus)}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {simulated && <SimulatedBadge />}
          <StatusBadge variant={getStatusVariant(policy.status)}>{policy.status}</StatusBadge>
        </div>
      </div>

      {simulated && (
        <SimulatedBanner>
          This policy was activated by a test. No premium was collected, no farmer is covered by
          it, and it does not exist on the blockchain — the status above is the test&apos;s result,
          not a real sale. Do not include it in any report of policies sold or cover in force.
        </SimulatedBanner>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Sum Insured</p>
            <p className="text-2xl font-bold">{formatMoney(policy.sumInsured ?? 0, market)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Coverage</p>
            <p className="text-2xl font-bold">{policy.coverageType}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Expires</p>
            <p className="text-2xl font-bold">
              {formatDate(policy.endDate)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Damage Assessments</CardTitle></CardHeader>
          <CardContent>
            {policyDamage.length === 0 ? (
              <p className="text-muted-foreground">No assessments yet</p>
            ) : (
              policyDamage.map((d) => (
                <div key={d.id} className="border-b py-2 last:border-0">
                  <p>Combined: {(Number(d.combinedDamage) * 100).toFixed(0)}%</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
        {/*
          * DETERMINATIONS, not payouts. This card listed Payout rows with their amounts and
          * statuses — MicroCrop originates no farmer payout (blueprint §4.1), so the list was
          * structurally empty and "No payouts yet" read as "nothing has been determined".
          *
          * What a partner needs here is §7.1's question: which determinations exist for this
          * policy, and what each one says. The amount shown is what the determination
          * establishes as OWED — an obligation recorded, not funds reserved and not a payment
          * made (§7.4). Settling the farmer is the partner's own obligation.
          */}
        <Card>
          <CardHeader><CardTitle className="text-base">Determinations</CardTitle></CardHeader>
          <CardContent>
            {policyDeterminations.length === 0 ? (
              <p className="text-muted-foreground">No determination for this policy yet</p>
            ) : (
              policyDeterminations.map((d) => (
                <Link
                  key={d.id}
                  to={`/org/determinations/${d.id}`}
                  className="flex items-center justify-between gap-2 border-b py-2 last:border-0 hover:bg-muted/50"
                >
                  <span>{formatOwed(d.settlement)}</span>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <SettlementFactBadge status={d.settlement.status} />
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
