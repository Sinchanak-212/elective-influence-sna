# Final Research Report — Elective Influence Analytics

## Abstract

This exploratory, cross-sectional study describes elective preferences, self-reported discussion, and academic associations in a convenience sample of engineering survey response records. The prepared export contains 61 response rows: one Law response is retained in the prepared data but excluded from engineering analyses, leaving 60 engineering response records. All 60 are eligible for the profile-similarity graph. They cannot be verified as 60 distinct people: 32 source IDs are missing and no identity crosswalk is available.

The undirected graph connects response cases whose exact-match profile score is positive and meets a threshold. Production weights are preferred subject 0.50, branch 0.20, primary reason 0.20, and year 0.10. The current target-average-degree heuristic selects 0.60, producing 114 edges, density 0.064407, 11 components, largest component 10, and no isolates. At 0.60 the 50 predefined Louvain runs agree completely at displayed precision (median pairwise ARI and NMI both 1.000). This is computational repeatability conditional on the constructed graph, not evidence that groups are real social communities. Threshold and alternative-weight analyses show that graph structure depends on modeling choices.

The self-reported discussion versus best-friend same-elective table has 60 complete pairs, sample odds ratio 2.103, two-sided Fisher p=0.2789, and Cramer's V=0.1747. No statistically significant association was detected at 0.05. Of three exploratory ordinal Spearman comparisons, only final-score range versus academic outcome remains below 0.05 after Holm adjustment (n=44, rho=0.400, adjusted p=0.0222, paired-bootstrap 95% CI [0.057, 0.710]). The small, self-reported, cross-sectional dataset and unverified person-level independence preclude causal, population-wide, friendship, or actual social-influence conclusions.

## 1. Introduction and objectives

Elective choice can depend on course attributes, student interests, academic context, and reported discussion. Prior work studies elective choice with choice models and recommendation systems, while social-network research distinguishes similarity among actors from observed ties and influence processes. This project brings survey summaries, profile-similarity analysis, uncertainty summaries, and a student-facing catalogue assistant into one application. Its analyses are exploratory; they do not estimate a causal effect of peers on elective choice.

The operational questions below are reconstructed from the implemented analyses; the repository does not establish that they were preregistered:

1. What elective preferences, self-reported discussion, and academic response patterns appear in the available engineering response records?
2. What graph structure results when response cases are connected by the documented weighted exact-match profile score at the current and comparison thresholds?
3. How do graph metrics, communities, and centrality rankings vary across observed thresholds and approved alternative weights, and how repeatable is Louvain under 50 predefined seeds?
4. Is self-reported discussion status associated with a respondent's report that their best friend chose the same elective?
5. What exploratory associations appear among rankable self-reported final-score range, academic outcome, and study-hour categories?

The Elective Finder is a separate software feature. It applies a rule-based matcher to provisional catalogue tags; it is not a research outcome or validated recommender model.

## 2. Related literature and research positioning

### 2.1 Elective choice and recommendation

Sinha et al. (2021) studied elective attribute trade-offs among Indian MBA students using conjoint/card-sort methods. Esteban, Zafra, and Romero (2020) presented a hybrid multi-criteria elective recommendation system combining student and course information, evaluated using a larger university dataset. These works motivate attention to elective attributes and student support, but their populations, methods, and evidence differ from this project. The current Finder uses exact tag overlap in a five-entry provisional catalogue and has no independent relevance labels, enrollment outcomes, or accuracy evaluation.

### 2.2 Similarity, homophily, observed ties, and influence

McPherson, Smith-Lovin, and Cook (2001) review homophily in observed social ties. Similarity and ties are different constructs: this project computes similarity from four response attributes but collects no source-target friendship nominations. Aral, Muchnik, and Sundararajan (2009) show why observed similarity and behavioral clustering can be confounded with homophily when identifying influence. This project has neither observed ties nor repeated measures of network and behavior, so it cannot identify homophily processes or peer influence.

### 2.3 Network choice and academic peer research

Pink, Kretschmer, and Leszczensky (2020) discuss stochastic actor-oriented models for joint network and behavior evolution. Lomi et al. (2011) examine academic performance with longitudinal social-network data. These are useful design comparisons for future research: the present one-wave survey has neither verified relationships nor repeated network and behavior observations.

### 2.4 Community detection

Louvain is a heuristic modularity-optimization method (Blondel et al., 2008). The separate Greedy Modularity result follows the Clauset-Newman-Moore modularity maximization approach (Clauset, Newman, & Moore, 2004). Comparing algorithms on one modeled graph is descriptive, not independent validation of community meaning. Repeating Louvain across seeds assesses computational stability conditional on the graph and implementation.

### 2.5 Gap and contribution

The defensible contribution is an integrated exploratory workflow that keeps profile similarity, self-reported peer discussion, academic associations, and student-facing catalogue matching distinct; reports denominator and uncertainty information; and exposes aggregate robustness summaries through a dashboard. This is a project contribution, not a claim of methodological novelty or proof of a social process. The reviewed sources do not establish a comprehensive literature review or a field-wide research gap.

