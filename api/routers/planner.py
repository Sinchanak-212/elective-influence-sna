"""
Student planner endpoints — pseudonymous elective assistant.

Storage design
--------------
Profiles are stored in a single JSON file at data/planner/profiles.json.
This is NOT a secure authentication system: it is a lightweight session store
suitable for a local development / research assistant context.

A profile is identified by a client-generated token (UUID).  The API never
issues tokens; it stores and retrieves whatever token the client sends.

Do NOT store:
  - Real student IDs or registration numbers.
  - Contact details, full names, or any other identifying information.

If you need real authentication or persistent multi-user storage, replace the
_load/_save functions below with a proper database and auth layer.  The API
contract (request/response shapes) is designed to be stable across that
migration.

Persistence note
----------------
The JSON file approach is appropriate for a single-server research tool with
a small number of users.  It is not appropriate for production multi-server
deployment or high-concurrency access.  For production: replace with SQLite
(via SQLAlchemy) or a lightweight hosted database.
"""

from __future__ import annotations

import json
import os
import re
import uuid
from pathlib import Path
from typing import Any, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator

ROOT = Path(__file__).resolve().parents[2]
PROFILES_PATH = Path(os.environ.get("EIA_PLANNER_PROFILES_PATH", ROOT / "data" / "planner" / "profiles.json"))
PROFILES_PATH.parent.mkdir(parents=True, exist_ok=True)

CATALOGUE_PATH = ROOT / "data" / "catalogue" / "electives.json"
RESOURCES_PATH = ROOT / "data" / "catalogue" / "learning_resources.json"

router = APIRouter(prefix="/api/planner", tags=["planner"])

# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------

_TOKEN_RE = re.compile(r"^[a-zA-Z0-9_\-]{8,64}$")


class ProfileCreate(BaseModel):
    """Fields required when creating a new profile."""
    token: str = Field(
        description=(
            "Client-generated pseudonymous token (UUID or similar). "
            "Do not use a real student ID or name."
        )
    )
    alias: Optional[str] = Field(default=None, max_length=40)
    branch: Optional[str] = Field(default=None, max_length=80)
    year: Optional[str] = Field(default=None, max_length=20)
    interests: List[str] = Field(default_factory=list)
    preferred_subject_areas: List[str] = Field(default_factory=list)
    preferred_topics: List[str] = Field(default_factory=list)
    preferred_skills: List[str] = Field(default_factory=list)
    completed_electives: List[str] = Field(default_factory=list)

    @field_validator("token")
    @classmethod
    def validate_token(cls, v: str) -> str:
        if not _TOKEN_RE.match(v):
            raise ValueError(
                "token must be 8–64 characters, alphanumeric with hyphens/underscores only"
            )
        return v


class ShortlistUpdate(BaseModel):
    elective_ids: List[str]


class ShortlistChoiceCategoryUpdate(BaseModel):
    category: str

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str) -> str:
        if value not in {"first_preference", "preferred", "backup"}:
            raise ValueError("category must be first_preference, preferred, or backup")
        return value


class RoadmapProgressUpdate(BaseModel):
    topic_id: str = Field(min_length=1, max_length=120)
    status: str

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        if value not in {"not_started", "in_progress", "completed"}:
            raise ValueError("status must be not_started, in_progress, or completed")
        return value


class ComparisonUpdate(BaseModel):
    elective_ids: List[str] = Field(description="2–4 elective IDs to compare")

    @field_validator("elective_ids")
    @classmethod
    def at_least_two(cls, v: list) -> list:
        if len(v) < 2:
            raise ValueError("Provide at least two elective IDs to compare")
        if len(v) > 4:
            raise ValueError("A comparison can contain at most four elective IDs")
        return v


# ---------------------------------------------------------------------------
# Storage helpers
# ---------------------------------------------------------------------------

def _load_profiles() -> dict[str, Any]:
    if not PROFILES_PATH.exists():
        return {}
    with PROFILES_PATH.open(encoding="utf-8") as fh:
        try:
            return json.load(fh)
        except json.JSONDecodeError:
            return {}


def _save_profiles(profiles: dict[str, Any]) -> None:
    with PROFILES_PATH.open("w", encoding="utf-8") as fh:
        json.dump(profiles, fh, ensure_ascii=False, indent=2)


