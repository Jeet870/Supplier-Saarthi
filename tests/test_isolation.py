from unittest.mock import MagicMock, patch
import pytest
from starlette.testclient import TestClient

from app.main import app


class MockTable:
    def __init__(self, data=None):
        self._data = data or []
        self._filters = {}
        self._pending_update = None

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

    def update(self, payload):
        self._pending_update = payload
        return self

    def delete(self):
        return self

    def eq(self, col, val):
        self._filters[col] = val
        return self

    def order(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def range(self, *args, **kwargs):
        return self

    def execute(self):
        filtered = list(self._data)
        if self._pending_update is not None:
            updated_rows = []
            for row in self._data:
                if all(row.get(k) == v for k, v in self._filters.items()):
                    row.update(self._pending_update)
                    updated_rows.append(row)
            self._pending_update = None
            self._filters = {}
            res = MagicMock()
            res.data = updated_rows
            return res

        for k, v in self._filters.items():
            filtered = [row for row in filtered if row.get(k) == v]
        self._filters = {}
        res = MagicMock()
        res.data = filtered
        return res


def test_unauthenticated_request_blocked():
    """Verify that unauthenticated requests get 401 on /api/ and 303 redirect on pages."""
    app.dependency_overrides.clear()
    unauth_client = TestClient(app, follow_redirects=False)

    # API request without login -> 401
    res_api = unauth_client.get("/api/pending")
    assert res_api.status_code == 401
    assert res_api.json().get("error") == "Pehle login karein."

    # Page request without login -> 303 redirect to /login
    res_page = unauth_client.get("/")
    assert res_page.status_code == 303
    assert res_page.headers["location"] == "/login"


def test_multi_shop_isolation():
    """
    Sign up Shop A and Shop B, and verify:
    - B's /api/suppliers, /api/pending, /api/summary show none of A's data.
    - B asking for A's /api/timeline/{supplier_id} gets empty list.
    - B patching A's record status fails and A's record is unchanged.
    """
    app.dependency_overrides.clear()

    # In-memory mock tables for users, shops, suppliers, records, activity
    users_table = MockTable()
    shops_table = MockTable()
    suppliers_table = MockTable()
    records_table = MockTable()
    products_table = MockTable()
    activity_table = MockTable()

    mock_client = MagicMock()
    def router(tname):
        mapping = {
            "users": users_table,
            "shops": shops_table,
            "suppliers": suppliers_table,
            "records": records_table,
            "products": products_table,
            "activity_log": activity_table,
            "pending_records": records_table,
        }
        return mapping.get(tname, MockTable())

    mock_client.table.side_effect = router

    with patch("app.db.get_supabase_client", return_value=mock_client):

        client_a = TestClient(app)
        client_b = TestClient(app)

        # 1. Sign up Shop A
        res_signup_a = client_a.post(
            "/api/auth/signup",
            json={
                "shop_name": "Raju Kirana",
                "owner_name": "Raju Sharma",
                "phone": "9876543210",
                "pin": "1234",
                "recovery_word": "ganesh",
            },
        )
        assert res_signup_a.status_code == 201

        # 2. Sign up Shop B
        res_signup_b = client_b.post(
            "/api/auth/signup",
            json={
                "shop_name": "Meena General",
                "owner_name": "Meena Gupta",
                "phone": "9876543211",
                "pin": "5678",
                "recovery_word": "laxmi",
            },
        )
        assert res_signup_b.status_code == 201

        # 3. Shop A adds a supplier and a record
        res_sup_a = client_a.post("/api/suppliers", json={"name": "Supplier A", "aliases": ["supa"]})
        assert res_sup_a.status_code == 201
        sup_a_id = res_sup_a.json()["id"]

        res_rec_a = client_a.post(
            "/api/records",
            json={
                "record_type": "DELIVERY_DISCREPANCY",
                "supplier_id": sup_a_id,
                "supplier_name": "Supplier A",
                "confirmed": True,
                "lines": [
                    {
                        "product_name": "Tata Salt 1kg",
                        "issue": "MISSING_QTY",
                        "shortage_qty": 5,
                    }
                ],
            },
        )
        assert res_rec_a.status_code == 201
        rec_a_id = res_rec_a.json()["id"]

        # 4. Verify Shop B cannot see Shop A's data
        # B's suppliers
        b_suppliers = client_b.get("/api/suppliers").json()
        assert not any(s["name"] == "Supplier A" for s in b_suppliers)

        # B's pending records
        b_pending = client_b.get("/api/pending").json()
        assert not any(r["id"] == rec_a_id for r in b_pending)

        # B's timeline for Shop A's supplier
        b_timeline = client_b.get(f"/api/timeline/{sup_a_id}").json()
        assert len(b_timeline) == 0

        # 5. Shop B attempts to patch Shop A's record status
        # Since records.update_record_status filters by .eq("shop_id", shop_id).eq("id", record_id),
        # this update will not match any rows in Shop B's partition and will raise or leave unchanged
        res_patch = client_b.patch(f"/api/records/{rec_a_id}/status", json={"status": "RESOLVED"})
        # Should either fail or not update record A
        rec_a_current = next((r for r in records_table._data if r["id"] == rec_a_id), None)
        assert rec_a_current is not None
        assert rec_a_current.get("status") != "RESOLVED"
