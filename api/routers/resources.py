"""Curated external learning resources, separate from institution catalogue facts."""

import json
from pathlib import Path

from fastapi import APIRouter, HTTPException

ROOT = Path(__file__).resolve().parents[2]
RESOURCES_PATH = ROOT / "data" / "catalogue" / "learning_resources.json"
router = APIRouter(prefix="/api/resources", tags=["learning resources"])


def _load_resources() -> list[dict]:
    if not RESOURCES_PATH.is_file():
        return []
    with RESOURCES_PATH.open(encoding="utf-8") as file:
        return json.load(file).get("resources", [])


@router.get("")
async def list_resources(elective_id: str | None = None):
    resources = _load_resources()
    if elective_id is not None:
        resources = [item for item in resources if elective_id in item.get("elective_ids", [])]
    return {"count": len(resources), "resources": resources}


@router.get("/{resource_id}")
async def get_resource(resource_id: str):
    resource = next((item for item in _load_resources() if item["id"] == resource_id), None)
    if resource is None:
        raise HTTPException(status_code=404, detail={"error": "resource_not_found"})
    return resource