def _get_or_404(token: str) -> dict[str, Any]:
    profiles = _load_profiles()
    if token not in profiles:
        raise HTTPException(
            status_code=404,
            detail={"error": "profile_not_found", "token": token},
        )
    return profiles[token]


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/profile", status_code=201)
async def create_profile(body: ProfileCreate):
    """
    Create a pseudonymous student profile.

    The token is supplied by the client — use a UUID generated in the browser.
    No real student ID, name, or contact detail should be sent.

    Returns 409 if the token already exists.
    """
    profiles = _load_profiles()
    if body.token in profiles:
        raise HTTPException(
            status_code=409,
            detail={"error": "token_already_exists", "token": body.token},
        )
    profile = {
        "token": body.token,
        "alias": body.alias,
        "branch": body.branch,
        "year": body.year,
        "interests": body.interests,
        "preferred_subject_areas": body.preferred_subject_areas,
        "preferred_topics": body.preferred_topics,
        "preferred_skills": body.preferred_skills,
        "completed_electives": body.completed_electives,
        "shortlisted_electives": [],
        "choice_categories": {},
        "saved_comparisons": [],
        "roadmap_progress": {},
    }
    profiles[body.token] = profile
    _save_profiles(profiles)
    return {"created": True, "token": body.token}


@router.get("/profile/{token}")
async def get_profile(token: str):
    """Retrieve a saved profile by its token."""
    return _get_or_404(token)


@router.patch("/profile/{token}")
async def update_profile(token: str, body: ProfileCreate):
    """
    Update profile fields.  Token in path must match body token.
    """
    if token != body.token:
        raise HTTPException(
            status_code=422,
            detail={"error": "token_mismatch"},
        )
    profiles = _load_profiles()
    if token not in profiles:
        raise HTTPException(
            status_code=404,
            detail={"error": "profile_not_found", "token": token},
        )
    existing = profiles[token]
    existing.update({
        "alias": body.alias,
        "branch": body.branch,
        "year": body.year,
        "interests": body.interests,
        "preferred_subject_areas": body.preferred_subject_areas,
        "preferred_topics": body.preferred_topics,
        "preferred_skills": body.preferred_skills,
        "completed_electives": body.completed_electives,
    })
    profiles[token] = existing
    _save_profiles(profiles)
    return {"updated": True, "token": token}


@router.delete("/profile/{token}", status_code=200)
async def delete_profile(token: str):
    """Delete a profile and all associated saved data."""
    profiles = _load_profiles()
    if token not in profiles:
        raise HTTPException(
            status_code=404,
            detail={"error": "profile_not_found", "token": token},
        )
    del profiles[token]
    _save_profiles(profiles)
    return {"deleted": True, "token": token}


# ---------------------------------------------------------------------------
# Shortlist
# ---------------------------------------------------------------------------

@router.put("/profile/{token}/shortlist")
async def update_shortlist(token: str, body: ShortlistUpdate):
    """Replace the shortlisted electives list for this profile."""
    profiles = _load_profiles()
    _get_or_404(token)
    elective_ids = list(dict.fromkeys(body.elective_ids))
    categories = profiles[token].setdefault("choice_categories", {})
    profiles[token]["choice_categories"] = {
        elective_id: categories.get(elective_id, "preferred")
        for elective_id in elective_ids
    }
    profiles[token]["shortlisted_electives"] = elective_ids
    _save_profiles(profiles)
    return {"token": token, "shortlisted_electives": profiles[token]["shortlisted_electives"]}


@router.put("/profile/{token}/shortlist/{elective_id}/category")
async def update_shortlist_category(token: str, elective_id: str, body: ShortlistChoiceCategoryUpdate):
    """Set a persisted preference category for one shortlisted elective."""
    profiles = _load_profiles()
    profile = _get_or_404(token)
    if elective_id not in profile.get("shortlisted_electives", []):
        raise HTTPException(status_code=404, detail={"error": "elective_not_shortlisted"})
    categories = profiles[token].setdefault("choice_categories", {})
    if body.category == "first_preference":
        for key, value in list(categories.items()):
            if value == "first_preference":
                categories[key] = "preferred"
    categories[elective_id] = body.category
    _save_profiles(profiles)
    return {"token": token, "elective_id": elective_id, "category": body.category, "choice_categories": categories}


@router.get("/profile/{token}/shortlist")
async def get_shortlist(token: str):
    """Return the shortlisted electives for this profile."""
    profile = _get_or_404(token)
    return {"token": token, "shortlisted_electives": profile.get("shortlisted_electives", [])}


# ---------------------------------------------------------------------------
# Comparisons
# ---------------------------------------------------------------------------

@router.post("/profile/{token}/comparisons")
async def save_comparison(token: str, body: ComparisonUpdate):
    """
    Save a set of elective IDs as a named comparison for this profile.
    Returns the index of the saved comparison.
    """
    profiles = _load_profiles()
    _get_or_404(token)
    comparisons: list = profiles[token].setdefault("saved_comparisons", [])
    comparisons.append(body.elective_ids)
    _save_profiles(profiles)
    return {"token": token, "comparison_index": len(comparisons) - 1, "elective_ids": body.elective_ids}


@router.get("/profile/{token}/comparisons")
async def get_comparisons(token: str):
    """Return all saved comparisons for this profile."""
    profile = _get_or_404(token)
    return {"token": token, "saved_comparisons": profile.get("saved_comparisons", [])}


