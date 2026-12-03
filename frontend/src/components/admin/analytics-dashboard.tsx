"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";

type Kpi = { value: number | null; change: number | null };
type ProductMetric = {
  id: string;
  name: string;
  sku: string;
  image: string;
  category: string;
  unitsSold: number;
  revenue: number;
  stock: number;
  views: number;
  sellThroughRate: number;
  daysOfStockRemaining: number | null;
  returnedUnits: number;
  returnRate: number;
};
type CostRecord = {
  id: string;
  orderNumber: string;
  shippingCost: number | null;
  discount: number | null;
  items: { id?: string; name: string; quantity: number; unitCost: number | null }[];
};
type AnalyticsData = {
  kpis: {
    revenue: Kpi;
    netProfit: Kpi & { completeOrders: number; deliveredOrders: number };
    totalOrders: Kpi;
    averageOrderValue: Kpi;
    conversionRate: Kpi;
  };
  series: {
    date: string;
    revenue: number;
    previousRevenue: number;
    orders: number;
    netProfit: number | null;
    averageOrderValue: number;
    conversionRate: number;
    previousConversionRate: number;
  }[];
  revenueBreakdown: {
    categories: { name: string; revenue: number }[];
    paymentMethods: { name: string; revenue: number }[];
    channels: { name: string; sessions: number; conversionRate: number; revenue: number }[];
  };
  regions: { name: string; buyers: number; revenue: number }[];
  customerTypes: {
    firstTime: { customers: number; revenue: number };
    returning: { customers: number; revenue: number };
  };
  customers: { new: number; returning: number; lifetimeValue: number; lifetimeValueCustomers: number };
  products: {
    topSelling: ProductMetric[];
    underperforming: ProductMetric[];
    inventory: ProductMetric[];
    returns: ProductMetric[];
    returnReasons: { reason: string; quantity: number }[];
  };
  funnel: { stage: string; sessions: number; dropOffRate: number }[];
  carts: {
    abandonedCount: number;
    potentialRevenue: number;
    remindersSent: number;
    recovered: number;
    recoveryRate: number;
  };
  costRecords: CostRecord[];
};

type Preset = "today" | "7days" | "30days" | "custom";
type Breakdown = "categories" | "channels" | "paymentMethods";

