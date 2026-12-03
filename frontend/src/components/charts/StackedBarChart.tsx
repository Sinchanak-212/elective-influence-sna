import {
  BarChart as ReBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'

interface StackedBarChartProps {
  data: Record<string, string | number>[]
  series: { key: string; label: string; color: string }[]
  height?: number
  xKey?: string
}

export function StackedBarChart({
  data,
  series,
  height = 220,
  xKey = 'name',
}: StackedBarChartProps) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ReBarChart data={data} margin={{ top: 4, right: 12, left: -16, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" />
        <XAxis
          dataKey={xKey}
          tick={{ fill: '#8892a4', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: '#8892a4', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={{ background: '#1c2333', border: '1px solid #2d3748', borderRadius: 8 }}
          labelStyle={{ color: '#e2e8f0' }}
          itemStyle={{ color: '#8892a4' }}
        />
        <Legend wrapperStyle={{ fontSize: 11, color: '#8892a4' }} />
        {series.map(item => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.label}
            stackId="respondents"
            fill={item.color}
          />
        ))}
      </ReBarChart>
    </ResponsiveContainer>
  )
}
