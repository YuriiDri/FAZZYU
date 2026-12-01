import { useState, useMemo } from "react";
import { useNavigate } from "react-router";
import {
  Banknote,
  ShoppingBag,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
} from "lucide-react";
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { useAppData } from "@/app/context/AppDataContext";

const ALL_MONTHS = [
  { short: "Jan", full: "January" },
  { short: "Feb", full: "February" },
  { short: "Mar", full: "March" },
  { short: "Apr", full: "April" },
  { short: "May", full: "May" },
  { short: "Jun", full: "June" },
  { short: "Jul", full: "July" },
  { short: "Aug", full: "August" },
  { short: "Sep", full: "September" },
  { short: "Oct", full: "October" },
  { short: "Nov", full: "November" },
  { short: "Dec", full: "December" },
];

const CATEGORY_LIST = ["Bouquets", "Themed", "Dolls", "Crafts"];
const PIE_COLORS = ["#ca498c", "#df9ebf", "#ff5faa", "#fa9cca"];

const STATUS_STAGES = [
  { label: "Pending", barColor: "bg-amber-400", textColor: "text-amber-300" },
  { label: "Processing", barColor: "bg-blue-400", textColor: "text-blue-300" },
  {
    label: "Out for Delivery",
    barColor: "bg-purple-400",
    textColor: "text-purple-300",
  },
  {
    label: "Delivered",
    barColor: "bg-emerald-400",
    textColor: "text-emerald-300",
  },
  { label: "Cancelled", barColor: "bg-red-400", textColor: "text-red-300" },
] as const;

function parseYearMonth(dateStr?: string): { year: number; monthIndex: number } | null {
  if (!dateStr) return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})/);
  if (match) {
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    if (monthIndex >= 0 && monthIndex <= 11) {
      return { year, monthIndex };
    }
  }
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return { year: parsed.getFullYear(), monthIndex: parsed.getMonth() };
  }
  return null;
}

