import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { StatCard } from "@/components/dashboard/StatCard";
import { AreaChart } from "@/components/charts/AreaChart";
import { Wallet, FileText, Calculator } from "lucide-react";
import { useOrgMarket } from "@/hooks/useOrgMarket";
import { formatMoneyCompact } from "@/lib/market";
import type { FinancialTimeSeriesPoint } from "@/types";

/**
 * WHAT THIS PAGE MAY AND MAY NOT SAY.
 *
 * MicroCrop does not collect farmer premiums, does not originate farmer payouts, holds no
 * insurer reserve and takes no custody of funds (blueprint §4.1). So this page cannot report
 * cash: it has never seen any.
 *
 * What it CAN report is the book MicroCrop records — WRITTEN PREMIUM, the premium quoted and
 * frozen onto each policy at sale. That is a real figure about the cover sold, and the partner
 * collects it through its own channel on its own books.
 *
 * Three tiles are gone, and none of them was imprecise — each was a claim the platform cannot
 * support:
 *
 *   Total Payouts — MicroCrop originates none. On the only sellable tier the partner pays the
 *     farmer off-platform, and production has never held a payout. The figure was structurally
 *     zero and read as "nothing has been claimed".
 *   Total Fees — platform fee is deducted from a premium MicroCrop never receives.
 *   Loss Ratio — payouts over premiums, i.e. a ratio of two numbers this page may not state.
 *     It was also computed across currencies (USDC payouts over local-currency premiums), which
 *     is why a book that had paid out everything reported about 1%.
 *
 * The premiums-vs-payouts chart goes for the same reason: one of its two series can only ever
 * be a flat zero, and a flat zero beside a rising line is a claim about loss experience.
 *
 * Blueprint §7.1 asks the partner dashboard for "portfolio exposure by crop, region and season".
 * That is the figure that belongs here and the API does not expose it yet — the financials
 * endpoint returns totals, not a breakdown. Written premium is what can be shown truthfully
 * today; the exposure breakdown is left as a gap rather than approximated from premium.
 */

/** Prisma Decimals arrive as strings. Anything unparseable contributes 0 rather than NaN. */
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * The server buckets DailyOrganizationStats and keeps the DB column names. Only the premium
 * series is plotted; `payoutsAmount` is deliberately not read.
 */
const toChartSeries = (rows: FinancialTimeSeriesPoint[] | undefined) =>
  (rows ?? []).map((r) => ({
    date: typeof r.date === "string" ? r.date.slice(0, 10) : r.date,
    premiums: num(r.premiumsCollected),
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
  const policyCount = period?.policyCount ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Financials</h1>
        <p className="text-muted-foreground">
          Cover written through MicroCrop — last 30 days. Premiums are collected by your
          organisation through its own channel; MicroCrop does not hold or move funds.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title="Written Premium"
          value={formatCurrency(period?.premiums ?? 0)}
          subtitle="Quoted and frozen at sale"
          icon={Wallet}
        />
        <StatCard
          title="Policies Written"
          value={policyCount}
          subtitle={policyCount === 1 ? "policy in this period" : "policies in this period"}
          icon={FileText}
        />
        <StatCard
          title="Average Premium"
          value={formatCurrency(period?.avgPremium ?? 0)}
          icon={Calculator}
        />
      </div>
      <AreaChart
        data={chartData}
        xKey="date"
        yKeys={[{ key: "premiums", name: "Written premium", color: "hsl(var(--chart-1))" }]}
        title="Written premium"
        formatYAxis={(v) => formatCurrency(v)}
        height={300}
      />
    </div>
  );
}
