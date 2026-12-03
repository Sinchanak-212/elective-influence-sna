import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { LoadingState, ErrorState, EmptyState } from '../components/ui/States'
import { Search, ChevronRight, AlertTriangle, BookOpen } from 'lucide-react'
import { catalogueValue } from '../lib/electivePresentation'

export function ExploreElectives() {
  const { data, status, error } = useApi(() => api.electives.list())
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const tags = useMemo(() => [...new Set(data?.electives.flatMap(item => item.suitable_interests) ?? [])].sort(), [data])
  const difficulties = useMemo(() => [...new Set(data?.electives.map(item => item.data_verified ? item.difficulty_level : null).filter((value): value is string => Boolean(value)))].sort(), [data])
  const filtered = data?.electives.filter(e => {
    const searchText = [e.name, e.description ?? '', ...e.topics, ...e.skills_gained, ...e.suitable_interests].join(' ').toLowerCase()
    return searchText.includes(query.toLowerCase()) && (!tag || e.suitable_interests.includes(tag)) && (!difficulty || (e.data_verified && e.difficulty_level === difficulty))
  }) ?? []

  return <div>
    <PageHeader title="Explore Electives" description="Browse the current catalogue and review what is verified before deciding." />
    <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_220px_200px]">
      <label className="flex items-center gap-3 rounded-xl border border-[#2d3748] bg-[#1c2333] px-4 py-2.5"><Search className="h-4 w-4 text-[#8892a4]" /><span className="sr-only">Search electives, topics and skills</span><input type="search" placeholder="Search elective, topic or skill…" value={query} onChange={e => setQuery(e.target.value)} className="flex-1 bg-transparent text-sm text-[#e2e8f0] placeholder-[#8892a4] outline-none" /></label>
      <label className="text-xs text-[#8892a4]">Subject tag<select value={tag} onChange={e => setTag(e.target.value)} className="mt-1 w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0]"><option value="">All tags</option>{tags.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="text-xs text-[#8892a4]">Verified difficulty<select value={difficulty} onChange={e => setDifficulty(e.target.value)} disabled={!difficulties.length} className="mt-1 w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0] disabled:opacity-50"><option value="">All levels</option>{difficulties.map(value => <option key={value}>{value}</option>)}</select></label>
    </div>
    {data && <div className="mb-4 flex items-start gap-2 rounded-lg border border-[#2d3748] bg-[#2d3748]/30 p-3"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" /><p className="text-xs text-[#8892a4]">{data.catalogue_note} Interest tags are exploratory labels, not verified course categories. Difficulty filtering is unavailable until official catalogue data is added.</p></div>}
    {status === 'loading' || status === 'idle' ? <LoadingState /> : status === 'error' ? <ErrorState message={error ?? 'Failed to load electives'} /> : filtered.length === 0 ? <EmptyState message="No electives match these search and filter choices." /> : <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{filtered.map(e => <Card key={e.id} className="h-full"><div className="flex items-start justify-between gap-2"><div><p className="font-semibold text-[#e2e8f0]">{e.name}</p>{e.code && <p className="mt-0.5 text-xs text-[#8892a4]">{e.code}</p>}</div>{!e.data_verified && <Badge variant="amber" size="xs">Unverified</Badge>}</div>
      <p className="mt-2 text-xs text-[#8892a4]">{catalogueValue(e.description, e.data_verified)}</p>
      <dl className="mt-3 space-y-2 text-xs"><div><dt className="text-[#8892a4]">Subject category</dt><dd className="text-[#cbd5e1]">{catalogueValue(e.subject_category, e.data_verified)}</dd></div><div><dt className="text-[#8892a4]">Topics</dt><dd className="text-[#cbd5e1]">{catalogueValue(e.topics, e.data_verified)}</dd></div><div><dt className="text-[#8892a4]">Prerequisites</dt><dd className="text-[#cbd5e1]">{catalogueValue(e.prerequisites, e.data_verified)}</dd></div><div><dt className="text-[#8892a4]">Skills</dt><dd className="text-[#cbd5e1]">{catalogueValue(e.skills_gained, e.data_verified)}</dd></div></dl>
      {e.suitable_interests.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{e.suitable_interests.map(i => <Badge key={i} variant="indigo" size="xs">{i}</Badge>)}</div>}
      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs"><Link to={`/electives/${e.id}`} className="inline-flex items-center gap-1 text-cyan-300 hover:text-white">Details <ChevronRight className="h-3 w-3" /></Link><Link to={`/materials?electiveId=${encodeURIComponent(e.id)}`} className="inline-flex items-center gap-1 text-cyan-300 hover:text-white"><BookOpen className="h-3.5 w-3.5" />Learning materials</Link></div>
    </Card>)}</div>}
  </div>
}
