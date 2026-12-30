import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const CHART_VARS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
  'var(--chart-7)',
  'var(--chart-8)',
];

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  borderRadius: 10,
  fontSize: 12,
  color: 'var(--text)',
  boxShadow: 'var(--elev-pop)',
};

/** 6-Month Income vs Expense interactive spline AreaChart (Recharts). */
export function CashflowAreaChart({
  data,
  formatVal,
  hideAmounts = false,
}: {
  data: readonly { month: string; incomeMinor: number; expenseMinor: number }[];
  formatVal: (minor: number) => string;
  hideAmounts?: boolean;
}) {
  if (data.length === 0) {
    return <p className="text-xs text-ink-muted">No cashflow trend data yet.</p>;
  }
  const chartData = data.map((d) => ({
    month: d.month,
    income: Math.round(d.incomeMinor / 100),
    expense: Math.round(d.expenseMinor / 100),
    incomeMinor: d.incomeMinor,
    expenseMinor: d.expenseMinor,
  }));

  return (
    <div className={hideAmounts ? 'privacy-blur h-56 w-full' : 'privacy-clear h-56 w-full'}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="tallyo-inc-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--positive)" stopOpacity={0.35} />
              <stop offset="95%" stopColor="var(--positive)" stopOpacity={0.0} />
            </linearGradient>
            <linearGradient id="tallyo-exp-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.32} />
              <stop offset="95%" stopColor="var(--accent)" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
          <XAxis
            dataKey="month"
            tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={52}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(val, name) => [
              formatVal(Number(val ?? 0) * 100),
              name === 'income' ? 'Income' : 'Spend',
            ]}
          />
          <Area
            type="monotone"
            dataKey="income"
            stroke="var(--positive)"
            strokeWidth={2.2}
            fill="url(#tallyo-inc-fill)"
            animationDuration={650}
          />
          <Area
            type="monotone"
            dataKey="expense"
            stroke="var(--accent)"
            strokeWidth={2.2}
            fill="url(#tallyo-exp-fill)"
            animationDuration={650}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Interactive Category Share Donut PieChart (Recharts). */
export function CategoryDonutChart({
  data,
  formatVal,
  hideAmounts = false,
}: {
  data: readonly { name: string; valueMinor: number }[];
  formatVal: (minor: number) => string;
  hideAmounts?: boolean;
}) {
  if (data.length === 0) {
    return <p className="text-xs text-ink-muted">No spending categories recorded yet.</p>;
  }
  const chartData = data.slice(0, 7).map((item) => ({
    name: item.name,
    value: Math.max(0, item.valueMinor),
  }));

  return (
    <div className={hideAmounts ? 'privacy-blur h-52 w-full' : 'privacy-clear h-52 w-full'}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={chartData}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius="56%"
            outerRadius="82%"
            paddingAngle={2.5}
            stroke="var(--bg-surface)"
            strokeWidth={2}
            animationDuration={650}
          >
            {chartData.map((_, idx) => (
              <Cell key={idx} fill={CHART_VARS[idx % CHART_VARS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(val) => [formatVal(Number(val ?? 0)), 'Spent']}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Top Daily Spends interactive BarChart (Recharts). */
export function DailyBurnBarChart({
  data,
  formatVal,
  hideAmounts = false,
}: {
  data: readonly { label: string; spentMinor: number }[];
  formatVal: (minor: number) => string;
  hideAmounts?: boolean;
}) {
  if (data.length === 0) {
    return <p className="text-xs text-ink-muted">No daily spends to plot yet.</p>;
  }
  return (
    <div className={hideAmounts ? 'privacy-blur h-44 w-full' : 'privacy-clear h-44 w-full'}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis hide />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            cursor={{ fill: 'color-mix(in srgb, var(--accent) 10%, transparent)' }}
            formatter={(val) => [formatVal(Number(val ?? 0)), 'Spent']}
          />
          <Bar
            dataKey="spentMinor"
            radius={[6, 6, 0, 0]}
            fill="var(--accent)"
            animationDuration={600}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
