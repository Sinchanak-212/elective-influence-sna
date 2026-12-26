import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { api, type Elective } from '../lib/api'
import { getOrCreateToken } from '../lib/token'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { LoadingState, ErrorState, EmptyState } from '../components/ui/States'
import { catalogueValue } from '../lib/electivePresentation'
import { GitCompare, ExternalLink, AlertTriangle } from 'lucide-react'

export function CompareElectives() {
  const { data: catalogue, status, error } = useApi(() => api.electives.list())
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [hasProfile, setHasProfile] = useState(false)
  const token = getOrCreateToken()

  useEffect(() => {
    let active = true
    api.planner.get(token).then(profile => {
      if (!active) return
      setHasProfile(true)
      if (profile.saved_comparisons && profile.saved_comparisons.length > 0 && profile.saved_comparisons[0].length >= 2) {
        setSelectedIds(profile.saved_comparisons[0].slice(0, 4))
      } else if (profile.shortlisted_electives.length >= 2) {
        setSelectedIds(profile.shortlisted_electives.slice(0, 4))
      }
    }).catch(() => {
      if (!active) return
      setHasProfile(false)
    })
    return () => { active = false }
  }, [token])

  useEffect(() => {
    if (!catalogue?.electives.length) return
    setSelectedIds(prev => {
      if (prev.length >= 2) return prev
      return catalogue.electives.slice(0, Math.min(2, catalogue.electives.length)).map(e => e.id)
    })
  }, [catalogue])

  function toggleElective(id: string) {
    setSelectedIds(prev => {
      let next: string[]
      if (prev.includes(id)) {
        next = prev.filter(item => item !== id)
      } else if (prev.length >= 4) {
        return prev
      } else {
        next = [...prev, id]
      }
      if (hasProfile && next.length >= 2) {
        api.planner.updateComparison(token, next).catch(() => {})
      }
      return next
    })
  }

  const compared = useMemo(() => {
    if (!catalogue?.electives) return []
    return selectedIds
      .map(id => catalogue.electives.find(e => e.id === id))
      .filter((e): e is Elective => Boolean(e))
  }, [catalogue, selectedIds])

  if (status === 'loading' || status === 'idle') return <LoadingState message="Loading electives for comparison…" />
  if (status === 'error') return <ErrorState message={error ?? 'Could not load electives'} />

  const electives = catalogue?.electives ?? []

  return (
    <div>
      <PageHeader
        title="Compare Electives"
        description="Select 2 to 4 electives to compare syllabus topics, prerequisites, difficulty, skills, and career relevance side by side."
      />

      <Card className="mb-5">
        <p className="mb-2 text-xs font-medium text-[#cbd5e1]">
          Select electives to compare ({selectedIds.length}/4 selected)
        </p>
        <div className="flex flex-wrap gap-2">
          {electives.map(e => {
            const active = selectedIds.includes(e.id)
            const disabled = !active && selectedIds.length >= 4
            return (
              <button
                key={e.id}
                type="button"
                disabled={disabled}
                onClick={() => toggleElective(e.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                  active
                    ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                    : 'border-[#2d3748] bg-[#0d1117] text-[#8892a4] hover:text-[#e2e8f0] disabled:opacity-40'
                }`}
              >
                {e.name}
              </button>
            )
          })}
        </div>
      </Card>

      {compared.length < 2 ? (
        <EmptyState message="Select at least 2 electives above to view a side-by-side comparison." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#2d3748] bg-[#1c2333]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#2d3748] bg-[#161b27]">
                <th className="w-44 p-3 font-semibold text-[#8892a4]">Attribute</th>
                {compared.map(e => (
                  <th key={e.id} className="p-3 font-semibold text-[#e2e8f0]">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/electives/${e.id}`} className="inline-flex items-center gap-1 hover:text-cyan-300">
                        {e.name} <ExternalLink className="h-3 w-3" />
                      </Link>
                      <Badge variant={e.data_verified ? 'green' : 'amber'} size="xs">
                        {e.data_verified ? 'Verified' : 'Provisional'}
                      </Badge>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2d3748]/70">
              <CompareRow
                label="Subject Category"
                values={compared.map(e => catalogueValue(e.subject_category, e.data_verified))}
              />
              <CompareRow
                label="Difficulty"
                values={compared.map(e =>
                  e.data_verified && e.difficulty_level
                    ? e.difficulty_level
                    : e.indicative_difficulty_note ?? catalogueValue(e.difficulty_level, e.data_verified)
                )}
              />
              <CompareRow
                label="Workload"
                values={compared.map(e =>
                  e.expected_workload_hours_per_week != null
                    ? `~${e.expected_workload_hours_per_week} hrs/week`
                    : catalogueValue(null, e.data_verified)
                )}
              />
              <CompareRow
                label="Prerequisites"
                values={compared.map(e =>
                  e.prerequisites.length ? e.prerequisites.join(' • ') : catalogueValue(e.prerequisites, e.data_verified)
                )}
              />
              <CompareRow
                label="Syllabus / Topics"
                values={compared.map(e =>
                  e.topics.length ? e.topics.join(' • ') : catalogueValue(e.topics, e.data_verified)
                )}
              />
              <CompareRow
                label="Skills Gained"
                values={compared.map(e =>
                  e.skills_gained.length ? e.skills_gained.join(' • ') : catalogueValue(e.skills_gained, e.data_verified)
                )}
              />
              <CompareRow
                label="Career Relevance"
                values={compared.map(e =>
                  e.career_areas.length ? e.career_areas.join(', ') : catalogueValue(e.career_areas, e.data_verified)
                )}
              />
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#2d3748] bg-[#2d3748]/30 p-3 text-xs text-[#8892a4]">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <p>
          <GitCompare className="mr-1 inline h-3.5 w-3.5 text-cyan-300" />
          Institution-specific fields (official course code, verified difficulty, workload hours, and assessment pattern) are marked unavailable until confirmed against the official handbook.
        </p>
      </div>
    </div>
  )
}

function CompareRow({ label, values }: { label: string; values: string[] }) {
  const allSame = values.every(v => v === values[0])
  return (
    <tr className={allSame ? '' : 'bg-[#8b5cf6]/[0.03]'}>
      <td className="p-3 align-top font-medium text-[#8892a4]">
        {label}
        {!allSame && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-cyan-400" title="Differs across electives" />}
      </td>
      {values.map((val, idx) => (
        <td key={idx} className="p-3 align-top leading-relaxed text-[#cbd5e1]">
          {val}
        </td>
      ))}
    </tr>
  )
}
