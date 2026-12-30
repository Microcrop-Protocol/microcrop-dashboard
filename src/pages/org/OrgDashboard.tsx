import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useOrgMarket } from "@/hooks/useOrgMarket";
import { formatMoneyCompact } from "@/lib/market";
import { useAuthStore } from "@/stores/authStore";
import { StatCard } from "@/components/dashboard/StatCard";
import { ActivityFeed } from "@/components/dashboard/ActivityFeed";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, FileText, DollarSign, Wallet, TrendingUp, ShieldAlert, Clock, ArrowRight } from "lucide-react";
import { isBaseSettlementEnabled } from "@/lib/explorer";
import { statCount, statMoney } from "@/lib/org-stats";
import { Button } from "@/components/ui/button";

export default function OrgDashboard() {
  const { user } = useAuthStore();
  const orgId = user?.organizationId || "";

  const { data: stats } = useQuery({
    queryKey: ["orgStats"],
    queryFn: () => api.getOrgDashboardStats(),
  });

  const { data: activities } = useQuery({
    queryKey: ["orgActivities", orgId],
    queryFn: () => api.getActivities(orgId),
    enabled: !!orgId,
  });

  const { data: kyb } = useQuery({
    queryKey: ["my-kyb"],
    queryFn: () => api.getMyKyb(),
  });

  // This organization's own currency. `market` is null while the org resolves or if its country
  // is unrecognised, and the market formatters then render the number with NO currency token
  // rather than asserting Kenyan shillings — see lib/market.
  const { market } = useOrgMarket();
  const formatCurrency = (value: number) => formatMoneyCompact(value, market);

  /** Absent is not zero, and a numeric string is a number. See lib/org-stats.ts. */
  const money = (value: number | string | null | undefined) => statMoney(value, formatCurrency);
  const count = statCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground">Organization overview and key metrics</p>
        </div>
      </div>

      {kyb && kyb.kybStatus !== "VERIFIED" && (
        <Card className={kyb.kybStatus === "REJECTED" ? "border-destructive" : "border-warning/40"}>
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              {kyb.kybStatus === "PENDING_REVIEW" ? (
                <Clock className="mt-0.5 h-5 w-5 text-muted-foreground" />
              ) : (
                <ShieldAlert className="mt-0.5 h-5 w-5 text-warning" />
              )}
              <div className="text-sm">
                <p className="font-medium">
                  {kyb.kybStatus === "PENDING_REVIEW"
                    ? "KYB under review"
                    : kyb.kybStatus === "REJECTED"
                      ? "KYB needs changes"
                      : "Complete your verification"}
                </p>
                <p className="text-muted-foreground">
                  {kyb.kybStatus === "PENDING_REVIEW"
                    ? "We'll email you once your documents are reviewed. Policy creation unlocks after approval."
                    : "Submit your KYB documents to unlock policy creation."}
                </p>
              </div>
            </div>
            {kyb.kybStatus !== "PENDING_REVIEW" && (
              <Button asChild className="shrink-0">
                <Link to="/org/settings/verification">
                  Complete KYB
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {/*
          * No Loss Ratio tile. `lossRatio` is read as a PERCENT here and as a FRACTION at
          * FinancialsPage.tsx:35 and OrganizationDetailPage.tsx:249, which both multiply by
          * 100 — so one of the three is wrong by a factor of 100 and nothing in the repo
          * settles which. `lib/platform-analytics.ts:26-27` also requires the server to compute
          * the ratio on a USDC basis or send null, and `/dashboard/org/overview` is not
          * confirmed to. Printing either reading on the first page a partner sees is a
          * guess with a decimal point on it. FinancialsPage still shows the figure; this tile
          * comes back when the unit and the basis are confirmed against a live call.
          */}
        {/*
          * No Payouts tile and no Fees tile either, for the same class of reason as the Loss
          * Ratio above. MicroCrop originates no farmer payout (blueprint §4.1), so the figure
          * is structurally zero for every organization — and a zero under the word "Payouts" on
          * the first page a partner sees reads as "nothing has been claimed", which is a
          * statement about loss experience that this platform has not observed. Labelling it
          * "(legacy Base)" did not fix that: it implied a Base history that a new partner has
          * no reason to have. Fees are deducted from a premium MicroCrop never receives.
          *
          * Premium stays, named for what it is: the premium quoted and FROZEN onto each policy
          * at sale. That is a real fact about cover sold. Your organisation collects it.
          */}
        <StatCard title="Total Farmers" value={count(stats?.totalFarmers)} icon={Users} />
        <StatCard title="Active Policies" value={count(stats?.activePolicies)} icon={FileText} />
        <StatCard
          title="Written Premium"
          value={money(stats?.totalPremiums)}
          subtitle="Quoted at sale; collected by you"
          icon={Wallet}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Activity</CardTitle>
        </CardHeader>
        <CardContent>
          <ActivityFeed activities={activities?.data ?? []} maxItems={5} />
        </CardContent>
      </Card>
    </div>
  );
}
