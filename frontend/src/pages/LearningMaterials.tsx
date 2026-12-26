import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { api, type LearningResource } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { LoadingState, ErrorState, EmptyState } from '../components/ui/States'
import { BookOpen, Bookmark, BookmarkCheck, ExternalLink, Search } from 'lucide-react'

const BOOKMARK_KEY = 'eia_learning_resource_bookmarks'
function readBookmarks(): string[] { try { return JSON.parse(localStorage.getItem(BOOKMARK_KEY) ?? '[]') } catch { return [] } }

export function LearningMaterials() {
  const [params, setParams] = useSearchParams()
  const { data: catalogue, status: catalogueStatus, error: catalogueError } = useApi(() => api.electives.list())
  const { data: library, status: libraryStatus, error: libraryError } = useApi(() => api.resources.list())
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [provider, setProvider] = useState('')
  const [topic, setTopic] = useState('')
  const [skill, setSkill] = useState('')
  const [bookmarks, setBookmarks] = useState(readBookmarks)
  const selected = params.get('electiveId') ?? ''
  const elective = catalogue?.electives.find(item => item.id === selected)
  const providers = useMemo(() => [...new Set(library?.resources.map(item => item.provider) ?? [])].sort(), [library])
  const types = useMemo(() => [...new Set(library?.resources.map(item => item.resource_type) ?? [])].sort(), [library])
  const difficulties = useMemo(() => [...new Set(library?.resources.map(item => item.difficulty) ?? [])].sort(), [library])
  const topics = useMemo(() => [...new Set(library?.resources.flatMap(item => item.topics) ?? [])].sort(), [library])
  const skills = useMemo(() => [...new Set(library?.resources.flatMap(item => item.skills) ?? [])].sort(), [library])
  const resources = library?.resources.filter(item => {
    const byElective = !selected || item.elective_ids.includes(selected)
    const haystack = [item.title, item.provider, item.difficulty, item.resource_type, ...item.topics, ...item.skills, ...item.elective_ids.map(id => catalogue?.electives.find(e => e.id === id)?.name ?? id)].join(' ').toLowerCase()
    return byElective && haystack.includes(query.toLowerCase()) && (!type || item.resource_type === type) && (!difficulty || item.difficulty === difficulty) && (!provider || item.provider === provider) && (!topic || item.topics.includes(topic)) && (!skill || item.skills.includes(skill))
  }) ?? []

  function toggleBookmark(resourceId: string) {
    const next = bookmarks.includes(resourceId) ? bookmarks.filter(id => id !== resourceId) : [...bookmarks, resourceId]
    setBookmarks(next)
    try { localStorage.setItem(BOOKMARK_KEY, JSON.stringify(next)) } catch { /* browser storage may be unavailable */ }
  }

  const loading = catalogueStatus === 'loading' || catalogueStatus === 'idle' || libraryStatus === 'loading' || libraryStatus === 'idle'
  if (loading) return <LoadingState message="Loading the resource library…" />
  if (catalogueStatus === 'error') return <ErrorState message={catalogueError ?? 'Could not load the elective catalogue'} />
  if (libraryStatus === 'error') return <ErrorState message={libraryError ?? 'Could not load learning resources'} />

  return <div>
    <PageHeader title="Learning Materials" description="A small, curated set of official external resources linked to the catalogue. Resource topics do not verify the institution's elective syllabus." />
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-xs text-[#8892a4]">Elective<select aria-label="Filter by elective" value={selected} onChange={e => setParams(e.target.value ? { electiveId: e.target.value } : {})} className="mt-1 w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0]"><option value="">All electives</option>{catalogue!.electives.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="flex flex-col text-xs text-[#8892a4]">Search elective, topic or skill<span className="mt-1 flex items-center gap-2 rounded-lg border border-[#2d3748] bg-[#0d1117] px-3"><Search className="h-4 w-4" /><input type="search" value={query} onChange={e => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent py-2 text-sm text-[#e2e8f0] outline-none" /></span></label>
      <label className="text-xs text-[#8892a4]">Suggested level<select value={difficulty} onChange={e => setDifficulty(e.target.value)} className="mt-1 w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0]"><option value="">All levels</option>{difficulties.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="text-xs text-[#8892a4]">Resource type<select value={type} onChange={e => setType(e.target.value)} className="mt-1 w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0]"><option value="">All types</option>{types.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="text-xs text-[#8892a4]">Provider<select value={provider} onChange={e => setProvider(e.target.value)} className="mt-1 w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0]"><option value="">All providers</option>{providers.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="text-xs text-[#8892a4]">Topic<select value={topic} onChange={e => setTopic(e.target.value)} className="mt-1 w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0]"><option value="">All topics</option>{topics.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="text-xs text-[#8892a4]">Skill<select value={skill} onChange={e => setSkill(e.target.value)} className="mt-1 w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0]"><option value="">All skills</option>{skills.map(value => <option key={value}>{value}</option>)}</select></label>
    </div>
    {selected && elective && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d3748] bg-[#1c2333] p-3 text-sm"><span className="text-[#cbd5e1]">Showing resources for <strong>{elective.name}</strong></span><Link to={`/electives/${elective.id}`} className="text-cyan-300 hover:text-white">View elective details</Link></div>}
    {bookmarks.length > 0 && <p className="mb-3 text-xs text-[#8892a4]">{bookmarks.length} saved in this browser. Bookmarks are local to this browser and are not part of the planner profile.</p>}
    {resources.length === 0 ? <EmptyState message={selected ? 'No resources match these filters for this elective.' : 'No resources match these filters.'} /> : selected ? <div className="grid gap-3 lg:grid-cols-2">{resources.map(resource => <ResourceCard key={resource.id} resource={resource} saved={bookmarks.includes(resource.id)} onToggle={() => toggleBookmark(resource.id)} />)}</div> : <div className="space-y-6">{catalogue!.electives.map(item => {
      const group = resources.filter(r => r.elective_ids.includes(item.id))
      if (group.length === 0) return null
      return <section key={item.id}>
        <div className="mb-2.5 flex items-center justify-between border-b border-[#2d3748] pb-1.5">
          <h2 className="text-sm font-semibold text-[#e2e8f0]">{item.name}</h2>
          <Link to={`/electives/${item.id}`} className="text-xs text-cyan-300 hover:text-white">Elective details</Link>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">{group.map(resource => <ResourceCard key={`${item.id}-${resource.id}`} resource={resource} saved={bookmarks.includes(resource.id)} onToggle={() => toggleBookmark(resource.id)} />)}</div>
      </section>
    })}</div>}
    {!selected && <p className="mt-4 text-xs text-[#8892a4]">A learning path is not shown yet: each placeholder elective currently has one curated external resource, which is not enough to assert a beginner-to-advanced sequence.</p>}
  </div>
}

function ResourceCard({ resource, saved, onToggle }: { resource: LearningResource; saved: boolean; onToggle: () => void }) {
  return <Card>
    <div className="flex items-start justify-between gap-3"><div className="flex gap-2"><BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" /><div><p className="font-semibold text-[#e2e8f0]">{resource.title}</p><p className="text-xs text-[#8892a4]">{resource.provider}</p></div></div><button type="button" onClick={onToggle} aria-pressed={saved} aria-label={saved ? `Remove bookmark for ${resource.title}` : `Bookmark ${resource.title}`} className="rounded p-1 text-cyan-300 hover:bg-white/5">{saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}</button></div>
    <p className="mt-3 text-sm text-[#cbd5e1]">{resource.why_useful}</p>
    <div className="mt-3 flex flex-wrap gap-1.5"><Badge variant="purple" size="xs">{resource.difficulty} · suggested</Badge><Badge variant="indigo" size="xs">{resource.resource_type}</Badge><Badge variant={resource.cost_label === 'Free' ? 'green' : 'amber'} size="xs">{resource.cost_label}</Badge>{resource.provider_difficulty && <Badge variant="cyan" size="xs">Provider level: {resource.provider_difficulty}</Badge>}</div>
    <dl className="mt-3 space-y-2 text-xs"><div><dt className="text-[#8892a4]">Topics and skills</dt><dd className="text-[#cbd5e1]">{[...resource.topics, ...resource.skills].join(' · ')}</dd></div><div><dt className="text-[#8892a4]">Prerequisites</dt><dd className="text-[#cbd5e1]">{resource.prerequisites}</dd></div><div><dt className="text-[#8892a4]">Cost and certification</dt><dd className="text-[#cbd5e1]">{resource.certification_info}</dd></div><div><dt className="text-[#8892a4]">Level note</dt><dd className="text-[#cbd5e1]">{resource.difficulty_basis}</dd></div></dl>
    <p className="mt-2 text-[10px] text-[#8892a4]">{resource.verification_status} · {resource.verified_on}</p>
    <a href={resource.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm text-cyan-300 hover:text-white">Open official resource <ExternalLink className="h-3.5 w-3.5" /><span className="sr-only"> (opens in a new tab)</span></a>
  </Card>
}
