import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, isApiError, type PlannerProfile } from '../lib/api'
import { getOrCreateToken, clearToken } from '../lib/token'
import { useApi } from '../hooks/useApi'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { LoadingState } from '../components/ui/States'
import { AlertTriangle, Trash2, Save, ExternalLink } from 'lucide-react'
import { catalogueValue } from '../lib/electivePresentation'

type Step = 'loading' | 'setup' | 'ready' | 'error'
const BRANCHES = ['CSE', 'ECE', 'ME', 'EE', 'IT', 'CE', 'Other']
const YEARS = ['1', '2', '3', '4']
const BOOKMARK_KEY = 'eia_learning_resource_bookmarks'
function bookmarks(): string[] { try { return JSON.parse(localStorage.getItem(BOOKMARK_KEY) ?? '[]') } catch { return [] } }

export function MyPlanner() {
  const catalogue = useApi(() => api.electives.list())
  const resources = useApi(() => api.resources.list())
  const [step, setStep] = useState<Step>('loading')
  const [profile, setProfile] = useState<PlannerProfile | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [saving, setSaving] = useState(false)
  const [alias, setAlias] = useState('')
  const [branch, setBranch] = useState('')
  const [year, setYear] = useState('')
  const [interests, setInterests] = useState<string[]>([])
  const [preferred, setPreferred] = useState<string[]>([])
  const [preferredTopics, setPreferredTopics] = useState<string[]>([])
  const [preferredSkills, setPreferredSkills] = useState<string[]>([])
  const [completed, setCompleted] = useState<string[]>([])
  const [savedResources, setSavedResources] = useState(bookmarks)
  const token = getOrCreateToken()
  const tags = useMemo(() => [...new Set(catalogue.data?.electives.flatMap(item => item.suitable_interests) ?? [])].sort(), [catalogue.data])

  async function refresh() {
    try {
      const p = await api.planner.get(token)
      setProfile(p); setAlias(p.alias ?? ''); setBranch(p.branch ?? ''); setYear(p.year ?? '')
      setInterests(p.interests); setPreferred(p.preferred_subject_areas); setPreferredTopics(p.preferred_topics ?? []); setPreferredSkills(p.preferred_skills ?? []); setCompleted(p.completed_electives); setStep('ready')
    } catch (error) {
      if (isApiError(error) && error.status === 404) setStep('setup')
      else { setErrorMsg(isApiError(error) ? error.message : 'Could not load your planner.'); setStep('error') }
    }
  }
  useEffect(() => { void refresh() }, [])

  async function saveProfile() {
    setSaving(true); setErrorMsg('')
    try {
      const body = { token, alias: alias || null, branch: branch || null, year: year || null, interests, preferred_subject_areas: preferred, preferred_topics: preferredTopics, preferred_skills: preferredSkills, completed_electives: completed }
      if (profile) await api.planner.update(token, body)
      else await api.planner.create(body)
      await refresh()
    } catch (error) { setErrorMsg(isApiError(error) ? error.message : 'Could not save your planner.') }
    finally { setSaving(false) }
  }
  async function removeShortlist(id: string) {
    if (!profile) return
    try { const next = profile.shortlisted_electives.filter(value => value !== id); await api.planner.updateShortlist(token, next); await refresh() }
    catch (error) { setErrorMsg(isApiError(error) ? error.message : 'Could not remove this elective.') }
  }
  async function removeComparison(index: number) {
    try { await api.planner.removeComparison(token, index); await refresh() }
    catch (error) { setErrorMsg(isApiError(error) ? error.message : 'Could not remove comparison.') }
  }
  async function setChoiceCategory(id: string, category: 'first_preference' | 'preferred' | 'backup') {
    try { await api.planner.setShortlistCategory(token, id, category); await refresh() }
    catch (error) { setErrorMsg(isApiError(error) ? error.message : 'Could not save this preference category.') }
  }
  async function deleteProfile() {
    if (!window.confirm('Delete your planner profile, shortlist and saved comparisons?')) return
    await api.planner.delete(token); clearToken(); window.location.reload()
  }
  function toggle(list: string[], setList: (v: string[]) => void, value: string) { setList(list.includes(value) ? list.filter(item => item !== value) : [...list, value]) }

  if (step === 'loading') return <LoadingState message="Loading your planner…" />
  const electiveName = (id: string) => catalogue.data?.electives.find(item => item.id === id)?.name ?? `${id} (no longer in catalogue)`
  const saved = resources.data?.resources.filter(item => savedResources.includes(item.id)) ?? []
  return <div>
    <PageHeader title="My Planner" description="Your pseudonymous elective assistant" />
    <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" /><p className="text-xs text-amber-200/80">Your planner is identified by a random browser token. <strong>This is not a secure authenticated account</strong>; the server stores profile data in one JSON file. Clearing browser storage can disconnect this browser from it. Do not enter your real student ID or personal details.</p></div>
    {errorMsg && <p role="alert" className="mb-3 rounded border border-red-500/30 p-2 text-xs text-red-300">{errorMsg}</p>}
    {(step === 'setup' || step === 'ready') && <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>{step === 'setup' ? 'Create planner' : 'Preferences'}</CardTitle><Button size="sm" onClick={saveProfile} disabled={saving}><Save className="h-3 w-3" />{saving ? 'Saving…' : step === 'setup' ? 'Create planner' : 'Save changes'}</Button></CardHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-[#8892a4]">Alias (optional)<input value={alias} onChange={e => setAlias(e.target.value)} maxLength={40} className="mt-1 w-full rounded border border-[#2d3748] bg-[#0d1117] p-2 text-sm text-[#e2e8f0]" /></label>
          <label className="text-xs text-[#8892a4]">Branch context<select value={branch} onChange={e => setBranch(e.target.value)} className="mt-1 w-full rounded border border-[#2d3748] bg-[#0d1117] p-2 text-sm text-[#e2e8f0]"><option value="">Not set</option>{BRANCHES.map(value => <option key={value}>{value}</option>)}</select></label>
          <label className="text-xs text-[#8892a4]">Year context<select value={year} onChange={e => setYear(e.target.value)} className="mt-1 w-full rounded border border-[#2d3748] bg-[#0d1117] p-2 text-sm text-[#e2e8f0]"><option value="">Not set</option>{YEARS.map(value => <option key={value}>{value}</option>)}</select></label>
        </div>
        <TagPicker title="Interests" values={interests} options={tags} onToggle={value => toggle(interests, setInterests, value)} />
        <TagPicker title="Preferred subject tags" values={preferred} options={tags} onToggle={value => toggle(preferred, setPreferred, value)} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2"><TagEditor title="Preferred topics" values={preferredTopics} onChange={setPreferredTopics} /><TagEditor title="Preferred skills" values={preferredSkills} onChange={setPreferredSkills} /></div>
        <div className="mt-4"><p className="mb-2 text-xs text-[#cbd5e1]">Completed electives</p><div className="grid gap-2 sm:grid-cols-2">{(catalogue.data?.electives ?? []).map(item => <label key={item.id} className="flex items-center gap-2 text-xs text-[#cbd5e1]"><input type="checkbox" checked={completed.includes(item.id)} onChange={() => toggle(completed, setCompleted, item.id)} className="accent-violet-500" />{item.name}</label>)}</div></div>
        {profile && <Button variant="danger" size="sm" className="mt-4" onClick={deleteProfile}><Trash2 className="h-3.5 w-3.5" />Delete planner</Button>}
      </Card>
      <Card><CardHeader><CardTitle>Shortlist ({profile?.shortlisted_electives.length ?? 0})</CardTitle></CardHeader>{!profile?.shortlisted_electives.length ? <p className="text-xs text-[#8892a4]">No electives saved. Find matches or explore the catalogue. Use Add to shortlist on an elective or Finder result; this list is saved with your planner.</p> : <ul className="space-y-2">{profile.shortlisted_electives.map(id => { const item = catalogue.data?.electives.find(e => e.id === id); return <li key={id} className="rounded border border-[#2d3748] p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><Link to={`/electives/${id}`} className="text-cyan-300 hover:text-white">{electiveName(id)}</Link><div className="flex gap-3 text-xs"><Link to={`/materials?electiveId=${encodeURIComponent(id)}`} className="text-cyan-300">Materials</Link><Link to={`/compare?ids=${encodeURIComponent(profile.shortlisted_electives.slice(0,4).join(','))}`} className="text-cyan-300">Compare shortlist</Link><button onClick={() => void removeShortlist(id)} className="text-red-300">Remove</button></div></div><p className="mt-1 text-xs text-[#8892a4]">{catalogueValue(item?.description, item?.data_verified ?? false)}</p><p className="mt-1 text-[11px] text-[#8892a4]">{catalogueValue(item?.suitable_interests, item?.data_verified ?? false)}</p><label className="mt-2 block text-xs text-[#8892a4]">Preference category<select aria-label={`Preference category for ${electiveName(id)}`} value={profile.choice_categories?.[id] ?? 'preferred'} onChange={e => void setChoiceCategory(id, e.target.value as 'first_preference' | 'preferred' | 'backup')} className="ml-2 rounded border border-[#2d3748] bg-[#0d1117] p-1 text-[#cbd5e1]"> <option value="first_preference">First preference</option><option value="preferred">Other preferred choice</option><option value="backup">Backup</option></select></label></li>})}</ul>}</Card>
      <Card><CardHeader><CardTitle>Saved comparisons</CardTitle></CardHeader>{!profile?.saved_comparisons.length ? <p className="text-xs text-[#8892a4]">No comparisons saved yet. Save one from Compare Electives.</p> : <ul className="space-y-2">{profile.saved_comparisons.map((comparison, index) => <li key={`${index}-${comparison.join('-')}`} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#2d3748] p-2 text-xs"><span>{comparison.map(electiveName).join(' · ')}</span><div className="flex gap-3"><Link to={`/compare?ids=${encodeURIComponent(comparison.join(','))}`} className="text-cyan-300">Open comparison</Link><button onClick={() => void removeComparison(index)} className="text-red-300">Remove</button></div></li>)}</ul>}</Card>
      <Card><CardHeader><CardTitle>Bookmarked resources</CardTitle></CardHeader>{saved.length === 0 ? <p className="text-xs text-[#8892a4]">No resources bookmarked in this browser. Bookmarks are stored locally, separately from this planner profile.</p> : <ul className="space-y-2">{saved.map(item => <li key={item.id} className="flex items-center justify-between gap-3 text-xs"><a href={item.url} target="_blank" rel="noopener noreferrer" className="text-cyan-300">{item.title} <ExternalLink className="inline h-3 w-3" /></a><button onClick={() => { const next = savedResources.filter(id => id !== item.id); setSavedResources(next); localStorage.setItem(BOOKMARK_KEY, JSON.stringify(next)) }} className="text-red-300">Remove</button></li>)}</ul>}</Card>
      {profile && <Card><CardHeader><CardTitle>Planning summary</CardTitle></CardHeader><div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4"><Summary label="Shortlisted" value={profile.shortlisted_electives.length} /><Summary label="Completed" value={profile.completed_electives.length} /><Summary label="Saved comparisons" value={profile.saved_comparisons.length} /><Summary label="Bookmarked resources" value={savedResources.length} /></div><p className="mt-3 text-xs text-[#8892a4]">Electives explored are not tracked. Bookmarks are saved in this browser; profile, shortlist and comparisons are saved on the server.</p></Card>}
    </div>}
  </div>
}

function Summary({label,value}:{label:string;value:number}) { return <div className="rounded border border-[#2d3748] p-3"><p className="text-xs text-[#8892a4]">{label}</p><p className="mt-1 text-xl font-semibold text-[#e2e8f0]">{value}</p></div> }
function TagEditor({title,values,onChange}:{title:string;values:string[];onChange:(v:string[])=>void}) { const [value,setValue]=useState(''); function add(){const next=value.split(',').map(v=>v.trim().toLowerCase()).filter(Boolean);onChange([...new Set([...values,...next])]);setValue('')} return <div><label className="text-xs text-[#8892a4]">{title}<span className="mt-1 flex gap-2"><input value={value} onChange={e=>setValue(e.target.value)} onKeyDown={e=>e.key==='Enter'&&(e.preventDefault(),add())} placeholder="Type tags, comma separated" className="min-w-0 flex-1 rounded border border-[#2d3748] bg-[#0d1117] p-2 text-sm text-[#e2e8f0]"/><button type="button" onClick={add} className="text-cyan-300">Add</button></span></label><div className="mt-1 flex flex-wrap gap-1">{values.map(v=><button type="button" key={v} onClick={()=>onChange(values.filter(x=>x!==v))} className="rounded-full border border-[#2d3748] px-2 py-1 text-xs text-[#cbd5e1]">{v} ×</button>)}</div></div> }

function TagPicker({ title, values, options, onToggle }: { title: string; values: string[]; options: string[]; onToggle: (value: string) => void }) {
  return <div className="mt-4"><p className="mb-2 text-xs text-[#cbd5e1]">{title}</p>{options.length ? <div className="flex flex-wrap gap-2">{options.map(value => <button key={value} type="button" aria-pressed={values.includes(value)} onClick={() => onToggle(value)} className={`rounded-full border px-2 py-1 text-xs ${values.includes(value) ? 'border-violet-400 bg-violet-400/10 text-violet-200' : 'border-[#2d3748] text-[#8892a4]'}`}>{value}</button>)}</div> : <p className="text-xs text-[#8892a4]">No verified subject tags are available.</p>}</div>
}