const dateInput = (date: Date) => date.toISOString().slice(0, 10);
const initialRange = () => {
  const to = new Date();
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - 29);
  return { from: dateInput(from), to: dateInput(to) };
};
const money = (value: number | null) =>
  value === null
    ? "Incomplete"
    : `₦${value.toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
const percent = (value: number) => `${value.toFixed(1)}%`;

function Sparkline({ values }: { values: Array<number | null> }) {
  const normalized = values.map((value) => value ?? 0);
  const max = Math.max(1, ...normalized);
  const min = Math.min(0, ...normalized);
  const points = normalized.map((value, index) => {
    const x = normalized.length <= 1 ? 50 : (index / (normalized.length - 1)) * 100;
    const y = 28 - ((value - min) / Math.max(1, max - min)) * 24;
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg aria-hidden="true" viewBox="0 0 100 32" className="h-9 w-24 overflow-visible text-lagoon">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RevenueChart({
  series,
  compare,
}: {
  series: AnalyticsData["series"];
  compare: boolean;
}) {
  const allValues = compare
    ? [...series.map((entry) => entry.revenue), ...series.map((entry) => entry.previousRevenue)]
    : series.map((entry) => entry.revenue);
  const max = Math.max(1, ...allValues);
  const min = Math.min(0, ...allValues);
  const chartLines = (values: number[]) => {
    return values.map((value, index) => {
      const x = values.length <= 1 ? 5 : 5 + (index / (values.length - 1)) * 90;
      const y = 92 - ((value - min) / Math.max(1, max - min)) * 84;
      return `${x},${y}`;
    }).join(" ");
  };
  const currentPoints = chartLines(series.map((entry) => entry.revenue));
  const previousPoints = chartLines(series.map((entry) => entry.previousRevenue));

  return (
    <div className="mt-4">
      <svg
        role="img"
        aria-label={compare ? "Revenue over time compared with the previous period" : "Revenue over time"}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="h-56 w-full overflow-visible"
      >
        {[20, 40, 60, 80].map((y) => (
          <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="#0f4c5c" strokeOpacity="0.10" strokeDasharray="1 2" />
        ))}
        {compare && <polyline points={previousPoints} fill="none" stroke="#f0aa3c" strokeWidth="1.5" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />}
        <polyline points={currentPoints} fill="none" stroke="#0f4c5c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-2 flex justify-between text-xs text-ink/55">
        <span>{series[0]?.date ?? "No data"}</span>
        <span>{series[series.length - 1]?.date ?? ""}</span>
      </div>
      <div className="mt-3 flex gap-4 text-xs text-ink/70">
        <span className="inline-flex items-center gap-2"><i className="size-2 rounded-full bg-lagoon" />Current period</span>
        {compare && <span className="inline-flex items-center gap-2"><i className="size-2 rounded-full bg-danfo-600" />Previous period</span>}
      </div>
    </div>
  );
}

function KpiCard({
  title,
  metric,
  values,
  format = money,
  note,
}: {
  title: string;
  metric: Kpi;
  values: Array<number | null>;
  format?: (value: number | null) => string;
  note?: string;
}) {
  const changeText = metric.change === null
    ? "No previous data"
    : `${metric.change > 0 ? "+" : ""}${metric.change.toFixed(1)}%`;
  const badgeColor = metric.change === null
    ? "bg-slate-100 text-slate-600"
    : metric.change >= 0
      ? "bg-emerald-50 text-emerald-700"
      : "bg-rose-50 text-rose-700";
  return (
    <article className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-ink/70">{title}</p>
        <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${badgeColor}`}>
          {changeText}
        </span>
      </div>
      <p className="mt-3 break-words font-display text-xl font-bold sm:text-2xl">
        {format(metric.value)}
      </p>
      <div className="mt-2 flex items-center justify-between gap-2">
        {note ? <p className="text-[11px] leading-4 text-ink/55">{note}</p> : <span />}
        <Sparkline values={values} />
      </div>
    </article>
  );
}

