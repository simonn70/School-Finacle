'use client';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { money } from '@/lib/money';
const methodColors: Record<string, string> = {
  Cash: '#465fff',
  'Bank transfer': '#9cb9ff',
  'Mobile money': '#d3dcff',
};
export function CollectionChart({
  data,
  currency,
}: {
  data: { week: string; amount: number }[];
  currency: string;
}) {
  if (!data.length)
    return <div className="chart-empty">No posted payments for this period yet.</div>;
  return (
    <div
      className="chart-container"
      role="img"
      aria-label={`Weekly collections: ${data.map((d) => `${d.week}: ${money(d.amount, currency)}`).join('; ')}`}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 12, right: 15, bottom: 8, left: 0 }}>
          <defs>
            <linearGradient id="collection-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#465fff" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#465fff" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis
            dataKey="week"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: 'var(--muted)' }}
            minTickGap={25}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: 'var(--muted)' }}
            tickFormatter={(v) => `${Number(v) / 100000}k`}
            width={52}
          />
          <Tooltip
            contentStyle={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              color: 'var(--text)',
            }}
            formatter={(value) => [money(Number(value), currency), 'Collected']}
          />
          <Area
            type="monotone"
            dataKey="amount"
            stroke="#465fff"
            fill="url(#collection-fill)"
            strokeWidth={3}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export function MethodsChart({
  data,
  currency,
}: {
  data: { name: string; amount: number }[];
  currency: string;
}) {
  const total = data.reduce((sum, d) => sum + d.amount, 0);
  if (!total)
    return <div className="chart-empty">Payment methods will appear after the first payment.</div>;
  return (
    <>
      <div
        className="donut-container"
        role="img"
        aria-label={data.map((d) => `${d.name} ${money(d.amount, currency)}`).join(', ')}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="amount"
              innerRadius={65}
              outerRadius={90}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              isAnimationActive={false}
            >
              {data.map((d) => (
                <Cell key={d.name} fill={methodColors[d.name] || '#465fff'} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-label">
          <small>Total collected</small>
          <strong>{money(total, currency)}</strong>
        </div>
      </div>
      <div className="method-list">
        {data.map((d) => (
          <div key={d.name}>
            <span>
              <i className="legend-dot" style={{ background: methodColors[d.name] || '#465fff' }} />
              {d.name}
            </span>
            <strong>
              {Math.round((d.amount / total) * 100)}% <small>{money(d.amount, currency)}</small>
            </strong>
          </div>
        ))}
      </div>
    </>
  );
}
export function ClassesChart({
  data,
  currency,
}: {
  data: { name: string; billed: number; paid: number }[];
  currency: string;
}) {
  return (
    <div
      className="chart-container tall"
      role="img"
      aria-label={data
        .map(
          (d) =>
            `${d.name}, billed ${money(d.billed, currency)}, paid toward fees ${money(d.paid, currency)}`,
        )
        .join('; ')}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 15, left: 5, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 12, fill: 'var(--muted)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 12, fill: 'var(--muted)' }}
            tickFormatter={(v) => `${Number(v) / 100000}k`}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 8,
            }}
            formatter={(value) => money(Number(value), currency)}
          />
          <Legend />
          <Bar
            name="Net billed"
            dataKey="billed"
            fill="#c7d7fe"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            name="Paid toward fees"
            dataKey="paid"
            fill="#465fff"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