export default function AdminDashboard() {
  const { orders, inventory } = useAppData();
  const navigate = useNavigate();

  // Separate real customer orders from catalog products (#YC-<product_id>)
  const customerOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.id.trim().toUpperCase().startsWith("#YC-CUST-") ||
          Boolean(o.customer && o.customer.trim() !== "")
      ),
    [orders]
  );

  // Available years from customer orders (defaults to current year 2026)
  const availableYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const yearSet = new Set<number>([currentYear]);
    customerOrders.forEach((o) => {
      const ym = parseYearMonth(o.paymentDate);
      if (ym) yearSet.add(ym.year);
    });
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [customerOrders]);

  const [selectedYear, setSelectedYear] = useState<string>(
    String(new Date().getFullYear())
  );

  // Filter customer orders by selected year for charts
  const yearFilteredOrders = useMemo(() => {
    if (selectedYear === "ALL") return customerOrders;
    const targetYear = Number(selectedYear);
    return customerOrders.filter((o) => {
      const ym = parseYearMonth(o.paymentDate);
      return ym?.year === targetYear;
    });
  }, [customerOrders, selectedYear]);

  // Active (non-cancelled) orders for revenue and category metrics
  const activeOrders = useMemo(
    () => yearFilteredOrders.filter((o) => o.status !== "Cancelled"),
    [yearFilteredOrders]
  );

  // KPI calculations
  const totalRevenue = activeOrders.reduce(
    (sum, o) => sum + Number(o.price || 0),
    0
  );
  const paidRevenue = activeOrders
    .filter((o) => o.paymentStatus === "Paid" || o.status === "Delivered")
    .reduce((sum, o) => sum + Number(o.price || 0), 0);
  const totalOrdersCount = activeOrders.length;
  const deliveredCount = yearFilteredOrders.filter(
    (o) => o.status === "Delivered"
  ).length;
  const lowStockCount = inventory.filter((i) => i.stock <= 10).length;

  // 12-Month dataset (Jan - Dec)
  const monthlyData = useMemo(() => {
    return ALL_MONTHS.map((m, idx) => {
      const monthOrders = activeOrders.filter((o) => {
        const ym = parseYearMonth(o.paymentDate);
        return ym?.monthIndex === idx;
      });
      const revenue = monthOrders.reduce(
        (sum, o) => sum + Number(o.price || 0),
        0
      );
      return {
        month: m.short,
        fullMonth: m.full,
        revenue,
        orders: monthOrders.length,
      };
    });
  }, [activeOrders]);

  // Category breakdown
  const categoryData = useMemo(() => {
    const counts = CATEGORY_LIST.map((cat) => {
      const count = activeOrders.filter(
        (o) =>
          o.category?.toLowerCase() === cat.toLowerCase() ||
          o.category?.toLowerCase() === cat.replace(/s$/i, "").toLowerCase()
      ).length;
      return { name: cat, value: count };
    });
    const total = counts.reduce((sum, c) => sum + c.value, 0);
    return counts.map((c) => ({
      ...c,
      percent: total > 0 ? Math.round((c.value / total) * 100) : 0,
    }));
  }, [activeOrders]);

  const hasCategoryOrders = categoryData.some((c) => c.value > 0);

  return (
    <div className="text-white">
      {/* Header + Year Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight mb-1">
            Dashboard
          </h1>
          <p className="font-['Roboto',sans-serif] text-[18px] text-white/70">
            Monthly sales, order volume, and inventory health at a glance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs uppercase tracking-wider text-white/50">
            Period:
          </span>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="h-[42px] px-4 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white outline-none focus:border-[#ca498c] cursor-pointer"
          >
            {availableYears.map((yr) => (
              <option key={yr} value={String(yr)}>
                {yr} (Jan – Dec)
              </option>
            ))}
            <option value="ALL">All Years</option>
          </select>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        <div className="bg-[#140e11] border border-white/15 rounded-[15px] p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="font-['Roboto',sans-serif] text-[14px] text-white/65">
              Total Revenue
            </span>
            <span className="w-9 h-9 rounded-[10px] bg-[#ca498c]/15 text-[#ca498c] flex items-center justify-center">
              <Banknote className="w-5 h-5" />
            </span>
          </div>
          <p className="font-['Crimson_Text',serif] text-[40px] leading-none text-[#ca498c]">
            ₱{totalRevenue.toLocaleString()}
          </p>
          <p className="text-xs text-white/45 mt-2">
            ₱{paidRevenue.toLocaleString()} collected (Paid)
          </p>
        </div>

        <div
          onClick={() => navigate("/admin/order-list")}
          className="bg-[#140e11] border border-white/15 hover:border-[#df9ebf]/40 rounded-[15px] p-6 flex flex-col justify-between transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="font-['Roboto',sans-serif] text-[14px] text-white/65">
              Active Orders
            </span>
            <span className="w-9 h-9 rounded-[10px] bg-[#df9ebf]/15 text-[#df9ebf] flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </span>
          </div>
          <p className="font-['Crimson_Text',serif] text-[40px] leading-none text-[#df9ebf]">
            {totalOrdersCount}
          </p>
          <p className="text-xs text-white/45 mt-2 flex items-center gap-1">
            View order list <ArrowUpRight className="w-3.5 h-3.5" />
          </p>
        </div>

        <div className="bg-[#140e11] border border-white/15 rounded-[15px] p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="font-['Roboto',sans-serif] text-[14px] text-white/65">
              Delivered Orders
            </span>
            <span className="w-9 h-9 rounded-[10px] bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </span>
          </div>
          <p className="font-['Crimson_Text',serif] text-[40px] leading-none text-emerald-400">
            {deliveredCount}
          </p>
          <p className="text-xs text-white/45 mt-2">
            Completed customer deliveries
          </p>
        </div>

        <div
          onClick={() => navigate("/admin/inventory")}
          className="bg-[#140e11] border border-white/15 hover:border-amber-400/40 rounded-[15px] p-6 flex flex-col justify-between transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="font-['Roboto',sans-serif] text-[14px] text-white/65">
              Low / Out of Stock
            </span>
            <span className="w-9 h-9 rounded-[10px] bg-amber-500/15 text-amber-300 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </span>
          </div>
          <p className="font-['Crimson_Text',serif] text-[40px] leading-none text-amber-300">
            {lowStockCount}
          </p>
          <p className="text-xs text-white/45 mt-2 flex items-center gap-1">
            Materials with ≤ 10 stock <ArrowUpRight className="w-3.5 h-3.5" />
          </p>
        </div>
      </div>

      {/* 12-Month Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        {/* Monthly Revenue (Jan - Dec) */}
        <div className="bg-[#140e11] border border-white/15 rounded-[15px] p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-['Roboto',sans-serif] font-semibold text-[17px] text-white">
                Monthly Revenue (Jan – Dec)
              </h3>
              <p className="text-xs text-white/50 mt-0.5">
                Gross order amount per month in PHP (₱)
              </p>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[#ca498c]/15 text-[#ca498c]">
              {selectedYear === "ALL" ? "All Years" : selectedYear}
            </span>
          </div>

          <ResponsiveContainer width="100%" height={240}>
            <BarChart
              data={monthlyData}
              margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="rgba(255,255,255,0.07)"
              />
              <XAxis
                dataKey="month"
                interval={0}
                tick={{ fill: "rgba(255,255,255,0.65)", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) =>
                  v >= 1000 ? `₱${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `₱${v}`
                }
              />
              <Tooltip
                cursor={{ fill: "rgba(255,255,255,0.04)" }}
                contentStyle={{
                  background: "#23171c",
                  border: "1px solid rgba(202,73,140,0.4)",
                  borderRadius: 10,
                  color: "white",
                  fontSize: 13,
                }}
                labelFormatter={(_, payload) =>
                  payload?.[0]?.payload?.fullMonth || ""
                }
                formatter={(value: any) => [
                  `₱${Number(value || 0).toLocaleString()}`,
                  "Revenue",
                ]}
              />
              <Bar
                dataKey="revenue"
                fill="#ca498c"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Monthly Orders (Jan - Dec) */}
        <div className="bg-[#140e11] border border-white/15 rounded-[15px] p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-['Roboto',sans-serif] font-semibold text-[17px] text-white">
                Monthly Orders (Jan – Dec)
              </h3>
              <p className="text-xs text-white/50 mt-0.5">
                Number of customer orders placed each month
              </p>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[#df9ebf]/15 text-[#df9ebf]">
              {totalOrdersCount} total
            </span>
          </div>

          <ResponsiveContainer width="100%" height={240}>
            <AreaChart
              data={monthlyData}
              margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
            >
              <defs>
                <linearGradient id="ordersGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#df9ebf" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#df9ebf" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="rgba(255,255,255,0.07)"
              />
              <XAxis
                dataKey="month"
                interval={0}
                tick={{ fill: "rgba(255,255,255,0.65)", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  background: "#23171c",
                  border: "1px solid rgba(223,158,191,0.4)",
                  borderRadius: 10,
                  color: "white",
                  fontSize: 13,
                }}
                labelFormatter={(_, payload) =>
                  payload?.[0]?.payload?.fullMonth || ""
                }
                formatter={(value: any) => [
                  `${Number(value || 0)} ${Number(value) === 1 ? "order" : "orders"}`,
                  "Orders",
                ]}
              />
              <Area
                type="monotone"
                dataKey="orders"
                stroke="#df9ebf"
                strokeWidth={2.5}
                fill="url(#ordersGradient)"
                dot={{ fill: "#df9ebf", strokeWidth: 0, r: 4 }}
                activeDot={{ r: 6, fill: "#ca498c" }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottom Row: Category Donut + Fulfillment Progress */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Orders by Category */}
        <div className="bg-[#140e11] border border-white/15 rounded-[15px] p-6">
          <h3 className="font-['Roboto',sans-serif] font-semibold text-[17px] text-white mb-1">
            Orders by Category
          </h3>
          <p className="text-xs text-white/50 mb-4">
            Share of customer orders across product types
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="w-[190px] h-[190px] flex-shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={
                      hasCategoryOrders
                        ? categoryData
                        : [{ name: "No Orders", value: 1, percent: 0 }]
                    }
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={hasCategoryOrders ? 3 : 0}
                  >
                    {hasCategoryOrders ? (
                      categoryData.map((entry, i) => (
                        <Cell
                          key={entry.name}
                          fill={PIE_COLORS[i % PIE_COLORS.length]}
                        />
                      ))
                    ) : (
                      <Cell fill="rgba(255,255,255,0.08)" />
                    )}
                  </Pie>
                  {hasCategoryOrders && (
                    <Tooltip
                      contentStyle={{
                        background: "#23171c",
                        border: "1px solid rgba(255,255,255,0.15)",
                        borderRadius: 10,
                        color: "white",
                        fontSize: 13,
                      }}
                      formatter={(value: any, name: any) => [
                        `${value} orders`,
                        name,
                      ]}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="flex-1 w-full flex flex-col gap-3">
              {categoryData.map((item, idx) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between text-sm bg-white/[0.03] px-4 py-2.5 rounded-[10px]"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3 h-3 rounded-full flex-shrink-0"
                      style={{
                        backgroundColor: PIE_COLORS[idx % PIE_COLORS.length],
                      }}
                    />
                    <span className="text-white/90 font-medium">
                      {item.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-white/60 text-xs">
                      {item.value} {item.value === 1 ? "order" : "orders"}
                    </span>
                    <span className="font-semibold text-white w-10 text-right">
                      {item.percent}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Fulfillment Status Breakdown */}
        <div className="bg-[#140e11] border border-white/15 rounded-[15px] p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-['Roboto',sans-serif] font-semibold text-[17px] text-white mb-1">
              Fulfillment Status Breakdown
            </h3>
            <p className="text-xs text-white/50 mb-5">
              Current stage distribution for {yearFilteredOrders.length} total{" "}
              {yearFilteredOrders.length === 1 ? "order" : "orders"}
            </p>

            <div className="flex flex-col gap-4">
              {STATUS_STAGES.map((stage) => {
                const count = yearFilteredOrders.filter(
                  (o) => o.status === stage.label
                ).length;
                const pct =
                  yearFilteredOrders.length > 0
                    ? Math.round((count / yearFilteredOrders.length) * 100)
                    : 0;

                return (
                  <div key={stage.label}>
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className={`font-medium ${stage.textColor}`}>
                        {stage.label}
                      </span>
                      <span className="text-white/70 text-xs">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${stage.barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}