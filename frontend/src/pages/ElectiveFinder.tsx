import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, isApiError } from '../lib/api'
import type { PlannerProfile, RecommendationItem, RecommendationsResponse } from '../lib/api'
import { getOrCreateToken } from '../lib/token'
import { useApi } from '../hooks/useApi'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { LoadingState, EmptyState, UnverifiedNote, InterpretationNote, ErrorState, DataUnavailableState } from '../components/ui/States'
import { Search, AlertTriangle, BookmarkPlus, Check, ExternalLink } from 'lucide-react'
import { catalogueValue } from '../lib/electivePresentation'

const BRANCHES = ['CSE', 'ECE', 'ME', 'EE', 'IT', 'CE', 'Other']
const YEARS = ['1', '2', '3', '4']
const LEARNING_PREFERENCES = ['Hands-on / Practical', 'Theoretical / Conceptual', 'Balanced']
const DIFFICULTY_PREFERENCES = ['Beginner-friendly', 'Intermediate', 'Advanced']

export function ElectiveFinder() {
  const catalogue = useApi(() => api.electives.list())
  const [branch, setBranch] = useState('')
  const [year, setYear] = useState('')
  const [interestInput, setInterestInput] = useState('')
  const [interests, setInterests] = useState<string[]>([])
  const [preferredAreas, setPreferredAreas] = useState<string[]>([])
  const [preferredTopics, setPreferredTopics] = useState<string[]>([])
  const [preferredSkills, setPreferredSkills] = useState<string[]>([])
  const [learningPreference, setLearningPreference] = useState('')
  const [difficultyPreference, setDifficultyPreference] = useState('')
  const [topicInput, setTopicInput] = useState('')
  const [skillInput, setSkillInput] = useState('')
  const [completed, setCompleted] = useState<string[]>([])
  const [profile, setProfile] = useState<PlannerProfile | null>(null)
  const [profileState, setProfileState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [profileError, setProfileError] = useState<string | null>(null)
  const [results, setResults] = useState<RecommendationItem[] | null>(null)
  const [responseMeta, setResponseMeta] = useState<RecommendationsResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)


  const interestOptions = useMemo(() => [...new Set(
    catalogue.data?.electives.flatMap(e => e.suitable_interests) ?? [],
  )].sort((a, b) => a.localeCompare(b)), [catalogue.data])
  const token = getOrCreateToken()

  useEffect(() => {
    let active = true
    api.planner.get(token).then(saved => {
      if (!active) return
      setProfile(saved)
      setBranch(saved.branch ?? '')
      setYear(saved.year ?? '')
      setInterests(saved.interests)
      setPreferredAreas(saved.preferred_subject_areas)
      setPreferredTopics(saved.preferred_topics ?? [])
      setPreferredSkills(saved.preferred_skills ?? [])
      setCompleted(saved.completed_electives)
      setProfileState('ready')
    }).catch(error => {
      if (!active) return
      if (isApiError(error) && error.status === 404) {
        setProfileState('missing')
      } else {
        setProfileError(errorMessage(error))
        setProfileState('error')
      }
    })
    return () => { active = false }
  }, [token])

  function addInterest() {
    const values = interestInput.split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
    if (values.length) setInterests(current => [...new Set([...current, ...values])])
    setInterestInput('')
  }

  function toggleArea(area: string) {
    setPreferredAreas(current => current.includes(area)
      ? current.filter(value => value !== area)
      : [...current, area])
  }

  function addTags(input: string, setter: React.Dispatch<React.SetStateAction<string[]>>, clear: () => void) {
    const values = input.split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
    if (values.length) setter(current => [...new Set([...current, ...values])])
    clear()
  }

  async function savePreferences() {
    if (!profile) return
    setSaveError(null)
    try {
      await api.planner.update(token, { token, alias: profile.alias, branch: branch || null, year: year || null, interests, preferred_subject_areas: preferredAreas, preferred_topics: preferredTopics, preferred_skills: preferredSkills, completed_electives: completed })
      setProfile(await api.planner.get(token))
    } catch (error) { setSaveError(errorMessage(error)) }
  }

  async function search() {
    setLoading(true)
    setErrorMsg(null)
    setSaveError(null)
    try {
      const response = await api.recommendations({
        branch: branch || undefined,
        year: year || undefined,
        interests,
        preferred_subject_areas: preferredAreas,
        preferred_topics: preferredTopics,
        preferred_skills: preferredSkills,
        learning_preference: learningPreference || undefined,
        difficulty_preference: difficultyPreference || undefined,
        completed_electives: completed,
        max_results: 8,
      })
      setResults(response.recommendations)
      setResponseMeta(response)
    } catch (error) {
      setErrorMsg(errorMessage(error))
      setResults(null)
      setResponseMeta(null)
    } finally {
      setLoading(false)
    }
  }

  async function saveToShortlist(electiveId: string) {
    if (profile?.shortlisted_electives.includes(electiveId)) return
    setSavingId(electiveId)
    setSaveError(null)
    try {
      let activeProfile = profile
      if (!activeProfile) {
        try {
          await api.planner.create({
            token,
            alias: null,
            branch: branch || null,
            year: year || null,
            interests,
            preferred_subject_areas: preferredAreas,
            completed_electives: completed,
            preferred_topics: preferredTopics,
            preferred_skills: preferredSkills,
          })
        } catch (error) {
          if (!isApiError(error) || error.status !== 409) throw error
        }
        activeProfile = await api.planner.get(token)
      }
      const nextIds = [...new Set([...activeProfile.shortlisted_electives, electiveId])]
      await api.planner.updateShortlist(token, nextIds)
      const refreshed = await api.planner.get(token)
      setProfile(refreshed)
      setProfileState('ready')
    } catch (error) {
      setSaveError(errorMessage(error))
    } finally {
      setSavingId(null)
    }
  }

  const canSearch = interests.length > 0 || preferredAreas.length > 0 || preferredTopics.length > 0 || preferredSkills.length > 0

  return (
    <div>
      <PageHeader
        title="Elective Finder"
        description="Transparent, rule-based matches from your interests and the available elective catalogue"
        actions={<div className="flex gap-2">{profile && <Button size="sm" variant="secondary" onClick={savePreferences}>Save preferences</Button>}</div>}
      />

      <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-100/80">
        Recommendations use catalogue tag overlap, not a predictive model. Catalogue records are provisional until verified against official course information. Add only a nickname if you choose to create a planner profile; do not enter a student ID or personal details.
      </div>

      {profileState === 'ready' && <p className="mb-3 text-xs text-[#8892a4]">Loaded your saved planner preferences. Save changes explicitly; shortlist actions also update the saved planner.</p>}
      {profileState === 'missing' && <p className="mb-3 text-xs text-[#8892a4]">No planner profile found. You can search without creating one; a pseudonymous profile is created only if you save an elective to your shortlist.</p>}
      {profileState === 'error' && <div className="mb-3 flex gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-100"><AlertTriangle className="h-4 w-4 shrink-0" />Saved preferences could not be loaded: {profileError}. You can still search using this form.</div>}

      <Card className="mb-5">
        <CardHeader><CardTitle>Your preferences</CardTitle></CardHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="finder-branch" className="mb-1 block text-xs text-[#8892a4]">Branch</label>
            <select id="finder-branch" value={branch} onChange={event => setBranch(event.target.value)} className="w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0] outline-none focus:border-[#8b5cf6]">
              <option value="">Any branch</option>{BRANCHES.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="finder-year" className="mb-1 block text-xs text-[#8892a4]">Year</label>
            <select id="finder-year" value={year} onChange={event => setYear(event.target.value)} className="w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0] outline-none focus:border-[#8b5cf6]">
              <option value="">Any year</option>{YEARS.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="finder-interests" className="mb-1 block text-xs text-[#8892a4]">Interests</label>
            <div className="flex gap-2">
              <input id="finder-interests" type="text" placeholder="e.g. AI, data, robotics" value={interestInput} onChange={event => setInterestInput(event.target.value)} onKeyDown={event => event.key === 'Enter' && addInterest()} className="flex-1 rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0] placeholder-[#8892a4] outline-none focus:border-[#8b5cf6]" />
              <Button size="sm" variant="secondary" onClick={addInterest}>Add</Button>
            </div>
            {interests.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{interests.map(value => <button key={value} type="button" aria-label={`Remove interest ${value}`} onClick={() => setInterests(current => current.filter(item => item !== value))} className="rounded-full border border-[#8b5cf6]/30 bg-[#8b5cf6]/10 px-2 py-0.5 text-xs text-[#a78bfa] hover:border-red-500/40 hover:text-red-400">{value} ×</button>)}</div>}
          </div>
        </div>

        <div className="mt-5">
          <p className="mb-2 text-xs font-medium text-[#cbd5e1]">Preferred subject tags <span className="font-normal text-[#8892a4]">(your preferred subject-area categories; optional and weighted more in the rule-based match)</span></p>
          {catalogue.status === 'loading' || catalogue.status === 'idle' ? <p className="text-xs text-[#8892a4]">Loading catalogue tags…</p> : catalogue.status === 'error' ? <p className="text-xs text-red-300">Catalogue tags unavailable. You can still search using typed interests.</p> : interestOptions.length === 0 ? <p className="text-xs text-[#8892a4]">No subject tags are listed yet.</p> : <div className="flex flex-wrap gap-2">{interestOptions.map(area => <button key={area} type="button" aria-pressed={preferredAreas.includes(area)} onClick={() => toggleArea(area)} className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${preferredAreas.includes(area) ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-200' : 'border-[#2d3748] text-[#8892a4] hover:text-[#e2e8f0]'}`}>{area}</button>)}</div>}
        </div>

        {/* Completed-electives selector removed in Phase 4. */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <TagEntry title="Preferred topics" value={topicInput} values={preferredTopics} onChange={setTopicInput} onAdd={() => addTags(topicInput, setPreferredTopics, () => setTopicInput(''))} onRemove={tag => setPreferredTopics(current => current.filter(item => item !== tag))} />
          <TagEntry title="Preferred skills" value={skillInput} values={preferredSkills} onChange={setSkillInput} onAdd={() => addTags(skillInput, setPreferredSkills, () => setSkillInput(''))} onRemove={tag => setPreferredSkills(current => current.filter(item => item !== tag))} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="finder-learning" className="mb-1 block text-xs text-[#8892a4]">Learning preference</label>
            <select id="finder-learning" value={learningPreference} onChange={event => setLearningPreference(event.target.value)} className="w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0] outline-none focus:border-[#8b5cf6]">
              <option value="">Any style</option>
              {LEARNING_PREFERENCES.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="finder-difficulty" className="mb-1 block text-xs text-[#8892a4]">Difficulty preference</label>
            <select id="finder-difficulty" value={difficultyPreference} onChange={event => setDifficultyPreference(event.target.value)} className="w-full rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0] outline-none focus:border-[#8b5cf6]">
              <option value="">Any difficulty</option>
              {DIFFICULTY_PREFERENCES.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#8892a4]">Topics and skills only match when catalogue records contain them. Branch and year are context only in the current matcher.</p>
          <Button onClick={search} disabled={loading || !canSearch}><Search className="h-4 w-4" />{loading ? 'Searching…' : 'Find Electives'}</Button>
        </div>
      </Card>

      {errorMsg && <div className="mb-4 flex gap-2 rounded-lg border border-red-500/20 bg-red-500/5 p-3"><AlertTriangle className="h-4 w-4 shrink-0 text-red-400" /><p className="text-xs text-red-300">{errorMsg}</p></div>}
      {saveError && <div className="mb-4 flex gap-2 rounded-lg border border-red-500/20 bg-red-500/5 p-3"><AlertTriangle className="h-4 w-4 shrink-0 text-red-400" /><p className="text-xs text-red-300">Could not update your shortlist: {saveError}</p></div>}
      {catalogue.status === 'unavailable' && <DataUnavailableState />}
      {loading && <LoadingState message="Matching your preferences against the catalogue…" />}

      {!loading && results !== null && <>
        {results.length === 0 ? <EmptyState message={responseMeta?.fallback_note ?? 'No matches found. Try another interest or subject tag.'} /> : <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-[#e2e8f0]">Suggested electives</h2><p className="text-xs text-[#8892a4]">{responseMeta?.count ?? results.length} matches · highest tag overlap first · not a validated ranking</p></div>
          <div className="space-y-3">{results.map(item => {
            const saved = profile?.shortlisted_electives.includes(item.elective_id) ?? false
            return <Card key={item.elective_id}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><Link to={`/electives/${item.elective_id}`} className="font-semibold text-[#e2e8f0] hover:text-cyan-300">{item.elective_name}<ExternalLink className="ml-1 inline h-3 w-3" /></Link>{item.code && <Badge variant="indigo" size="xs">{item.code}</Badge>}{!item.data_verified && <Badge variant="amber" size="xs">Provisional catalogue data</Badge>}<Badge variant="purple" size="xs">Tag score {item.score}</Badge></div>
                  <p className="mt-2 text-xs text-[#aab4c5]">{catalogueValue(item.description, item.data_verified)}</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-[#2d3748]/70 bg-[#0d1117]/60 p-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#22d3ee]">Why it's recommended</p>
                      <ul className="mt-1.5 space-y-1">{item.match_reasons.map((reason, index) => <li key={`${item.elective_id}-reason-${index}`} className="flex items-start gap-1.5 text-xs text-[#cbd5e1]"><span className="text-[#22d3ee]">✓</span>{reason}</li>)}</ul>
                    </div>
                    <div className="rounded-lg border border-[#2d3748]/70 bg-[#0d1117]/60 p-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">Strengths &amp; potential challenges</p>
                      {item.strengths && item.strengths.length > 0 && (
                        <ul className="mt-1.5 space-y-1">{item.strengths.map((s, idx) => <li key={`${item.elective_id}-str-${idx}`} className="flex items-start gap-1.5 text-xs text-emerald-200/90"><span>+</span>{s}</li>)}</ul>
                      )}
                      {item.challenges && item.challenges.length > 0 && (
                        <ul className="mt-1.5 space-y-1">{item.challenges.map((c, idx) => <li key={`${item.elective_id}-chl-${idx}`} className="flex items-start gap-1.5 text-xs text-amber-200/90"><span>!</span>{c}</li>)}</ul>
                      )}
                    </div>
                  </div>
                  {item.warnings.map((warning, index) => <p key={`${item.elective_id}-warning-${index}`} className="mt-2 flex items-start gap-1.5 text-xs text-amber-300"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{warning}</p>)}
                  <div className="mt-2 grid gap-1 text-xs text-[#8892a4] sm:grid-cols-3"><p><strong className="text-[#aab4c5]">Topics:</strong> {catalogueValue(item.topics, item.data_verified)}</p><p><strong className="text-[#aab4c5]">Skills:</strong> {catalogueValue(item.skills_gained, item.data_verified)}</p><p><strong className="text-[#aab4c5]">Prerequisites:</strong> {catalogueValue(item.prerequisites, item.data_verified)}</p></div>
                  <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant={saved ? 'secondary' : 'primary'} disabled={saved || savingId === item.elective_id} onClick={() => saveToShortlist(item.elective_id)}>{saved ? <><Check className="h-3.5 w-3.5" />Saved to planner</> : <><BookmarkPlus className="h-3.5 w-3.5" />{savingId === item.elective_id ? 'Saving…' : 'Add to shortlist'}</>}</Button><Link to={`/materials?electiveId=${encodeURIComponent(item.elective_id)}`} className="inline-flex items-center rounded-lg px-2 text-xs text-cyan-300 hover:text-white">Learning materials</Link><Link to={`/electives/${item.elective_id}`} className="inline-flex items-center rounded-lg px-2 text-xs text-cyan-300 hover:text-white">View details</Link></div>
                </div>
                <div className="shrink-0 text-left text-xs text-[#8892a4] sm:text-right"><div>Difficulty: {catalogueValue(item.difficulty_level, item.data_verified)}</div><div>Workload: {item.expected_workload_hours_per_week == null ? catalogueValue(null, item.data_verified) : `~${item.expected_workload_hours_per_week} hrs/week`}</div></div>
              </div>
            </Card>
          })}</div>
        </>}
        {responseMeta?.unverified_catalogue_note && <UnverifiedNote note={responseMeta.unverified_catalogue_note} />}
        {responseMeta?.methodology_note && <InterpretationNote note={responseMeta.methodology_note} />}
        {!responseMeta?.catalogue_available && <ErrorState message={responseMeta?.fallback_note ?? 'The catalogue is not available.'} />}
      </>}
      {catalogue.data && <p className="mt-4 text-[11px] text-[#8892a4]">{catalogue.data.catalogue_note}</p>}
    </div>
  )
}

function errorMessage(error: unknown) {
  return isApiError(error) ? error.message : error instanceof Error ? error.message : 'Request failed.'
}

function TagEntry({ title, value, values, onChange, onAdd, onRemove }: { title: string; value: string; values: string[]; onChange: (value: string) => void; onAdd: () => void; onRemove: (value: string) => void }) {
  return <div><label className="mb-1 block text-xs text-[#8892a4]">{title} (comma separated)</label><div className="flex gap-2"><input value={value} onChange={event => onChange(event.target.value)} onKeyDown={event => event.key === 'Enter' && onAdd()} className="min-w-0 flex-1 rounded-lg border border-[#2d3748] bg-[#0d1117] px-3 py-2 text-sm text-[#e2e8f0]" placeholder={`Add ${title.toLowerCase()}`} /><Button size="sm" variant="secondary" onClick={onAdd}>Add</Button></div><div className="mt-2 flex flex-wrap gap-1">{values.map(item => <button key={item} type="button" onClick={() => onRemove(item)} className="rounded-full border border-violet-400/30 px-2 py-0.5 text-xs text-violet-200">{item} ×</button>)}</div></div>
}