function CostEditor({
  record,
  authFetch,
  onSaved,
}: {
  record: CostRecord;
  authFetch: (path: string, init?: RequestInit) => Promise<Response>;
  onSaved: () => void;
}) {
  const [shippingCost, setShippingCost] = useState(record.shippingCost?.toString() ?? "");
  const [discount, setDiscount] = useState(record.discount?.toString() ?? "");
  const [itemCosts, setItemCosts] = useState<Record<string, string>>(
    Object.fromEntries(record.items.filter((item) => item.id).map((item) => [
      item.id as string,
      item.unitCost?.toString() ?? "",
    ])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await authFetch(`/api/admin/analytics/orders/${encodeURIComponent(record.id)}/costs`, {
        method: "PATCH",
        body: JSON.stringify({
          shippingCost: shippingCost.trim() ? Number(shippingCost) : null,
          discount: discount.trim() ? Number(discount) : null,
          items: record.items.filter((item) => item.id).map((item) => ({
            id: item.id,
            unitCost: itemCosts[item.id as string]?.trim() ? Number(itemCosts[item.id as string]) : null,
          })),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error ?? "Could not save order costs.");
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save order costs.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="rounded-xl border border-lagoon/10 bg-white">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
        {record.orderNumber} · {record.items.length} items
      </summary>
      <form onSubmit={save} className="grid gap-3 border-t border-lagoon/10 p-4 sm:grid-cols-2">
        <label className="text-xs font-semibold">
          Shipping expense (₦)
          <input type="number" min="0" step="0.01" value={shippingCost} onChange={(event) => setShippingCost(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-lagoon/20 px-3 text-sm font-normal" />
        </label>
        <label className="text-xs font-semibold">
          Order discount (₦)
          <input type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-lagoon/20 px-3 text-sm font-normal" />
        </label>
        {record.items.map((item) => (
          <label key={item.id ?? item.name} className="text-xs font-semibold">
            {item.name} cost/unit (₦)
            <input
              type="number"
              min="0"
              step="0.01"
              value={item.id ? itemCosts[item.id] ?? "" : ""}
              onChange={(event) => item.id && setItemCosts((current) => ({ ...current, [item.id as string]: event.target.value }))}
              disabled={!item.id}
              className="mt-1 min-h-10 w-full rounded-lg border border-lagoon/20 px-3 text-sm font-normal disabled:bg-mist"
            />
          </label>
        ))}
        {error && <p role="alert" className="text-sm text-rose-700 sm:col-span-2">{error}</p>}
        <button type="submit" disabled={busy} className="min-h-10 rounded-full bg-lagoon px-4 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2">
          {busy ? "Saving…" : "Save cost inputs"}
        </button>
      </form>
    </details>
  );
}

export function AnalyticsDashboard() {
  const { authFetch } = useAuth();
  const initial = useMemo(initialRange, []);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [preset, setPreset] = useState<Preset>("30days");
  const [interval, setInterval] = useState("daily");
  const [compare, setCompare] = useState(true);
  const [breakdown, setBreakdown] = useState<Breakdown>("categories");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [productView, setProductView] = useState<"topSelling" | "underperforming" | "inventory" | "returns">("topSelling");
  const [productSort, setProductSort] = useState<"unitsSold" | "revenue" | "returnRate" | "stock">("unitsSold");
  const [returnOrderId, setReturnOrderId] = useState("");
  const [returnItemId, setReturnItemId] = useState("");
  const [returnQuantity, setReturnQuantity] = useState("1");
  const [returnReason, setReturnReason] = useState("");
  const [returnError, setReturnError] = useState("");
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnSaved, setReturnSaved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ from, to, interval });
      const response = await authFetch(`/api/admin/analytics?${query.toString()}`);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result?.error ?? "Could not load analytics.");
      setData(result as AnalyticsData);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load analytics.");
    } finally {
      setLoading(false);
    }
  }, [authFetch, from, interval, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const choosePreset = (next: Preset) => {
    setPreset(next);
    if (next === "custom") return;
    const end = new Date();
    const start = new Date(end);
    start.setUTCHours(0, 0, 0, 0);
    if (next === "7days") start.setUTCDate(start.getUTCDate() - 6);
    if (next === "30days") start.setUTCDate(start.getUTCDate() - 29);
    setFrom(dateInput(start));
    setTo(dateInput(end));
    if (next === "today") setInterval("hourly");
    else if (interval === "hourly") setInterval("daily");
  };

  const segmentRows = data?.revenueBreakdown[breakdown] ?? [];
  const productRows = useMemo(() => {
    const rows = [...(data?.products[productView] ?? [])];
    const query = productSearch.trim().toLowerCase();
    return rows
      .filter((product) => !query || `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(query))
      .sort((a, b) => b[productSort] - a[productSort]);
  }, [data, productSearch, productSort, productView]);

  const allReturnItems = data?.costRecords.flatMap((record) =>
    record.items.filter((item) => item.id).map((item) => ({
      orderId: record.id,
      orderNumber: record.orderNumber,
      id: item.id as string,
      name: item.name,
      quantity: item.quantity,
    })),
  ) ?? [];
  const selectedReturnItems = allReturnItems.filter((item) => item.orderId === returnOrderId);

  const submitReturn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setReturnBusy(true);
    setReturnError("");
    setReturnSaved(false);
    try {
      const response = await authFetch("/api/admin/analytics/returns", {
        method: "POST",
        body: JSON.stringify({
          orderId: returnOrderId,
          orderItemId: returnItemId,
          quantity: Number(returnQuantity),
          reason: returnReason,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result?.error ?? "Could not record return.");
      setReturnSaved(true);
      setReturnReason("");
      await load();
    } catch (cause) {
      setReturnError(cause instanceof Error ? cause.message : "Could not record return.");
    } finally {
      setReturnBusy(false);
    }
  };

  const revenueSpark = data?.series.map((entry) => entry.revenue) ?? [];
  const orderSpark = data?.series.map((entry) => entry.orders) ?? [];
  const profitSpark = data?.series.map((entry) => entry.netProfit) ?? [];
  const aovSpark = data?.series.map((entry) => entry.averageOrderValue) ?? [];
  const conversionSpark = data?.series.map((entry) => entry.conversionRate) ?? [];
  const firstTimeShare = data && data.customerTypes.firstTime.customers + data.customerTypes.returning.customers
    ? (data.customerTypes.firstTime.customers / (data.customerTypes.firstTime.customers + data.customerTypes.returning.customers)) * 100
    : 0;
  const maxRegionRevenue = Math.max(1, ...(data?.regions.map((region) => region.revenue) ?? []));
  const maxFunnelSessions = Math.max(1, ...(data?.funnel.map((stage) => stage.sessions) ?? []));

  return (
    <section aria-labelledby="analytics-heading" className="mt-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-lagoon/70">Performance</p>
          <h2 id="analytics-heading" className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">Store analytics</h2>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="min-h-10 rounded-full border border-lagoon/20 px-4 text-sm font-semibold text-lagoon disabled:opacity-60">
          {loading ? "Updating…" : "Refresh"}
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10">
        <label className="text-xs font-semibold">
          Date range
          <select value={preset} onChange={(event) => choosePreset(event.target.value as Preset)} className="mt-1 block min-h-10 rounded-lg border border-lagoon/20 bg-white px-3 text-sm">
            <option value="today">Today</option>
            <option value="7days">Last 7 days</option>
            <option value="30days">Last 30 days</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        {preset === "custom" && (
          <>
            <label className="text-xs font-semibold">From<input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="mt-1 block min-h-10 rounded-lg border border-lagoon/20 px-3 text-sm" /></label>
            <label className="text-xs font-semibold">To<input type="date" value={to} min={from} max={dateInput(new Date())} onChange={(event) => setTo(event.target.value)} className="mt-1 block min-h-10 rounded-lg border border-lagoon/20 px-3 text-sm" /></label>
          </>
        )}
        <label className="text-xs font-semibold">
          Chart interval
          <select value={interval} onChange={(event) => setInterval(event.target.value)} className="mt-1 block min-h-10 rounded-lg border border-lagoon/20 bg-white px-3 text-sm">
            <option value="hourly">Hourly</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={compare} onChange={(event) => setCompare(event.target.checked)} className="size-4 accent-lagoon" />
          Compare previous period
        </label>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>}
      {loading && !data ? (
        <div className="rounded-2xl bg-white p-8 text-sm text-ink/60 shadow-sm">Loading analytics…</div>
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard title="Total revenue" metric={data.kpis.revenue} values={revenueSpark} />
            <KpiCard
              title="Net profit"
              metric={data.kpis.netProfit}
              values={profitSpark}
              note={`${data.kpis.netProfit.completeOrders}/${data.kpis.netProfit.deliveredOrders} delivered orders costed`}
            />
            <KpiCard title="Total orders" metric={data.kpis.totalOrders} values={orderSpark} format={(value) => value === null ? "—" : value.toLocaleString("en-NG")} />
            <KpiCard title="Average order value" metric={data.kpis.averageOrderValue} values={aovSpark} />
            <KpiCard title="Conversion rate" metric={data.kpis.conversionRate} values={conversionSpark} format={(value) => value === null ? "—" : percent(value)} />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(17rem,0.8fr)]">
            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold">Sales & revenue</h3>
                  <p className="mt-1 text-sm text-ink/60">Delivered-order revenue before deductions.</p>
                </div>
                <label className="text-xs font-semibold">
                  Revenue breakdown
                  <select value={breakdown} onChange={(event) => setBreakdown(event.target.value as Breakdown)} className="mt-1 block min-h-9 rounded-lg border border-lagoon/20 bg-white px-2 text-sm">
                    <option value="categories">By category</option>
                    <option value="channels">By channel</option>
                    <option value="paymentMethods">By payment method</option>
                  </select>
                </label>
              </div>
              <RevenueChart series={data.series} compare={compare} />
              <div className="mt-5 grid gap-2 border-t border-lagoon/10 pt-4 sm:grid-cols-2">
                {segmentRows.length ? segmentRows.slice(0, 6).map((row) => (
                  <div key={row.name} className="flex justify-between gap-3 text-sm">
                    <span className="truncate text-ink/70">{row.name}</span>
                    <span className="shrink-0 font-semibold">{money(row.revenue)}</span>
                  </div>
                )) : <p className="text-sm text-ink/55">No revenue breakdown for this period.</p>}
              </div>
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
              <h3 className="font-display text-lg font-bold">Regional sales</h3>
              <p className="mt-1 text-sm text-ink/60">Top buyer locations by delivered revenue.</p>
              <div className="mt-5 space-y-4">
                {data.regions.length ? data.regions.slice(0, 8).map((region) => (
                  <div key={region.name}>
                    <div className="mb-1 flex justify-between gap-2 text-xs">
                      <span className="truncate font-medium">{region.name}</span>
                      <span className="shrink-0 text-ink/60">{money(region.revenue)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-mist"><div className="h-full rounded-full bg-lagoon" style={{ width: `${(region.revenue / maxRegionRevenue) * 100}%` }} /></div>
                    <p className="mt-1 text-[11px] text-ink/55">{region.buyers} buyers</p>
                  </div>
                )) : <p className="text-sm text-ink/55">No regional sales for this period.</p>}
              </div>
            </section>
          </div>

          <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold">Product performance</h3>
                <p className="mt-1 text-sm text-ink/60">Search and sort sales, stock, sell-through, and returns.</p>
              </div>
              <input aria-label="Search products" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search name, SKU, category" className="min-h-10 w-full rounded-lg border border-lagoon/20 px-3 text-sm sm:w-64" />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {([
                ["topSelling", "Top selling"],
                ["underperforming", "Underperforming"],
                ["inventory", "Inventory turnover"],
                ["returns", "Return rates"],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => setProductView(key)} className={`min-h-9 rounded-full px-3 text-xs font-semibold ${productView === key ? "bg-lagoon text-white" : "bg-mist text-ink/75"}`}>{label}</button>
              ))}
              <label className="ml-auto flex items-center gap-2 text-xs font-semibold">
                Sort
                <select value={productSort} onChange={(event) => setProductSort(event.target.value as typeof productSort)} className="min-h-9 rounded-lg border border-lagoon/20 bg-white px-2">
                  <option value="unitsSold">Units sold</option>
                  <option value="revenue">Revenue</option>
                  <option value="returnRate">Return rate</option>
                  <option value="stock">Stock</option>
                </select>
              </label>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-lagoon/10 text-ink/55">
                  <tr>{["Product", "Units sold", "Revenue", "Views", "Stock", "Sell-through", "Days left", "Returned"].map((heading) => <th key={heading} className="px-2 py-3 font-semibold">{heading}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-lagoon/10">
                  {productRows.map((product) => (
                    <tr key={product.id}>
                      <td className="max-w-56 px-2 py-3">
                        <div className="flex items-center gap-2">
                          {product.image && <img src={product.image} alt="" className="size-9 shrink-0 rounded-lg bg-mist object-cover" />}
                          <span className="min-w-0 truncate font-semibold">{product.name}<span className="block text-[10px] font-normal text-ink/50">{product.sku || product.category}</span></span>
                        </div>
                      </td>
                      <td className="px-2 py-3">{product.unitsSold}</td>
                      <td className="px-2 py-3">{money(product.revenue)}</td>
                      <td className="px-2 py-3">{product.views}</td>
                      <td className="px-2 py-3"><span className={`rounded-full px-2 py-1 font-semibold ${product.stock <= 0 ? "bg-rose-50 text-rose-700" : product.stock <= 10 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>{product.stock} in stock</span></td>
                      <td className="px-2 py-3">{percent(product.sellThroughRate)}</td>
                      <td className="px-2 py-3">{product.daysOfStockRemaining == null ? "—" : Math.ceil(product.daysOfStockRemaining)}</td>
                      <td className="px-2 py-3">{product.returnedUnits} ({percent(product.returnRate)})</td>
                    </tr>
                  ))}
                  {!productRows.length && <tr><td colSpan={8} className="px-2 py-8 text-center text-ink/55">No products match this view.</td></tr>}
                </tbody>
              </table>
            </div>
            {productView === "returns" && data.products.returnReasons.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-lagoon/10 pt-3 text-xs text-ink/70">
                {data.products.returnReasons.map((entry) => <span key={entry.reason}>{entry.reason}: <strong>{entry.quantity}</strong></span>)}
              </div>
            )}
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
              <h3 className="font-display text-lg font-bold">Customer demographics & acquisition</h3>
              <div className="mt-4 grid gap-5 sm:grid-cols-[150px_minmax(0,1fr)]">
                <div className="flex flex-col items-center justify-center">
                  <div
                    role="img"
                    aria-label={`${percent(firstTimeShare)} first-time buyers`}
                    className="grid size-32 place-items-center rounded-full"
                    style={{ background: `conic-gradient(#0f4c5c ${firstTimeShare}%, #f0aa3c 0)` }}
                  >
                    <div className="grid size-20 place-items-center rounded-full bg-white text-center">
                      <span className="text-sm font-bold">{percent(firstTimeShare)}</span>
                      <span className="-mt-5 text-[10px] text-ink/55">first-time</span>
                    </div>
                  </div>
                  <p className="mt-3 text-center text-xs text-ink/60">{data.customers.new} new · {data.customers.returning} returning</p>
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold">Traffic channels</h4>
                  <div className="mt-2 space-y-2">
                    {data.revenueBreakdown.channels.length ? data.revenueBreakdown.channels.slice(0, 6).map((channel) => (
                      <div key={channel.name} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 border-b border-lagoon/10 py-2 text-xs">
                        <span className="truncate font-medium">{channel.name}</span>
                        <span className="text-ink/60">{channel.sessions} sessions · {percent(channel.conversionRate)}</span>
                        <span className="font-semibold">{money(channel.revenue)}</span>
                      </div>
                    )) : <p className="py-2 text-xs text-ink/55">No consented traffic data available.</p>}
                  </div>
                  <p className="mt-4 text-xs text-ink/60">Average lifetime revenue: <strong className="text-ink">{money(data.customers.lifetimeValue)}</strong> across {data.customers.lifetimeValueCustomers} buyers.</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-4 border-t border-lagoon/10 pt-3 text-xs">
                <span>First-time buyer revenue: <strong>{money(data.customerTypes.firstTime.revenue)}</strong></span>
                <span>Returning buyer revenue: <strong>{money(data.customerTypes.returning.revenue)}</strong></span>
              </div>
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
              <h3 className="font-display text-lg font-bold">Shopping funnel</h3>
              <p className="mt-1 text-sm text-ink/60">Sessions progressing through each recorded step.</p>
              <div className="mt-4 space-y-3">
                {data.funnel.map((stage, index) => (
                  <div key={stage.stage}>
                    <div className="mb-1 flex justify-between gap-2 text-xs">
                      <span className="font-medium">{index + 1}. {stage.stage}</span>
                      <span className="text-ink/65">{stage.sessions} sessions{index > 0 ? ` · ${percent(stage.dropOffRate)} drop-off` : ""}</span>
                    </div>
                    <div className="h-3 rounded-full bg-mist"><div className="h-full rounded-full bg-lagoon" style={{ width: `${(stage.sessions / maxFunnelSessions) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
              <h3 className="font-display text-lg font-bold">Abandoned carts</h3>
              <p className="mt-1 text-sm text-ink/60">Only signed-in customers who opted in are eligible for reminders.</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-mist p-3"><p className="text-xs text-ink/60">Eligible carts</p><p className="mt-1 text-xl font-bold">{data.carts.abandonedCount}</p></div>
                <div className="rounded-xl bg-mist p-3"><p className="text-xs text-ink/60">Potential revenue</p><p className="mt-1 text-lg font-bold">{money(data.carts.potentialRevenue)}</p></div>
                <div className="rounded-xl bg-mist p-3"><p className="text-xs text-ink/60">Reminders sent</p><p className="mt-1 text-xl font-bold">{data.carts.remindersSent}</p></div>
                <div className="rounded-xl bg-mist p-3"><p className="text-xs text-ink/60">Recovery rate</p><p className="mt-1 text-xl font-bold">{percent(data.carts.recoveryRate)}</p><p className="text-[11px] text-ink/55">{data.carts.recovered} recovered</p></div>
              </div>
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
              <h3 className="font-display text-lg font-bold">Record delivered-order returns</h3>
              <p className="mt-1 text-sm text-ink/60">Return quantities are checked against the order item.</p>
              <form onSubmit={submitReturn} className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">
                  Order
                  <select required value={returnOrderId} onChange={(event) => { setReturnOrderId(event.target.value); setReturnItemId(""); }} className="mt-1 min-h-10 w-full rounded-lg border border-lagoon/20 bg-white px-3 text-sm">
                    <option value="">Select delivered order</option>
                    {data.costRecords.map((record) => <option key={record.id} value={record.id}>{record.orderNumber}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  Item
                  <select required value={returnItemId} onChange={(event) => setReturnItemId(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-lagoon/20 bg-white px-3 text-sm">
                    <option value="">Select item</option>
                    {selectedReturnItems.map((item) => <option key={item.id} value={item.id}>{item.name} · qty {item.quantity}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  Quantity
                  <input required type="number" min="1" step="1" value={returnQuantity} onChange={(event) => setReturnQuantity(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-lagoon/20 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold">
                  Reason
                  <input required list="return-reason-options" value={returnReason} onChange={(event) => setReturnReason(event.target.value)} maxLength={160} placeholder="e.g. wrong size" className="mt-1 min-h-10 w-full rounded-lg border border-lagoon/20 px-3 text-sm" />
                  <datalist id="return-reason-options"><option value="Wrong size" /><option value="Damaged" /><option value="Not as described" /><option value="Other" /></datalist>
                </label>
                {returnError && <p role="alert" className="text-xs text-rose-700 sm:col-span-2">{returnError}</p>}
                {returnSaved && <p role="status" className="text-xs text-emerald-700 sm:col-span-2">Return recorded.</p>}
                <button type="submit" disabled={returnBusy || !allReturnItems.length} className="min-h-10 rounded-full bg-lagoon px-4 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2">
                  {returnBusy ? "Saving…" : "Record return"}
                </button>
              </form>
            </section>
          </div>

          <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold">Profit cost inputs</h3>
                <p className="mt-1 text-sm text-ink/60">Historical profit stays incomplete until item costs, shipping expenses, and order discounts are recorded for every delivered order.</p>
              </div>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">{data.kpis.netProfit.completeOrders}/{data.kpis.netProfit.deliveredOrders} complete</span>
            </div>
            <div className="mt-4 space-y-2">
              {data.costRecords.length ? data.costRecords.slice(0, 20).map((record) => (
                <CostEditor key={record.id} record={record} authFetch={authFetch} onSaved={() => void load()} />
              )) : <p className="text-sm text-ink/55">No delivered orders in this date range.</p>}
            </div>
            {data.costRecords.length > 20 && <p className="mt-3 text-xs text-ink/55">Showing 20 orders; narrow the date range to edit older orders.</p>}
          </section>
        </>
      ) : null}
    </section>
  );
}
