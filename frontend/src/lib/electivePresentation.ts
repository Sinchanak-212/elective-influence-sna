import type { Elective, LearningResource } from './api'

/** Shared wording for nullable and empty catalogue fields. */
export function catalogueValue(value: string | number | string[] | null | undefined, verified: boolean): string {
  if (Array.isArray(value)) return value.length ? value.join(', ') : verified ? 'Not available' : 'Institution-specific field unavailable'
  if (value == null || value === '') return verified ? 'Not available' : 'Institution-specific field unavailable'
  return String(value)
}

/** Related means shared exploratory interest tags, not equivalent coursework. */
export function relatedElectives(elective: Elective, catalogue: Elective[]): Elective[] {
  const tags = new Set(elective.suitable_interests.map(tag => tag.trim().toLocaleLowerCase()).filter(Boolean))
  return catalogue.filter(candidate => candidate.id !== elective.id && candidate.suitable_interests.some(
    tag => tags.has(tag.trim().toLocaleLowerCase()),
  ))
}

/** The resource catalogue is authoritative for external materials mapping. */
export function resourcesForElective(electiveId: string, resources: LearningResource[]): LearningResource[] {
  return resources.filter(resource => resource.elective_ids.includes(electiveId))
}
