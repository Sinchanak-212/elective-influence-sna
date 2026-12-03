# Elective Assistant catalogue and data boundaries

The five existing elective records live in `data/catalogue/electives.json` and remain provisional until confirmed against the institution's official handbook. Their descriptions, course codes, difficulty, workload, assessment, prerequisites, topics and skills are still unverified. Suitable-interest tags are existing exploratory labels used by the rule-based finder; they are not official subject categories.

Curated third-party learning materials are stored separately in `data/catalogue/learning_resources.json`. Each entry links to an official provider page and records an external-resource topic mapping, suggested learning level, prerequisite note, resource type, cost/certification note, source URL and verification date. A suggested level is a local library classification; provider difficulty is shown separately only when the provider states one.

## Resources checked 2026-12-03

| Existing elective | Official resource | Provider | Notes |
|---|---|---|---|
| Machine Learning | [Machine Learning Crash Course](https://developers.google.com/machine-learning/crash-course/) | Google for Developers | Official prerequisite guidance; free resource. |
| Data Structures and Algorithms | [6.006 Introduction to Algorithms](https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/) | MIT OpenCourseWare | Syllabus lists Python and discrete mathematics prerequisites; OCW is free and does not award certificates. |
| Computer Networks | [Computer Networks and Internet Protocol](https://onlinecourses.nptel.ac.in/noc26_cs35/preview) | NPTEL / SWAYAM | The course page covers network architecture and protocols. No prerequisite was listed on that page when checked. |
| Embedded Systems | [Introduction to Embedded System Design](https://onlinecourses.nptel.ac.in/e-learning/preview/noc26_cs22) | NPTEL / SWAYAM | Course page lists basic electronics, digital electronics and C programming as prerequisites. |
| Database Management Systems | [Data Base Management System](https://onlinecourses.nptel.ac.in/e-learning/preview/noc25_cs145) | NPTEL / SWAYAM, IIT Kharagpur | Course page lists programming, data structures and algorithms as prerequisites. |

SWAYAM's [NPTEL coordinator information](https://swayam.gov.in/nc_details/NPTEL) says learning is free and the optional proctored certification exam has a fee. [SWAYAM's course policy](https://swayam.gov.in/about) describes certification exams as fee-based. The app does not state exam prices or active enrollment dates because they can change by course/session.

These external resources do not establish what an institution teaches in its corresponding elective. No learning path is shown yet because each catalogue entry has only one curated resource. Resource bookmarks are browser-local and separate from the server-side planner.

## API and storage

- `GET /api/resources` lists the curated resource catalogue; `?elective_id=EL001` filters by existing elective ID.
- `GET /api/electives/{id}/materials` returns external resources mapped to that elective.
- Planner comparisons can be removed with `DELETE /api/planner/profile/{token}/comparisons/{index}`.
- The planner is a pseudonymous JSON-file store, not an authenticated student account; it is not designed for multi-server or concurrent production deployment.

To verify institution-specific facts, provide the official course handbook/syllabus for these five electives. Until then, those fields remain unverified.
