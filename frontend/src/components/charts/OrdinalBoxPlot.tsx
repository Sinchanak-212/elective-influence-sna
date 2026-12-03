import type { CommunityScoreDistribution } from '../../lib/api'

interface OrdinalBoxPlotProps {
  data: CommunityScoreDistribution[]
  algorithm: string
}

export function OrdinalBoxPlot({ data, algorithm }: OrdinalBoxPlotProps) {
  const groups = data
    .filter(group => group.algorithm === algorithm && group.valid_score_count >= 5)
    .sort((a, b) => a.community_id.localeCompare(b.community_id))

  if (groups.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-[#8892a4]">
        No community has five or more valid final-score responses; no box summaries are shown.
      </p>
    )
  }

  const labelsByRank = new Map<number, string>()
  for (const group of data) {
    if (group.algorithm !== algorithm) continue
    for (const score of group.score_distribution) {
      labelsByRank.set(score.rank, score.label)
    }
  }
  const width = 900
  const height = Math.max(130, groups.length * 58 + 65)
  const left = 250
  const right = 18
  const top = 20
  const axisY = height - 38
  const plotWidth = width - left - right
  const x = (rank: number) => left + ((rank - 1) / 6) * plotWidth
  const observedRanks = [...labelsByRank.keys()].sort((a, b) => a - b)

  return (
    <div className="overflow-x-auto">
      <svg
        role="img"
        aria-label={`${algorithm} final-score ordinal boxplot at threshold 0.50`}
        viewBox={`0 0 ${width} ${height}`}
        className="min-w-[760px] w-full"
      >
        {observedRanks.map(rank => (
          <g key={rank}>
            <line x1={x(rank)} x2={x(rank)} y1={top} y2={axisY} stroke="#2d3748" />
            <text x={x(rank)} y={axisY + 16} textAnchor="middle" fill="#8892a4" fontSize="10">
              {labelsByRank.get(rank)}
            </text>
          </g>
        ))}
        {groups.map((group, index) => {
          const centerY = top + 20 + index * 58
          const min = group.score_min_rank ?? 1
          const q1 = group.score_q1_rank ?? min
          const median = group.score_median_rank ?? q1
          const q3 = group.score_q3_rank ?? median
          const max = group.score_max_rank ?? q3
          return (
            <g key={`${group.algorithm}-${group.community_id}`}>
              <title>
                {`${group.community_id}: ${group.valid_score_count} valid scores from ${group.community_size} community members`}
              </title>
              <text x={8} y={centerY + 4} fill="#e2e8f0" fontSize="11">
                {`${group.community_id} · group n=${group.community_size} · score n=${group.valid_score_count}`}
              </text>
              <line x1={x(min)} x2={x(max)} y1={centerY} y2={centerY} stroke="#8892a4" strokeWidth="2" />
              <line x1={x(min)} x2={x(min)} y1={centerY - 6} y2={centerY + 6} stroke="#8892a4" strokeWidth="2" />
              <line x1={x(max)} x2={x(max)} y1={centerY - 6} y2={centerY + 6} stroke="#8892a4" strokeWidth="2" />
              <rect
                x={x(q1)}
                y={centerY - 10}
                width={Math.max(2, x(q3) - x(q1))}
                height="20"
                fill="#8b5cf6"
                fillOpacity="0.45"
                stroke="#a78bfa"
              />
              <line x1={x(median)} x2={x(median)} y1={centerY - 10} y2={centerY + 10} stroke="#f8fafc" strokeWidth="2" />
            </g>
          )
        })}
        <line x1={left} x2={width - right} y1={axisY} y2={axisY} stroke="#475569" />
      </svg>
    </div>
  )
}
