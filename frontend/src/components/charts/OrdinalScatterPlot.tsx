import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart as ReScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import type { OrdinalPairData, OrdinalPairPoint } from '../../lib/api'

interface OrdinalScatterPlotProps {
  data: OrdinalPairData
  xLabel: string
  yLabel: string
  color: string
  height?: number
}

export function OrdinalScatterPlot({
  data,
  xLabel,
  yLabel,
  color,
  height = 280,
}: OrdinalScatterPlotProps) {
  if (data.points.length === 0) {
    return (
      <div className="flex items-center justify-center text-xs text-[#8892a4]" style={{ height }}>
        No complete, rankable category pairs are available.
      </div>
    )
  }

  const xLabels = new Map(data.x_categories.map(category => [category.rank, category.label]))
  const yLabels = new Map(data.y_categories.map(category => [category.rank, category.label]))

  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <ReScatterChart margin={{ top: 12, right: 12, left: 8, bottom: 18 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" />
          <XAxis
            type="number"
            dataKey="x_rank"
            name={xLabel}
            domain={[
              Math.min(...data.x_categories.map(category => category.rank)) - 0.35,
              Math.max(...data.x_categories.map(category => category.rank)) + 0.35,
            ]}
            ticks={data.x_categories.map(category => category.rank)}
            tickFormatter={value => xLabels.get(Number(value)) ?? String(value)}
            tick={{ fill: '#8892a4', fontSize: 10 }}
            axisLine={{ stroke: '#475569' }}
            tickLine={false}
          />
          <YAxis
            type="number"
            dataKey="y_rank"
            name={yLabel}
            domain={[
              Math.min(...data.y_categories.map(category => category.rank)) - 0.35,
              Math.max(...data.y_categories.map(category => category.rank)) + 0.35,
            ]}
            ticks={data.y_categories.map(category => category.rank)}
            tickFormatter={value => yLabels.get(Number(value)) ?? String(value)}
            tick={{ fill: '#8892a4', fontSize: 10 }}
            axisLine={{ stroke: '#475569' }}
            tickLine={false}
            width={125}
            label={{
              value: data.y_variable === 'academic_outcome' ? 'Outcome rank' : 'Study-hour rank',
              angle: -90,
              position: 'insideLeft',
              fill: '#8892a4',
              fontSize: 10,
            }}
          />
          <ZAxis type="number" dataKey="count" range={[70, 300]} name="Respondents" />
          <Tooltip
            cursor={{ strokeDasharray: '3 3' }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as OrdinalPairPoint | undefined
              if (!active || !point) return null
              return (
                <div className="rounded-lg border border-[#2d3748] bg-[#1c2333] px-3 py-2 text-xs shadow-lg">
                  <p className="text-[#e2e8f0]">{xLabel}: {point.x_label}</p>
                  <p className="text-[#e2e8f0]">{yLabel}: {point.y_label}</p>
                  <p className="mt-1 text-[#8892a4]">Respondents: {point.count}</p>
                </div>
              )
            }}
          />
          <Scatter data={data.points} fill={color} fillOpacity={0.78} />
        </ReScatterChart>
      </ResponsiveContainer>
      <div className="text-center text-[11px] text-[#8892a4]">{xLabel} (ordered response categories)</div>
      <p className="mt-1 text-[11px] text-[#8892a4]">
        Bubble size represents the number of respondents with that category pair.
      </p>
    </div>
  )
}
