import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import {
  api,
  isApiError,
  type Elective,
  type ElectiveRoadmap,
  type PlannerProfile,
  type RoadmapTopicStatus,
} from '../lib/api'
import { getOrCreateToken } from '../lib/token'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { LoadingState, ErrorState, EmptyState } from '../components/ui/States'
import {
  BookmarkPlus,
  Trash2,
  GitCompare,
  BookOpen,
  ExternalLink,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Clock,
  Circle,
} from 'lucide-react'

const STATUS_LABELS: Record<RoadmapTopicStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
}

const SOURCE_BADGES: Record<string, { label: string; variant: 'green' | 'amber' | 'indigo' }> = {
  catalogue: { label: 'Official Syllabus', variant: 'green' },
  provisional_catalogue: { label: 'Provisional Syllabus', variant: 'amber' },
  supplementary: { label: 'Supplementary', variant: 'indigo' },
}

export function MyPlanner() {
  const { data: catalogue, status: catStatus, error: catError } = useApi(() => api.electives.list())
  const [profile, setProfile] = useState<PlannerProfile | null>(null)
  const [profileStatus, setProfileStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [activeElectiveId, setActiveElectiveId] = useState<string | null>(null)
  const [roadmaps, setRoadmaps] = useState<Record<string, ElectiveRoadmap>>({})
  const [roadmapLoading, setRoadmapLoading] = useState(false)
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({
    prerequisites: true,
    foundational: true,
    core: true,
  })
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const token = getOrCreateToken()

  useEffect(() => {
    let active = true
    api.planner.get(token).then(saved => {
      if (!active) return
      setProfile(saved)
      setProfileStatus('ready')
      if (saved.shortlisted_electives.length > 0) {
        setActiveElectiveId(prev => prev ?? saved.shortlisted_electives[0])
      }
    }).catch(err => {
      if (!active) return
      if (isApiError(err) && err.status === 404) {
        setProfileStatus('missing')
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load planner')
        setProfileStatus('error')
      }
    })
    return () => { active = false }
  }, [token])

  // Load roadmaps for all shortlisted electives so overview progress bars are accurate
  useEffect(() => {
    if (!profile || profile.shortlisted_electives.length === 0) return
    let active = true
    setRoadmapLoading(true)
    Promise.all(
      profile.shortlisted_electives.map(eid =>
        api.planner.getRoadmap(token, eid).then(rm => [eid, rm] as const)
      )
    )
      .then(entries => {
        if (!active) return
        setRoadmaps(Object.fromEntries(entries))
      })
      .catch(err => {
        if (!active) return
        setErrorMsg(err instanceof Error ? err.message : 'Could not load learning roadmap')
      })
      .finally(() => {
        if (active) setRoadmapLoading(false)
      })
    return () => { active = false }
  }, [profile?.shortlisted_electives.join(','), token])

  async function ensureProfile(): Promise<PlannerProfile> {
    if (profile) return profile
    await api.planner.create({
      token,
      alias: null,
      branch: null,
      year: null,
      interests: [],
      preferred_subject_areas: [],
      preferred_topics: [],
      preferred_skills: [],
      completed_electives: [],
    })
    const created = await api.planner.get(token)
    setProfile(created)
    setProfileStatus('ready')
    return created
  }

  async function addElective(electiveId: string) {
    setBusyId(electiveId)
    setErrorMsg(null)
    try {
      const current = await ensureProfile()
      if (current.shortlisted_electives.includes(electiveId)) return
      const next = [...current.shortlisted_electives, electiveId]
      await api.planner.updateShortlist(token, next)
      const updated = await api.planner.get(token)
      setProfile(updated)
      setActiveElectiveId(electiveId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add elective')
    } finally {
      setBusyId(null)
    }
  }

  async function removeElective(electiveId: string) {
    if (!profile) return
    setBusyId(electiveId)
    setErrorMsg(null)
    try {
      const next = profile.shortlisted_electives.filter(id => id !== electiveId)
      await api.planner.updateShortlist(token, next)
      const updated = await api.planner.get(token)
      setProfile(updated)
      if (activeElectiveId === electiveId) {
        setActiveElectiveId(next[0] ?? null)
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove elective')
    } finally {
      setBusyId(null)
    }
  }

  async function updateTopicStatus(electiveId: string, topicId: string, status: RoadmapTopicStatus) {
    setBusyId(topicId)
    setErrorMsg(null)
    try {
      const updatedRoadmap = await api.planner.updateRoadmapProgress(token, electiveId, topicId, status)
      setRoadmaps(prev => ({ ...prev, [electiveId]: updatedRoadmap }))
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save topic progress')
    } finally {
      setBusyId(null)
    }
  }

  const selectedElectives = useMemo(() => {
    if (!catalogue?.electives || !profile) return []
    return profile.shortlisted_electives
      .map(id => catalogue.electives.find(e => e.id === id))
      .filter((e): e is Elective => Boolean(e))
  }, [catalogue, profile])

  const availableToAdd = useMemo(() => {
    if (!catalogue?.electives) return []
    const saved = new Set(profile?.shortlisted_electives ?? [])
    return catalogue.electives.filter(e => !saved.has(e.id))
  }, [catalogue, profile])

  const activeRoadmap = activeElectiveId ? roadmaps[activeElectiveId] : undefined

  if (catStatus === 'loading' || catStatus === 'idle' || profileStatus === 'loading') {
    return <LoadingState message="Loading your personalised learning roadmap…" />
  }
  if (catStatus === 'error') {
    return <ErrorState message={catError ?? 'Could not load elective catalogue'} />
  }

  return (
    <div>
      <PageHeader
        title="My Planner — Learning Roadmap"
        description="A structured, stage-by-stage preparation roadmap for your selected electives with persistent progress tracking."
        actions={
          selectedElectives.length >= 2 ? (
            <Link
              to="/compare"
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-3 py-1.5 text-xs text-cyan-200 hover:bg-cyan-400/20"
            >
              <GitCompare className="h-3.5 w-3.5" /> Compare Selected
            </Link>
          ) : undefined
        }
      />

      {errorMsg && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      {/* Selected Electives Overview */}
      {selectedElectives.length === 0 ? (
        <Card className="mb-5">
          <EmptyState message="No electives selected yet. Add an elective below or from Elective Finder to generate its 6-stage learning roadmap." />
        </Card>
      ) : (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {selectedElectives.map(e => {
            const rm = roadmaps[e.id]
            const pct = rm?.progress.completion_percentage ?? 0
            const isActive = activeElectiveId === e.id
            return (
              <div
                key={e.id}
                className={`rounded-xl border p-4 transition-colors ${
                  isActive
                    ? 'border-[#8b5cf6] bg-[#1c2333]'
                    : 'border-[#2d3748] bg-[#161b27] hover:border-[#4a5568]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveElectiveId(e.id)}
                    className="text-left"
                  >
                    <p className="text-sm font-semibold text-[#e2e8f0] hover:text-cyan-300">{e.name}</p>
                    <p className="mt-0.5 text-[11px] text-[#8892a4]">
                      {rm ? `${rm.progress.completed}/${rm.progress.total_topics} topics completed` : 'Loading progress…'}
                    </p>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === e.id}
                    onClick={() => removeElective(e.id)}
                    aria-label={`Remove ${e.name} from planner`}
                    className="rounded p-1 text-[#8892a4] hover:bg-white/5 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#0d1117]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#8b5cf6] to-[#22d3ee] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px]">
                  <span className="text-[#8892a4]">{pct}% complete</span>
                  <button
                    type="button"
                    onClick={() => setActiveElectiveId(e.id)}
                    className="font-medium text-cyan-300 hover:text-white"
                  >
                    {isActive ? 'Viewing roadmap' : 'Open roadmap →'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Active Elective Roadmap */}
      {roadmapLoading && !activeRoadmap && <LoadingState message="Building learning roadmap…" />}

      {activeRoadmap && (
        <div className="mb-6 space-y-4">
          {/* Readiness & Progress Summary */}
          <Card>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-[#e2e8f0]">{activeRoadmap.elective_name}</h2>
                  <Badge variant={activeRoadmap.data_verified ? 'green' : 'amber'} size="xs">
                    {activeRoadmap.data_verified ? 'Verified Syllabus' : 'Provisional Syllabus'}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-[#8892a4]">
                  {activeRoadmap.readiness_summary.note}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-xs">
                <div className="text-right">
                  <p className="text-lg font-bold text-[#22d3ee]">{activeRoadmap.progress.completion_percentage}%</p>
                  <p className="text-[#8892a4]">
                    {activeRoadmap.progress.completed} done · {activeRoadmap.progress.in_progress} in progress
                  </p>
                </div>
                <Link
                  to={`/electives/${activeRoadmap.elective_id}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#2d3748] px-2.5 py-1.5 text-xs text-cyan-300 hover:border-cyan-400/50"
                >
                  Details <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>

            <div className="mt-4 grid gap-3 border-t border-[#2d3748]/70 pt-3 text-xs sm:grid-cols-2">
              <div>
                <p className="font-medium text-[#cbd5e1]">Prerequisite readiness</p>
                <p className="mt-1 text-[#8892a4]">
                  {activeRoadmap.readiness_summary.prerequisites.length > 0
                    ? activeRoadmap.readiness_summary.prerequisites.join(' · ')
                    : 'No specific prerequisites listed in catalogue.'}
                </p>
              </div>
              <div>
                <p className="font-medium text-[#cbd5e1]">Skills to strengthen</p>
                <p className="mt-1 text-[#8892a4]">
                  {activeRoadmap.readiness_summary.skills_to_strengthen.length > 0
                    ? activeRoadmap.readiness_summary.skills_to_strengthen.join(' · ')
                    : 'No specific skills listed.'}
                </p>
              </div>
            </div>
          </Card>

          {/* 6 Stages */}
          <div className="space-y-3">
            {activeRoadmap.stages.map(stage => {
              const isOpen = expandedStages[stage.key] ?? false
              const stageDone = stage.topics.filter(t => t.status === 'completed').length
              return (
                <div key={stage.key} className="rounded-xl border border-[#2d3748] bg-[#1c2333]">
                  <button
                    type="button"
                    onClick={() => setExpandedStages(prev => ({ ...prev, [stage.key]: !isOpen }))}
                    className="flex w-full items-center justify-between p-4 text-left"
                  >
                    <div className="flex items-center gap-3">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 text-[#8892a4]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-[#8892a4]" />
                      )}
                      <div>
                        <p className="text-sm font-semibold text-[#e2e8f0]">
                          Stage {stage.stage_number}: {stage.title}
                        </p>
                        <p className="text-xs text-[#8892a4]">{stage.description}</p>
                      </div>
                    </div>
                    <span className="text-xs text-[#cbd5e1]">
                      {stageDone}/{stage.topics.length} completed
                    </span>
                  </button>

                  {isOpen && (
                    <div className="divide-y divide-[#2d3748]/70 border-t border-[#2d3748]">
                      {stage.topics.length === 0 ? (
                        <p className="p-4 text-xs italic text-[#8892a4]">
                          No topics mapped to this stage in the current catalogue.
                        </p>
                      ) : (
                        stage.topics.map(topic => {
                          const src = SOURCE_BADGES[topic.source] ?? SOURCE_BADGES.supplementary
                          return (
                            <div key={topic.id} className="p-4">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {topic.status === 'completed' ? (
                                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                    ) : topic.status === 'in_progress' ? (
                                      <Clock className="h-4 w-4 shrink-0 text-amber-400" />
                                    ) : (
                                      <Circle className="h-4 w-4 shrink-0 text-[#8892a4]" />
                                    )}
                                    <p className="text-sm font-medium text-[#e2e8f0]">{topic.title}</p>
                                    <Badge variant={src.variant} size="xs">{src.label}</Badge>
                                    {topic.estimated_time && (
                                      <span className="text-[11px] text-[#8892a4]">Est. {topic.estimated_time}</span>
                                    )}
                                  </div>
                                  <p className="mt-1.5 text-xs text-[#aab4c5]">{topic.explanation}</p>
                                  {topic.objectives.length > 0 && (
                                    <ul className="mt-2 space-y-0.5 text-xs text-[#8892a4]">
                                      {topic.objectives.map((obj, idx) => (
                                        <li key={idx}>• {obj}</li>
                                      ))}
                                    </ul>
                                  )}
                                  {topic.resources.length > 0 && (
                                    <div className="mt-2.5 flex flex-wrap gap-2">
                                      {topic.resources.map(res => (
                                        <a
                                          key={res.id}
                                          href={res.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 rounded border border-[#2d3748] bg-[#0d1117] px-2 py-1 text-[11px] text-cyan-300 hover:border-cyan-400/50 hover:text-white"
                                        >
                                          <BookOpen className="h-3 w-3" />
                                          {res.title} ({res.provider})
                                          <ExternalLink className="h-2.5 w-2.5" />
                                        </a>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                <div className="shrink-0">
                                  <select
                                    aria-label={`Progress status for ${topic.title}`}
                                    value={topic.status}
                                    disabled={busyId === topic.id}
                                    onChange={ev =>
                                      updateTopicStatus(
                                        activeRoadmap.elective_id,
                                        topic.id,
                                        ev.target.value as RoadmapTopicStatus
                                      )
                                    }
                                    className="rounded-lg border border-[#2d3748] bg-[#0d1117] px-2.5 py-1.5 text-xs text-[#e2e8f0]"
                                  >
                                    {(Object.keys(STATUS_LABELS) as RoadmapTopicStatus[]).map(st => (
                                      <option key={st} value={st}>{STATUS_LABELS[st]}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Add more electives */}
      {availableToAdd.length > 0 && (
        <Card>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#8892a4]">
            Add electives to your roadmap
          </p>
          <div className="flex flex-wrap gap-2">
            {availableToAdd.map(e => (
              <Button
                key={e.id}
                size="sm"
                variant="secondary"
                disabled={busyId === e.id}
                onClick={() => addElective(e.id)}
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-cyan-300" />
                {e.name}
              </Button>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