@router.delete("/profile/{token}/comparisons/{comparison_index}")
async def delete_comparison(token: str, comparison_index: int):
    """Remove one saved comparison by its current zero-based list index."""
    profiles = _load_profiles()
    _get_or_404(token)
    comparisons = profiles[token].setdefault("saved_comparisons", [])
    if comparison_index < 0 or comparison_index >= len(comparisons):
        raise HTTPException(status_code=404, detail={"error": "comparison_not_found"})
    removed = comparisons.pop(comparison_index)
    _save_profiles(profiles)
    return {"token": token, "removed_comparison": removed, "saved_comparisons": comparisons}


# ---------------------------------------------------------------------------
# Personalised Elective Learning Roadmap
# ---------------------------------------------------------------------------

def _load_elective(elective_id: str) -> dict[str, Any]:
    if not CATALOGUE_PATH.exists():
        raise HTTPException(status_code=404, detail={"error": "elective_not_found"})
    with CATALOGUE_PATH.open(encoding="utf-8") as fh:
        electives = json.load(fh).get("electives", [])
    match = next((e for e in electives if e["id"] == elective_id), None)
    if match is None:
        raise HTTPException(status_code=404, detail={"error": "elective_not_found", "elective_id": elective_id})
    return match


def _load_elective_resources(elective_id: str) -> list[dict[str, Any]]:
    if not RESOURCES_PATH.exists():
        return []
    with RESOURCES_PATH.open(encoding="utf-8") as fh:
        resources = json.load(fh).get("resources", [])
    return [r for r in resources if elective_id in r.get("elective_ids", [])]


