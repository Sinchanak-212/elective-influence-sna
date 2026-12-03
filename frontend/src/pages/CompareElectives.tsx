import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { api, isApiError, type Elective } from '../lib/api'
import { getOrCreateToken } from '../lib/token'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { LoadingState, ErrorState, EmptyState } from '../components/ui/States'
import { X, BookmarkPlus, ExternalLink } from 'lucide-react'
import { catalogueValue, resourcesForElective } from '../lib/electivePresentation'

export function CompareElectives() {
  const { data: catalogue, status, error } = useApi(() => api.electives.list())
  const [searchParams] = useSearchParams()
  const idsParam = searchParams.get('ids')
  const [selected, setSelected] = useState<string[]>(() => parseIds(searchParams.get('ids')))
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const { data: resources, status: resourcesStatus } = useApi(() => api.resources.list())
  const token = getOrCreateToken()

  useEffect(() => {
    if (!catalogue) return
    const available = new Set(catalogue.electives.map(elective => elective.id))
    setSelected(current => current.filter(id => available.has(id)).slice(0, 4))
  }, [catalogue])

  useEffect(() => { setSelected(parseIds(idsParam)) }, [idsParam])

  function toggle(id: string) {
    setSelected(current => current.includes(id)
      ? current.filter(value => value !== id)
      : current.length < 4 ? [...current, id] : current)
  }

  async function saveComparison() {
    if (selected.length < 2 || selected.length > 4) return
    setSaving(true); setMessage('')
    try {
      let profile
      try { profile = await api.planner.get(token) }
      catch (error) {
        if (!isApiError(error) || error.status !== 404) throw error
        try { await api.planner.create({ token, alias: null, branch: null, year: null, interests: [], preferred_subject_areas: [], completed_electives: [] }) }
        catch (createError) { if (!isApiError(createError) || createError.status !== 409) throw createError }
        profile = await api.planner.get(token)
      }
      await api.planner.addComparison(profile.token, selected)
      setMessage('Comparison saved to My Planner.')
    } catch (error) { setMessage(isApiError(error) ? error.message : 'Could not save this comparison.') }
    finally { setSaving(false) }
  }

  const comparisons: (Elective | undefined)[] = selected.map(id => catalogue?.electives.find(e => e.id === id))

  if (status === 'loading' || status === 'idle') return <LoadingState />
  if (status === 'error') return <ErrorState message={error ?? 'Failed'} />

  const electives = catalogue!.electives

  return (
    <div>
      <PageHeader title="Compare Electives" description="Select up to 4 electives to compare side-by-side" actions={<div className="flex gap-2">{selected.length >= 2 && <Button variant="secondary" size="sm" disabled={saving} onClick={saveComparison}><BookmarkPlus className="h-3.5 w-3.5" />{saving ? 'Saving…' : 'Save to Planner'}</Button>}{selected.length > 0 && <Button variant="ghost" size="sm" onClick={() => setSelected([])}><X className="h-3 w-3" /> Clear</Button>}</div>} />
      {message && <p role="status" className="mb-3 text-xs text-cyan-200">{message}</p>}

      {searchParams.get('ids') && <p className="mb-3 text-xs text-[#8892a4]">Electives selected in the Finder are preloaded. Adjust the selection below.</p>}
      <Card className="mb-5"><CardHeader><CardTitle>Choose Electives ({selected.length}/4)</CardTitle></CardHeader><div className="flex flex-wrap gap-2">{electives.map(elective => <button key={elective.id} type="button" aria-pressed={selected.includes(elective.id)} onClick={() => toggle(elective.id)} className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${selected.includes(elective.id) ? 'border-[#8b5cf6] bg-[#8b5cf6]/15 text-[#a78bfa]' : 'border-[#2d3748] text-[#8892a4] hover:border-[#8b5cf6]/50 hover:text-[#e2e8f0]'} ${!selected.includes(elective.id) && selected.length >= 4 ? 'cursor-not-allowed opacity-40' : ''}`} disabled={!selected.includes(elective.id) && selected.length >= 4}>{elective.name}</button>)}</div></Card>

      {selected.length < 2 ? <EmptyState message="Select at least 2 electives to compare." /> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-[#2d3748]"><th className="pb-3 text-left text-xs font-semibold uppercase tracking-widest text-[#8892a4]">Field</th>{comparisons.map(e => e && <th key={e.id} className="pb-3 text-left"><div className="text-sm font-semibold text-[#e2e8f0]">{e.name}</div>{!e.data_verified && <Badge variant="amber" size="xs">Unverified</Badge>}</th>)}</tr></thead><tbody>
        {[
          { label: 'Code', key: 'code' as keyof Elective },
          { label: 'Difficulty', key: 'difficulty_level' as keyof Elective },
          { label: 'Workload (hrs/wk)', key: 'expected_workload_hours_per_week' as keyof Elective },
          { label: 'Assessment', key: 'assessment_pattern' as keyof Elective },
        ].map(row => <tr key={row.label} className="border-b border-[#2d3748]/50"><td className="py-2 text-xs text-[#8892a4]">{row.label}</td>{comparisons.map((elective, index) => elective && <td key={elective.id ?? index} className="py-2 text-[#e2e8f0]">{catalogueValue(elective[row.key] as string | number | null, elective.data_verified)}</td>)}</tr>)}
        <tr className="border-b border-[#2d3748]/50"><td className="py-2 text-xs text-[#8892a4]">Data verification</td>{comparisons.map(e => e && <td key={e.id} className="py-2 text-xs">{e.data_verified ? 'Verified' : 'Not verified'}</td>)}</tr>
        <tr className="border-b border-[#2d3748]/50"><td className="py-2 text-xs text-[#8892a4]">Description</td>{comparisons.map(e => e && <td key={e.id} className="py-2 text-xs text-[#cbd5e1]">{catalogueValue(e.description, e.data_verified)}</td>)}</tr>
        <tr className="border-b border-[#2d3748]/50"><td className="py-2 text-xs text-[#8892a4]">Subject category</td>{comparisons.map(e => e && <td key={e.id} className="py-2 text-xs text-[#cbd5e1]">{catalogueValue(e.subject_category, e.data_verified)}</td>)}</tr>
        <tr className="border-b border-[#2d3748]/50"><td className="py-2 text-xs text-[#8892a4]">Topics</td>{comparisons.map(e => e && <td key={e.id} className="py-2 text-xs text-[#cbd5e1]">{catalogueValue(e.topics, e.data_verified)}</td>)}</tr>
        <tr className="border-b border-[#2d3748]/50"><td className="py-2 text-xs text-[#8892a4]">Prerequisites</td>{comparisons.map(elective => elective && <td key={elective.id} className="py-2">{elective.prerequisites.length ? elective.prerequisites.map(value => <Badge key={value} variant="red" size="xs">{value}</Badge>) : <span className="text-xs text-[#8892a4]">{catalogueValue(elective.prerequisites, elective.data_verified)}</span>}</td>)}</tr>
        <tr className="border-b border-[#2d3748]/50"><td className="py-2 text-xs text-[#8892a4]">Interests</td>{comparisons.map(elective => elective && <td key={elective.id} className="py-2"><div className="flex flex-wrap gap-1">{elective.suitable_interests.map(value => <Badge key={value} variant="indigo" size="xs">{value}</Badge>)}</div></td>)}</tr>
        <tr><td className="py-2 text-xs text-[#8892a4]">Skills gained</td>{comparisons.map(elective => elective && <td key={elective.id} className="py-2">{elective.skills_gained.length ? <div className="flex flex-wrap gap-1">{elective.skills_gained.map(value => <Badge key={value} variant="green" size="xs">{value}</Badge>)}</div> : <span className="text-xs text-[#8892a4]">{catalogueValue(elective.skills_gained, elective.data_verified)}</span>}</td>)}</tr>
        <tr><td className="py-2 text-xs text-[#8892a4]">Learning materials</td>{comparisons.map(e => e && <td key={e.id} className="py-2 text-xs"><Link className="text-cyan-300 hover:text-white" to={`/materials?electiveId=${encodeURIComponent(e.id)}`}>{resourcesStatus === 'loading' || resourcesStatus === 'idle' ? 'Loading…' : `${resourcesForElective(e.id, resources?.resources ?? []).length} curated resource(s)`} <ExternalLink className="inline h-3 w-3" /></Link></td>)}</tr>
        <tr><td className="py-2 text-xs text-[#8892a4]">Details</td>{comparisons.map(e => e && <td key={e.id} className="py-2 text-xs"><Link to={`/electives/${e.id}`} className="text-cyan-300 hover:text-white">Open details</Link></td>)}</tr>
      </tbody></table></div>}
      <p className="mt-3 text-[11px] text-[#8892a4]">Catalogue fields marked unverified are provisional. Confirm course details with the official department handbook before making enrollment decisions.</p>
    </div>
  )
}

function parseIds(value: string | null) {
  return [...new Set((value ?? '').split(',').map(id => id.trim()).filter(Boolean))].slice(0, 4)
}
