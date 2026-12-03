import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'

export function About() {
  const { data } = useApi(() => api.analytics.overview())

  return (
    <div>
      <PageHeader
        title="About & Methodology"
        description="Research design, limitations, and privacy"
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Study Overview</CardTitle></CardHeader>
          <p className="text-sm text-[#8892a4] leading-relaxed">
            This dashboard presents an exploratory Social Network Analysis of elective preferences
            and self-reported peer discussion among engineering students. The active engineering
            analysis uses {data?.engineering_response_records ?? 'eligible'} response records;
            source identifiers are incomplete, so the number of distinct people is not verified.
          </p>
          <p className="mt-3 text-sm text-[#8892a4] leading-relaxed">
            {data
              ? `The active source contains ${data.total_source_response_rows} response rows, including ${data.excluded_non_engineering_records} non-engineering exclusion(s) and ${data.missing_source_student_id_count ?? 'an unreported number of'} missing source student IDs.`
              : 'Source-row, exclusion, and missing-identifier totals are unavailable until the research dataset is loaded.'}
          </p>
          <p className="mt-3 text-sm text-[#8892a4] leading-relaxed">
            The analysis covers four priority areas: (1) similarity network construction,
            (2) community detection, (3) peer discussion patterns, and (4) academic outcomes.
          </p>
        </Card>

        <Card>
          <CardHeader><CardTitle>Network Construction</CardTitle></CardHeader>
          <p className="text-sm text-[#8892a4] leading-relaxed">
            Edges connect respondents whose positive profile-similarity scores meet or exceed a configurable threshold.
            Profile similarity is a weighted combination of:
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {[
              { label: 'Preferred subject category', weight: '0.50' },
              { label: 'Branch', weight: '0.20' },
              { label: 'Primary reason', weight: '0.20' },
              { label: 'Year', weight: '0.10' },
            ].map(item => (
              <li key={item.label} className="flex items-center justify-between rounded border border-[#2d3748] px-3 py-1.5">
                <span className="text-[#8892a4]">{item.label}</span>
                <Badge variant="purple">{item.weight}</Badge>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-[#8892a4] leading-relaxed">
            The automatic threshold is computed from the observed positive pairwise scores by
            choosing the candidate graph whose average degree is closest to 4; ties prefer the
            higher, sparser threshold. Stability, density, community cohesion, and modularity
            are diagnostics only. The 0.50 threshold remains the manual primary comparison.
            This exploratory profile-similarity analysis does not identify friendships or
            establish peer influence.
          </p>
        </Card>

        <Card>
          <CardHeader><CardTitle>Important Limitations</CardTitle></CardHeader>
          <ul className="space-y-2 text-sm text-[#8892a4]">
            {[
              'Similarity edges are inferred from shared attributes, NOT observed friendships or peer-influence ties.',
              'The survey does not identify discussion partners — no observed peer-influence network can be constructed.',
              'The data are a convenience sample of self-reported, cross-sectional response records. Distinct people cannot be confirmed for records missing source student IDs; associations are not causal.',
              'Sparse expected counts prevent formal chi-square tests for most cross-tabulations.',
              'Spearman estimates are exploratory with permutation p-values.',
              'Community detection finds groups in the inferred similarity graph, not observed social groups.',
            ].map((point, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8b5cf6]" />
                {point}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader><CardTitle>Privacy & Data Handling</CardTitle></CardHeader>
          <ul className="space-y-2 text-sm text-[#8892a4]">
            {[
              'The analysis API omits names, emails, source student IDs, and timestamps. Network nodes use random response-case codes, not student identifiers.',
              'No identity crosswalk is created. Response-case codes do not verify that each row represents a distinct person.',
              'Raw source files and versioned analysis data are excluded from the repository.',
              'The student planner uses a client-generated pseudonymous token only.',
              'No real student IDs, names, or contact details should be stored in the planner.',
            ].map((point, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22d3ee]" />
                {point}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Elective Assistant Disclaimer</CardTitle></CardHeader>
          <p className="text-sm text-[#8892a4] leading-relaxed">
            The elective catalogue entries are placeholder records until verified against the
            institution's official syllabus or academic handbook. Fields shown as null have not
            been confirmed. The recommendation engine is rule-based (interest-tag overlap) and
            does not use machine learning. The research survey is not used as a predictive
            recommendation model. Recommendations are not scientifically validated and should be
            one input among several when choosing an elective.
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Tech Stack</CardTitle></CardHeader>
          <div className="flex flex-wrap gap-2">
            {['React 19', 'TypeScript', 'Vite', 'Tailwind CSS v4', 'Recharts', 'Cytoscape.js', 'React Router v6', 'FastAPI', 'Python 3.10'].map(t => (
              <Badge key={t} variant="indigo">{t}</Badge>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
