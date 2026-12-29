import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import { DataTable } from "@/components/ui/data-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef } from "@tanstack/react-table";
import { Plot } from "@/types";
import { PlotMap } from "@/components/maps/PlotMap";
import { PieChart } from "@/components/charts/PieChart";
import { useCatalogue } from "@/hooks/useCatalogue";
import { productLabel } from "@/lib/catalogue";
import type { CatalogueMarket } from "@/types/catalogue";
import { toArray } from "@/lib/api/envelope";

/**
 * An NDVI cell with no reading. A bare "-" told a partner nothing.
 *
 * This copy previously said a plot "becomes eligible for monitoring once it has a policy that is
 * active with the premium recorded as paid". That was true of the backend at the time and is no
 * longer: `satellite-monitoring.service.js` monitorAllPlots now queues every plot of an active
 * organisation, because observation does not sit on the money path. Saying cover is required
 * would now send a partner to sell a policy to fix something a policy does not fix.
 *
 * Being queued is still NOT sufficient, and the copy must not imply it is. The batch is a cron
 * (every five days), nothing enqueues at onboarding or activation, and on 2026-12-29 production
 * had no NDVI provider credentials at all, so `fetchNDVI` returned null for every plot. The
 * wording therefore declines to promise the outcome and routes a persistently empty cell back
 * to MicroCrop, which is where the remaining causes live.
 */
const NO_READING_REASON =
  'No satellite reading yet. Every plot is queued for monitoring on a schedule — cover is not ' +
  'required, so this does not mean anything is missing from the plot or the policy. Being ' +
  'queued does not guarantee a reading: if a plot stays empty across several cycles, that is a ' +
  'platform issue to raise with MicroCrop, not something you can resolve.';

/** Built per catalogue so the crop column shows the market's label, not the enum value. */
const buildColumns = (catalogue: CatalogueMarket | null): ColumnDef<Plot>[] => [
  { accessorKey: "name", header: "Plot Name" },
  { accessorKey: "farmerName", header: "Farmer" },
  {
    accessorKey: "cropType",
    header: "Crop",
    cell: ({ row }) => productLabel(catalogue, "CROP", row.original.cropType),
  },
  { accessorKey: "acreage", header: "Acreage", cell: ({ row }) => `${row.getValue("acreage")} acres` },
  { accessorKey: "policiesCount", header: "Policies" },
  {
    accessorKey: "latestNdvi",
    header: "NDVI",
    cell: ({ row }) => {
      const ndvi = row.getValue("latestNdvi") as number | null | undefined;
      if (typeof ndvi !== "number") {
        return (
          <span className="text-muted-foreground" title={NO_READING_REASON}>
            {"\u2014"}
          </span>
        );
      }
      return ndvi.toFixed(2);
    },
  },
  // NO "Temp (°C)" COLUMN. `latestTemperature` is flattened from the newest WeatherEvent row,
  // and the only thing in the backend that writes WeatherEvent is scripts/seed-demo-org.js —
  // there is no worker, cron, route or service that creates one. So the column populated in the
  // demo org and was permanently empty for every real organisation. An always-blank column that
  // looks like a missing reading sends a partner looking for a fault that does not exist; it
  // comes back when ground-weather ingestion does.
  {
    id: "weather",
    header: "Weather",
    cell: ({ row }) => (
      <Link
        to={`/org/plots/${row.original.id}/weather`}
        className="text-sm text-primary hover:underline"
      >
        Coverage
      </Link>
    ),
  },
];

export default function PlotsPage() {
  const [selectedPlotId, setSelectedPlotId] = useState<string | undefined>();
  const { user } = useAuthStore();
  const orgId = user?.organizationId || "";
  const { market: catalogue } = useCatalogue();
  const columns = useMemo(() => buildColumns(catalogue), [catalogue]);

  const { data, isLoading } = useQuery({
    queryKey: ["plots", orgId],
    queryFn: () => api.getPlots(orgId),
    enabled: !!orgId,
  });

  const plots = toArray<Plot>(data?.data);

  // Calculate crop distribution
  const cropDistribution = plots.reduce((acc, plot) => {
    const existing = acc.find(c => c.name === plot.cropType);
    if (existing) {
      existing.value += Number(plot.acreage);
      existing.count = (existing.count || 0) + 1;
    } else {
      acc.push({ name: plot.cropType, value: Number(plot.acreage), count: 1 });
    }
    return acc;
  }, [] as { name: string; value: number; count?: number }[]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Plots</h1>
        <p className="text-muted-foreground">View all registered farm plots with interactive map</p>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Registering a plot does not start satellite monitoring. A plot becomes <em>eligible</em>
          once it has a policy that is active with the premium recorded as paid, and readings then
          arrive on a schedule rather than immediately. Eligibility is not a guarantee: if an
          eligible plot stays empty, raise it with MicroCrop rather than changing anything here.
          Ground-weather readings are not collected yet; station coverage for a plot is a live
          lookup, under <strong>Coverage</strong>.
        </p>
      </div>

      {/* Two-panel layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Map Panel */}
        <Card className="lg:row-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Plot Locations</CardTitle>
          </CardHeader>
          <CardContent className="p-0 sm:p-0">
            <div className="h-[300px] p-4 pt-0 sm:h-[400px] md:h-[500px]">
              <PlotMap 
                plots={plots} 
                selectedPlotId={selectedPlotId}
                onPlotSelect={(plot) => setSelectedPlotId(plot.id)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Crop Distribution */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Crop Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            <PieChart 
              data={cropDistribution} 
              height={200}
              colors={['#16a34a', '#22c55e', '#4ade80', '#86efac', '#bbf7d0']}
            />
            <div className="mt-4 space-y-2">
              {cropDistribution.map((crop, i) => (
                <div key={crop.name} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{productLabel(catalogue, "CROP", crop.name)}</span>
                  <span className="font-medium">{crop.count} plots • {crop.value.toFixed(1)} acres</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Data Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">All Plots</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable 
            columns={columns} 
            data={plots} 
            isLoading={isLoading} 
            searchKey="name"
            onRowClick={(row) => setSelectedPlotId(row.id)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
