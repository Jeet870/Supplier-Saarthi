from unittest.mock import MagicMock, patch
import pytest
from starlette.testclient import TestClient

from app.auth import current_shop_id, require_login
from app.main import app

client = TestClient(app)


class MockTable:
    def __init__(self, data=None):
        self._data = data or []
        self._filters = {}

    def select(self, *args, **kwargs):
        return self

    def insert(self, payload):
        items = payload if isinstance(payload, list) else [payload]
        assigned = []
        for item in items:
            row = dict(item)
            row.setdefault("id", len(self._data) + 1)
            self._data.append(row)
            assigned.append(row)
        res = MagicMock()
        res.data = assigned
        return MagicMock(execute=lambda: res)

    def eq(self, col, val):
        self._filters[col] = val
        return self

    def gte(self, col, val):
        return self

    def lte(self, col, val):
        return self

    def order(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def range(self, *args, **kwargs):
        return self

    def execute(self):
        filtered = self._data
        for k, v in self._filters.items():
            filtered = [row for row in filtered if row.get(k) == v]
        res = MagicMock()
        res.data = list(filtered)
        self._filters = {}
        return res


@pytest.fixture(autouse=True)
def setup_mock_db():
    purchases_table = MockTable()
    activity_table = MockTable()
    suppliers_table = MockTable(
        data=[
            {"id": 1, "shop_id": 1, "name": "Sharma Distributors", "aliases": ["sharma"]},
            {"id": 2, "shop_id": 1, "name": "Gupta Wholesale", "aliases": ["gupta"]},
            {"id": 3, "shop_id": 2, "name": "Balaji Traders", "aliases": ["balaji"]},
        ]
    )

    mock_client = MagicMock()
    def table_router(tname):
        if tname == "purchases":
            return purchases_table
        if tname == "activity_log":
            return activity_table
        if tname == "suppliers":
            return suppliers_table
        return MockTable()

    mock_client.table.side_effect = table_router

    with patch("app.db.get_supabase_client", return_value=mock_client):
        yield purchases_table, activity_table


def test_purchase_status_calculations():
    """Verify payment status calculations: PAID, PARTLY_PAID, UNPAID."""
    app.dependency_overrides[require_login] = lambda: {"id": 1, "shop_id": 1, "name": "Raju Sharma"}
    app.dependency_overrides[current_shop_id] = lambda: 1

    # Case 1: Fully Paid
    res_paid = client.post(
        "/api/purchases",
        json={
            "supplier_id": 1,
            "purchase_date": "2026-11-28",
            "total_amount": 5000,
            "paid_amount": 5000,
        },
    )
    assert res_paid.status_code == 201
    data_paid = res_paid.json()
    assert data_paid["payment_status"] == "PAID"
    assert data_paid["supplier_name"] == "Sharma Distributors"

    # Case 2: Partly Paid
    res_partly = client.post(
        "/api/purchases",
        json={
            "supplier_id": 1,
            "purchase_date": "2026-11-28",
            "total_amount": 5000,
            "paid_amount": 2000,
        },
    )
    assert res_partly.status_code == 201
    assert res_partly.json()["payment_status"] == "PARTLY_PAID"

    # Case 3: Unpaid
    res_unpaid = client.post(
        "/api/purchases",
        json={
            "supplier_id": 2,
            "purchase_date": "2026-11-28",
            "total_amount": 3500,
            "paid_amount": 0,
        },
    )
    assert res_unpaid.status_code == 201
    assert res_unpaid.json()["payment_status"] == "UNPAID"


def test_purchases_shop_isolation():
    """Verify that Shop 2 cannot view purchases made by Shop 1."""
    # Create purchase for Shop 1
    app.dependency_overrides[require_login] = lambda: {"id": 1, "shop_id": 1, "name": "Raju Sharma"}
    app.dependency_overrides[current_shop_id] = lambda: 1
    client.post(
        "/api/purchases",
        json={
            "supplier_id": 1,
            "purchase_date": "2026-11-28",
            "total_amount": 10000,
            "paid_amount": 5000,
        },
    )

    # Read back as Shop 1
    res1 = client.get("/api/purchases")
    assert res1.status_code == 200
    rows1 = res1.json()
    assert len(rows1) == 1
    assert rows1[0]["shop_id"] == 1

    # Switch identity to Shop 2
    app.dependency_overrides[require_login] = lambda: {"id": 2, "shop_id": 2, "name": "Meena Gupta"}
    app.dependency_overrides[current_shop_id] = lambda: 2

    # Read back as Shop 2 -> must be 0
    res2 = client.get("/api/purchases")
    assert res2.status_code == 200
    rows2 = res2.json()
    assert len(rows2) == 0


def test_activity_log_sentences():
    """Verify that /api/activity produces Hinglish readable sentences."""
    app.dependency_overrides[require_login] = lambda: {"id": 1, "shop_id": 1, "name": "Raju Sharma"}
    app.dependency_overrides[current_shop_id] = lambda: 1

    # Post a purchase to trigger PURCHASE_ADDED
    client.post(
        "/api/purchases",
        json={
            "supplier_id": 1,
            "purchase_date": "2026-11-28",
            "total_amount": 2500,
            "paid_amount": 2500,
        },
    )

    res = client.get("/api/activity")
    assert res.status_code == 200
    activities = res.json()
    assert len(activities) > 0
    item = activities[0]
    assert "sentence" in item
    assert "kharidari jodi" in item["sentence"].lower() or "raju" in item["sentence"].lower()
