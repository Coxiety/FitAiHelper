import uuid
from types import SimpleNamespace

import pytest

from api.dependencies.auth import get_current_user
from main import app


@pytest.mark.asyncio
async def test_browse_foods_requires_auth(async_client):
    res = await async_client.get("/api/v1/foods/browse")
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_browse_foods_returns_paginated_list_and_groups(async_client):
    fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.dev", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: fake_user

    res = await async_client.get("/api/v1/foods/browse?page=1&page_size=5")
    assert res.status_code == 200
    body = res.json()
    assert body["page"] == 1
    assert body["page_size"] == 5
    assert isinstance(body["total"], int) and body["total"] > 0
    assert isinstance(body["groups"], list) and len(body["groups"]) > 0
    assert len(body["items"]) <= 5

    # Filter by first group + partial Vietnamese query
    first_group = body["groups"][0]
    res_group = await async_client.get(
        "/api/v1/foods/browse",
        params={"group": first_group, "page": 1, "page_size": 10},
    )
    assert res_group.status_code == 200
    group_body = res_group.json()
    assert all(item["group_name"] == first_group for item in group_body["items"])