def _build_roadmap(elective: dict[str, Any], resources: list[dict[str, Any]], saved_progress: dict[str, str]) -> dict[str, Any]:
    eid = elective["id"]
    prereqs = elective.get("prerequisites", [])
    topics = elective.get("topics", [])
    skills = elective.get("skills_gained", [])
    career_areas = elective.get("career_areas", [])
    data_verified = bool(elective.get("data_verified", False))

    resource_refs = [
        {
            "id": r["id"],
            "title": r["title"],
            "provider": r["provider"],
            "url": r["url"],
            "resource_type": r["resource_type"],
            "cost_label": r["cost_label"],
            "source_kind": "curated_external",
        }
        for r in resources
    ]

    def make_topic(
        topic_id: str,
        title: str,
        explanation: str,
        objectives: list[str],
        source: str,
        estimated_time: str | None = None,
        attached_resources: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        return {
            "id": topic_id,
            "title": title,
            "explanation": explanation,
            "objectives": objectives,
            "estimated_time": estimated_time,
            "source": source,
            "resources": attached_resources or [],
            "status": saved_progress.get(topic_id, "not_started"),
        }

    # Split syllabus topics across Foundational (first 2), Core (middle), Advanced (last 2)
    foundational_topics = topics[:2]
    remaining = topics[2:]
    if len(remaining) > 2:
        core_topics = remaining[:-2]
        advanced_topics = remaining[-2:]
    else:
        core_topics = remaining
        advanced_topics = []

    stages: list[dict[str, Any]] = []

    # Stage 1: Prerequisites
    prereq_items = [
        make_topic(
            f"{eid}-pre-{idx}",
            p,
            "Prerequisite knowledge listed for this elective. Review before starting core syllabus topics.",
            [f"Confirm comfort with {p.lower()}"],
            source="catalogue" if data_verified else "provisional_catalogue",
            attached_resources=resource_refs[:1],
        )
        for idx, p in enumerate(prereqs, start=1)
    ]
    if not prereq_items:
        prereq_items.append(
            make_topic(
                f"{eid}-pre-1",
                "General programming & analytical readiness",
                "No specific prerequisites are listed in the catalogue; confirm departmental requirements.",
                ["Review foundational programming and problem-solving skills"],
                source="supplementary",
                attached_resources=resource_refs[:1],
            )
        )
    stages.append({
        "stage_number": 1,
        "key": "prerequisites",
        "title": "Prerequisites",
        "description": "Foundational background to review before diving into the elective.",
        "topics": prereq_items,
    })

    # Stage 2: Foundational concepts
    found_items = [
        make_topic(
            f"{eid}-found-{idx}",
            t,
            "Introductory syllabus topic establishing the core vocabulary and mental models.",
            [f"Understand the core principles of {t.lower()}"],
            source="catalogue" if data_verified else "provisional_catalogue",
            attached_resources=resource_refs,
        )
        for idx, t in enumerate(foundational_topics, start=1)
    ]
    stages.append({
        "stage_number": 2,
        "key": "foundational",
        "title": "Foundational Concepts",
        "description": "Initial syllabus topics that build your base.",
        "topics": found_items,
    })

    # Stage 3: Core topics
    core_items = [
        make_topic(
            f"{eid}-core-{idx}",
            t,
            "Core syllabus topic central to mastering this elective.",
            [f"Explain and apply {t.lower()} to standard problems"],
            source="catalogue" if data_verified else "provisional_catalogue",
            attached_resources=resource_refs,
        )
        for idx, t in enumerate(core_topics, start=1)
    ]
    stages.append({
        "stage_number": 3,
        "key": "core",
        "title": "Core Topics",
        "description": "Main body of the elective syllabus.",
        "topics": core_items,
    })

    # Stage 4: Advanced concepts
    adv_items = [
        make_topic(
            f"{eid}-adv-{idx}",
            t,
            "Later-stage syllabus topic that synthesises earlier concepts.",
            [f"Analyse trade-offs and edge cases in {t.lower()}"],
            source="catalogue" if data_verified else "provisional_catalogue",
            attached_resources=resource_refs,
        )
        for idx, t in enumerate(advanced_topics, start=1)
    ]
    stages.append({
        "stage_number": 4,
        "key": "advanced",
        "title": "Advanced Concepts",
        "description": "Deeper topics and synthesis.",
        "topics": adv_items,
    })

    # Stage 5: Practical implementation
    prac_items = [
        make_topic(
            f"{eid}-prac-{idx}",
            s,
            "Hands-on skill associated with this elective.",
            [f"Practise {s.lower()} through guided exercises or lab tasks"],
            source="supplementary",
            attached_resources=resource_refs,
        )
        for idx, s in enumerate(skills, start=1)
    ]
    stages.append({
        "stage_number": 5,
        "key": "practical",
        "title": "Practical Implementation",
        "description": "Applied skills and tools to practise alongside theory.",
        "topics": prac_items,
    })

    # Stage 6: Mini-project / application
    project_title = f"Applied {elective['name']} Mini-Project"
    project_concepts = topics[:3] if topics else [elective["name"]]
    project_objectives = [
        f"Apply {', '.join(project_concepts[:2])} in a small end-to-end prototype",
        "Document design choices, assumptions, and results clearly",
    ]
    if career_areas:
        project_objectives.append(f"Connect the outcome to a real-world use case in {career_areas[0].lower()}")
    stages.append({
        "stage_number": 6,
        "key": "mini_project",
        "title": "Mini-Project / Application",
        "description": "Realistic undergraduate capstone to consolidate your learning.",
        "topics": [
            make_topic(
                f"{eid}-proj-1",
                project_title,
                f"Build a scoped undergraduate project applying {elective['name']} concepts.",
                project_objectives,
                source="supplementary",
                estimated_time="1–2 weeks (self-paced)",
                attached_resources=resource_refs,
            )
        ],
    })

    all_topics = [t for s in stages for t in s["topics"]]
    total = len(all_topics)
    completed = sum(1 for t in all_topics if t["status"] == "completed")
    in_progress = sum(1 for t in all_topics if t["status"] == "in_progress")
    not_started = total - completed - in_progress
    pct = round((completed / total) * 100) if total else 0

    return {
        "elective_id": eid,
        "elective_name": elective["name"],
        "data_verified": data_verified,
        "subject_category": elective.get("subject_category"),
        "indicative_difficulty_note": elective.get("indicative_difficulty_note"),
        "readiness_summary": {
            "prerequisites": prereqs,
            "skills_to_strengthen": skills,
            "note": "Readiness is self-assessed; review the prerequisites above before starting core topics.",
        },
        "progress": {
            "total_topics": total,
            "completed": completed,
            "in_progress": in_progress,
            "not_started": not_started,
            "completion_percentage": pct,
        },
        "stages": stages,
    }


@router.get("/profile/{token}/roadmap/{elective_id}")
async def get_elective_roadmap(token: str, elective_id: str):
    """Return a 6-stage learning roadmap with persisted topic progress for one elective."""
    profile = _get_or_404(token)
    elective = _load_elective(elective_id)
    resources = _load_elective_resources(elective_id)
    saved_progress = profile.get("roadmap_progress", {}).get(elective_id, {})
    return _build_roadmap(elective, resources, saved_progress)


@router.put("/profile/{token}/roadmap/{elective_id}/progress")
async def update_roadmap_progress(token: str, elective_id: str, body: RoadmapProgressUpdate):
    """Persist topic completion status for a student's elective roadmap."""
    profiles = _load_profiles()
    profile = _get_or_404(token)
    elective = _load_elective(elective_id)
    resources = _load_elective_resources(elective_id)

    roadmap_progress = profile.setdefault("roadmap_progress", {})
    elective_progress = roadmap_progress.setdefault(elective_id, {})
    elective_progress[body.topic_id] = body.status
    _save_profiles(profiles)

    return _build_roadmap(elective, resources, elective_progress)
