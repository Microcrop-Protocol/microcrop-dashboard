import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { StatCard } from "@/components/dashboard/StatCard";
import { AreaChart } from "@/components/charts/AreaChart";
import { Wallet, DollarSign, TrendingDown, Percent } from "lucide-react";
import { useOrgMarket } from "@/hooks/useOrgMarket";
import { formatMoneyCompact } from "@/lib/market";
import type { FinancialTimeSeriesPoint } from "@/types";

/** Prisma Decimals arrive as strings. Anything unparseable contributes 0 rather than NaN. */
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * The server buckets DailyOrganizationStats and keeps the DB column names
 * (premiumsCollected / payoutsAmount). The chart plots `premiums` and `payouts`, so the rename
 * happens here. Before this, the page read `data.timeseries` — lowercase s, a field that does
 * not exist — so the chart was permanently in its empty state even when the series had rows,
 * and fixing only the casing would still have charted nothing, because the keys differ too.
 */
const toChartSeries = (rows: FinancialTimeSeriesPoint[] | undefined) =>
  (rows ?? []).map((r) => ({
    date: typeof r.date === "string" ? r.date.slice(0, 10) : r.date,
    premiums: num(r.premiumsCollected),
    payouts: num(r.payoutsAmount),
  }));

export default function FinancialsPage() {
  // The window is passed EXPLICITLY rather than relying on the server default, because the
  // tiles below name it. '30d' is what the server defaults to, so behaviour is unchanged.
  const { data } = useQuery({
    queryKey: ["financials", "30d"],
    queryFn: () => api.getFinancialSummary({ period: "30d" }),
  });

  // This organization's own currency. `market` is null while the org resolves or if its country
  // is unrecognised, and the market formatters then render the number with NO currency token
  // rather than asserting Kenyan shillings — see lib/market.
  const { market } = useOrgMarket();
  const formatCurrency = (v: number) => formatMoneyCompact(v, market);

  const period = data?.period;
  const chartData = toChartSeries(data?.timeSeries);

  // lossRatio is null when the server has no USDC premium basis to divide by. Rendering 0% there
  // would read as "no losses", which is a claim we cannot support; show the server's reason.
  const lossRatio = period?.lossRatio ?? null;
  const lossRatioValue = lossRatio === null ? "—" : `${(lossRatio * 100).toFixed(0)}%`;
  const lossRatioSubtitle =
    lossRatio === null
      ? period?.lossRatioUnavailableReason ?? "Not available for this period"
      : "USDC payouts over USDC premiums";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Financials</h1>
        <p className="text-muted-foreground">Organization financial overview — last 30 days</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Premiums"
          value={formatCurrency(period?.premiums ?? 0)}
          subtitle={`${period?.policyCount ?? 0} ${period?.policyCount === 1 ? "policy" : "policies"} written`}
          icon={Wallet}
        />
        <StatCard title="Payouts" value={formatCurrency(period?.payouts ?? 0)} subtitle="Completed, in USDC" icon={DollarSign} />
        <StatCard title="Fees" value={formatCurrency(period?.fees ?? 0)} icon={TrendingDown} />
        <StatCard
          title="Loss Ratio"
          value={lossRatioValue}
          subtitle={lossRatioSubtitle}
          icon={Percent}
          className={lossRatio !== null && lossRatio > 0.8 ? "border-error" : ""}
        />
      </div>
      <AreaChart
        data={chartData}
        xKey="date"
        yKeys={[
          { key: "premiums", name: "Premiums", color: "hsl(var(--chart-1))" },
          { key: "payouts", name: "Payouts", color: "hsl(var(--chart-2))" },
        ]}
        title="Premiums vs Payouts"
        formatYAxis={(v) => formatCurrency(v)}
        height={300}
      />
    </div>
  );
}
