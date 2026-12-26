import { useState } from 'react'
import {
  BarChart as ReBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from 'recharts'
import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { LoadingState, ErrorState } from '../components/ui/States'

const GROUP_COLORS: Record<string, string> = {
  Influenced: '#8b5cf6',
  'Not Influenced': '#22d3ee',
}

export function PeerInfluencePerformance() {
  const [branch, setBranch] = useState<string>('All')
  const [year, setYear] = useState<string>('All')

  const { data, status, error } = useApi(
    () => api.analytics.peerInfluencePerformance(branch, year),
    [branch, year]
  )

  if (status === 'loading') {
    return (
      <div>
        <PageHeader
          title="Peer Influence & Academic Performance"
          description="Comparing academic outcomes between students influenced by friends and those not influenced"
        />
        <LoadingState />
      </div>
    )
  }

  if (error || !data) {
    return (
      <div>
        <PageHeader
          title="Peer Influence & Academic Performance"
          description="Comparing academic outcomes between students influenced by friends and those not influenced"
        />
        <ErrorState message={error ?? 'Failed to load peer influence performance data.'} />
      </div>
    )
  }

  const influenced = data.group_stats.find((g) => g.group === 'Influenced')
  const notInfluenced = data.group_stats.find((g) => g.group === 'Not Influenced')

  const statusChartData = data.group_stats.map((g) => ({
    name: `${g.group} (n=${g.count})`,
    group: g.group,
    count: g.count,
  }))

  const performanceChartData = data.group_stats.map((g) => ({
    name: `${g.group} (n=${g.valid_score_count})`,
    group: g.group,
    mean_score: g.mean_score ?? 0,
    has_data: g.valid_score_count > 0,
  }))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Peer Influence & Academic Performance"
        description="Observational comparison of academic scores and grade distributions between Influenced and Not Influenced students"
      />

      {/* Filters */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label
                htmlFor="filter-branch"
                className="mb-1 block text-xs font-medium text-[#8892a4]"
              >
                Engineering Branch
              </label>
              <select
                id="filter-branch"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="rounded-lg border border-[#2d3748] bg-[#161b27] px-3 py-1.5 text-sm text-[#e2e8f0] focus:border-[#8b5cf6] focus:outline-none"
              >
                <option value="All">All Branches</option>
                {data.filters.available_branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-year"
                className="mb-1 block text-xs font-medium text-[#8892a4]"
              >
                Study Year
              </label>
              <select
                id="filter-year"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="rounded-lg border border-[#2d3748] bg-[#161b27] px-3 py-1.5 text-sm text-[#e2e8f0] focus:border-[#8b5cf6] focus:outline-none"
              >
                <option value="All">All Years</option>
                {data.filters.available_years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="text-xs text-[#8892a4]">
            <span>Total records: {data.data_quality.total_respondents}</span>
            <span className="mx-2">•</span>
            <span>Compared (2 groups): {data.data_quality.compared_respondents}</span>
            <span className="mx-2">•</span>
            <span>Excluded (Not Sure): {data.data_quality.excluded_not_sure_count}</span>
          </div>
        </div>
      </Card>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Influenced Group (n)"
          value={influenced?.count ?? 0}
          sub={`${influenced?.valid_score_count ?? 0} with valid scores`}
          accent="purple"
        />
        <StatCard
          label="Not Influenced Group (n)"
          value={notInfluenced?.count ?? 0}
          sub={`${notInfluenced?.valid_score_count ?? 0} with valid scores`}
          accent="cyan"
        />
        <StatCard
          label="Influenced Mean Score"
          value={influenced?.mean_score !== null && influenced?.mean_score !== undefined ? `${influenced.mean_score}` : 'N/A'}
          sub={influenced?.median_score !== null && influenced?.median_score !== undefined ? `Median: ${influenced.median_score}` : 'No valid scores'}
          accent="purple"
        />
        <StatCard
          label="Not Influenced Mean Score"
          value={notInfluenced?.mean_score !== null && notInfluenced?.mean_score !== undefined ? `${notInfluenced.mean_score}` : 'N/A'}
          sub={notInfluenced?.median_score !== null && notInfluenced?.median_score !== undefined ? `Median: ${notInfluenced.median_score}` : 'No valid scores'}
          accent="cyan"
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="text-sm font-semibold text-[#e2e8f0]">Influence Status Distribution</h3>
          <p className="mb-3 text-xs text-[#8892a4]">Number of respondents in Influenced vs Not Influenced groups</p>
          <ResponsiveContainer width="100%" height={240}>
            <ReBarChart data={statusChartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" />
              <XAxis dataKey="name" tick={{ fill: '#8892a4', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fill: '#8892a4', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: '#1c2333', border: '1px solid #2d3748', borderRadius: 8 }}
                labelStyle={{ color: '#e2e8f0' }}
              />
              <Bar dataKey="count" name="Students (n)" radius={[4, 4, 0, 0]}>
                {statusChartData.map((entry) => (
                  <Cell key={entry.group} fill={GROUP_COLORS[entry.group] ?? '#8b5cf6'} />
                ))}
              </Bar>
            </ReBarChart>
          </ResponsiveContainer>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-[#e2e8f0]">Influence vs Academic Performance</h3>
          <p className="mb-3 text-xs text-[#8892a4]">Average score midpoint (out of 100) for respondents with declared scores</p>
          <ResponsiveContainer width="100%" height={240}>
            <ReBarChart data={performanceChartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" />
              <XAxis dataKey="name" tick={{ fill: '#8892a4', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 100]} tick={{ fill: '#8892a4', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: '#1c2333', border: '1px solid #2d3748', borderRadius: 8 }}
                labelStyle={{ color: '#e2e8f0' }}
              />
              <Bar dataKey="mean_score" name="Mean Score" radius={[4, 4, 0, 0]}>
                {performanceChartData.map((entry) => (
                  <Cell key={entry.group} fill={GROUP_COLORS[entry.group] ?? '#22d3ee'} />
                ))}
              </Bar>
            </ReBarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="text-sm font-semibold text-[#e2e8f0]">Grade Distribution Comparison</h3>
          <p className="mb-3 text-xs text-[#8892a4]">Self-reported academic outcome counts across both groups</p>
          <ResponsiveContainer width="100%" height={280}>
            <ReBarChart data={data.grade_distribution} margin={{ top: 8, right: 16, left: -12, bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" />
              <XAxis
                dataKey="grade"
                tick={{ fill: '#8892a4', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                interval={0}
                angle={-15}
                textAnchor="end"
              />
              <YAxis allowDecimals={false} tick={{ fill: '#8892a4', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: '#1c2333', border: '1px solid #2d3748', borderRadius: 8 }}
                labelStyle={{ color: '#e2e8f0' }}
              />
              <Legend wrapperStyle={{ fontSize: 12, color: '#8892a4' }} />
              <Bar dataKey="influenced_count" name={`Influenced (n=${influenced?.valid_grade_count ?? 0})`} fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="not_influenced_count" name={`Not Influenced (n=${notInfluenced?.valid_grade_count ?? 0})`} fill="#22d3ee" radius={[4, 4, 0, 0]} />
            </ReBarChart>
          </ResponsiveContainer>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-[#e2e8f0]">Reported Influence Patterns</h3>
          <p className="mb-3 text-xs text-[#8892a4]">Recorded ways friends influenced elective selection (actual survey categories)</p>
          <ResponsiveContainer width="100%" height={280}>
            <ReBarChart
              data={data.influence_patterns}
              layout="vertical"
              margin={{ top: 8, right: 16, left: 16, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" />
              <XAxis type="number" allowDecimals={false} tick={{ fill: '#8892a4', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis
                type="category"
                dataKey="pattern"
                width={180}
                tick={{ fill: '#8892a4', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{ background: '#1c2333', border: '1px solid #2d3748', borderRadius: 8 }}
                labelStyle={{ color: '#e2e8f0' }}
              />
              <Legend wrapperStyle={{ fontSize: 12, color: '#8892a4' }} />
              <Bar dataKey="influenced_count" name="Influenced" stackId="a" fill="#8b5cf6" />
              <Bar dataKey="not_influenced_count" name="Not Influenced" stackId="a" fill="#22d3ee" />
            </ReBarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Descriptive Statistics Table */}
      <Card>
        <h3 className="text-sm font-semibold text-[#e2e8f0]">Descriptive Statistics by Group</h3>
        <p className="mb-3 text-xs text-[#8892a4]">Missing or undeclared scores are excluded from mean/median/SD calculations and never treated as zero</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#2d3748] text-xs uppercase text-[#8892a4]">
                <th className="py-2 pr-4">Group</th>
                <th className="py-2 pr-4">Total (n)</th>
                <th className="py-2 pr-4">Valid Scores (n)</th>
                <th className="py-2 pr-4">Missing Scores</th>
                <th className="py-2 pr-4">Mean</th>
                <th className="py-2 pr-4">Median</th>
                <th className="py-2 pr-4">Std Dev</th>
                <th className="py-2 pr-4">Min – Max</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2d3748] text-[#e2e8f0]">
              {data.group_stats.map((g) => (
                <tr key={g.group}>
                  <td className="py-2.5 pr-4 font-medium">{g.group}</td>
                  <td className="py-2.5 pr-4">{g.count}</td>
                  <td className="py-2.5 pr-4">{g.valid_score_count}</td>
                  <td className="py-2.5 pr-4">{g.missing_score_count}</td>
                  <td className="py-2.5 pr-4">{g.mean_score ?? 'N/A'}</td>
                  <td className="py-2.5 pr-4">{g.median_score ?? 'N/A'}</td>
                  <td className="py-2.5 pr-4">{g.std_score ?? 'N/A'}</td>
                  <td className="py-2.5 pr-4">
                    {g.min_score !== null && g.max_score !== null ? `${g.min_score} – ${g.max_score}` : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Interpretation and Limitations */}
      <Card>
        <h3 className="mb-2 text-sm font-semibold text-[#e2e8f0]">Interpretation & Limitations</h3>
        <p className="mb-3 text-sm text-[#e2e8f0]">{data.interpretation.summary}</p>
        <ul className="list-disc space-y-1.5 pl-5 text-xs text-[#8892a4]">
          {data.interpretation.limitations.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
