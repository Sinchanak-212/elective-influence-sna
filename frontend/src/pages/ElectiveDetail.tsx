import { useParams, Link } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { LoadingState, ErrorState } from '../components/ui/States'
import { ChevronLeft, BookOpen, GitCompare } from 'lucide-react'
import { catalogueValue, relatedElectives } from '../lib/electivePresentation'

export function ElectiveDetail() {
  const { id } = useParams<{ id: string }>()
  const { data, status, error } = useApi(() => api.electives.get(id!), [id])
  const { data: materials, status: materialStatus } = useApi(() => api.electives.materials(id!), [id])
  const { data: catalogue } = useApi(() => api.electives.list())

  if (status === 'loading' || status === 'idle') return <LoadingState />
  if (status === 'error') return <ErrorState message={error ?? 'Elective not found'} />

  const e = data!

  return (
    <div>
      <Link to="/electives" className="mb-4 inline-flex items-center gap-1 text-xs text-[#8892a4] hover:text-[#8b5cf6]">
        <ChevronLeft className="h-3 w-3" /> Back to Electives
      </Link>

      <PageHeader
        title={e.name}
        description={e.code ?? undefined}
        actions={<div className="flex flex-wrap items-center gap-2">{!e.data_verified ? <Badge variant="amber">Unverified — provisional data</Badge> : <Badge variant="green">Verified</Badge>}<Link to={`/materials?electiveId=${encodeURIComponent(e.id)}`} className="inline-flex items-center gap-1 rounded-lg border border-[#2d3748] px-2.5 py-1.5 text-xs text-cyan-300"><BookOpen className="h-3.5 w-3.5" />Learning materials</Link><Link to={`/compare?ids=${encodeURIComponent(e.id)}`} className="inline-flex items-center gap-1 rounded-lg border border-[#2d3748] px-2.5 py-1.5 text-xs text-cyan-300"><GitCompare className="h-3.5 w-3.5" />Compare</Link></div>}
      />

      <p className="mb-4 text-sm text-[#cbd5e1]">{catalogueValue(e.description, e.data_verified)}{!e.data_verified && ' — institutional course details are provisional until checked against the official handbook.'}</p>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Overview</CardTitle></CardHeader>
          <dl className="space-y-2 text-sm">
            <div className="flex gap-2"><dt className="w-28 shrink-0 text-[#8892a4]">Subject category</dt><dd className="italic text-[#8892a4]">{catalogueValue(e.subject_category, e.data_verified)}</dd></div>
            {[
              { label: 'Difficulty', value: e.difficulty_level },
              { label: 'Workload', value: e.expected_workload_hours_per_week ? `~${e.expected_workload_hours_per_week} hrs/week` : null },
              { label: 'Assessment', value: e.assessment_pattern },
            ].map(({ label, value }) => (
              <div key={label} className="flex gap-2">
                <dt className="w-28 shrink-0 text-[#8892a4]">{label}</dt>
                <dd className="text-[#e2e8f0]">{catalogueValue(value, e.data_verified)}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card>
          <CardHeader><CardTitle>Prerequisites</CardTitle></CardHeader>
          {e.prerequisites.length > 0 ? (
            <ul className="space-y-1 text-sm text-[#e2e8f0]">
              {e.prerequisites.map(p => <li key={p} className="flex items-center gap-2"><span className="text-[#8b5cf6]">•</span>{p}</li>)}
            </ul>
          ) : (
            <p className="text-xs italic text-[#8892a4]">{catalogueValue(e.prerequisites, e.data_verified)}{!e.data_verified && '; an empty list does not confirm that no prerequisites exist.'}</p>
          )}
        </Card>

        <Card>
          <CardHeader><CardTitle>Topics Covered</CardTitle></CardHeader>
          {e.topics.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {e.topics.map(t => <Badge key={t} variant="indigo">{t}</Badge>)}
            </div>
          ) : <p className="text-xs italic text-[#8892a4]">{catalogueValue(e.topics, e.data_verified)}</p>}
        </Card>

        <Card>
          <CardHeader><CardTitle>Skills Gained</CardTitle></CardHeader>
          {e.skills_gained.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {e.skills_gained.map(s => <Badge key={s} variant="green">{s}</Badge>)}
            </div>
          ) : <p className="text-xs italic text-[#8892a4]">{catalogueValue(e.skills_gained, e.data_verified)}</p>}
        </Card>

        <Card>
          <CardHeader><CardTitle>Suitable Interests</CardTitle></CardHeader>
          <div className="flex flex-wrap gap-1.5">
            {e.suitable_interests.map(i => <Badge key={i} variant="purple">{i}</Badge>)}
          </div>
        </Card>

        <Card>
          <CardHeader><CardTitle>Career Areas</CardTitle></CardHeader>
          {e.career_areas.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {e.career_areas.map(c => <Badge key={c} variant="cyan">{c}</Badge>)}
            </div>
          ) : <p className="text-xs italic text-[#8892a4]">{catalogueValue(e.career_areas, e.data_verified)}</p>}
        </Card>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card><CardHeader><CardTitle>Relevant learning materials</CardTitle></CardHeader>{materialStatus === 'loading' || materialStatus === 'idle' ? <p className="text-xs text-[#8892a4]">Loading resources…</p> : materials?.materials.length ? <ul className="space-y-2">{materials.materials.map(item => <li key={item.id} className="text-sm"><a className="text-cyan-300 hover:text-white" href={item.url} target="_blank" rel="noopener noreferrer">{item.title} · {item.provider}</a><p className="text-xs text-[#8892a4]">{item.why_useful}</p></li>)}</ul> : <p className="text-xs text-[#8892a4]">{materials?.materials_note ?? 'Materials are unavailable.'}</p>}<Link className="mt-2 inline-block text-xs text-cyan-300" to={`/materials?electiveId=${encodeURIComponent(e.id)}`}>Browse the resource library</Link></Card>
        <Card><CardHeader><CardTitle>Related electives</CardTitle></CardHeader><p className="mb-2 text-xs text-[#8892a4]">Related by shared exploratory interest tags only; this does not imply equivalent syllabus content.</p>{relatedElectives(e, catalogue?.electives ?? []).length ? <ul className="space-y-1">{relatedElectives(e, catalogue?.electives ?? []).map(other => <li key={other.id}><Link className="text-sm text-cyan-300" to={`/electives/${other.id}`}>{other.name}</Link></li>)}</ul> : <p className="text-xs text-[#8892a4]">No related electives can be identified from current tags.</p>}</Card>
      </div>
    </div>
  )
}
