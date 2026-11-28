import pytest
from unittest.mock import patch, MagicMock
from starlette.testclient import TestClient

from app.auth import normalize_phone, hash_secret, verify_secret
from app.main import app

client = TestClient(app)


def test_normalize_phone():
    assert normalize_phone("9876543210") == "9876543210"
    assert normalize_phone("+91 98765 43210") == "9876543210"
    assert normalize_phone("09876543210") == "9876543210"
    assert normalize_phone("919876543210") == "9876543210"

    with pytest.raises(ValueError):
        normalize_phone("12345")
    with pytest.raises(ValueError):
        normalize_phone("5123456789")  # doesn't start with 6,7,8,9


def test_hash_and_verify_secret():
    pin = "1234"
    hashed = hash_secret(pin)
    assert "$" in hashed
    assert verify_secret("1234", hashed) is True
    assert verify_secret("0000", hashed) is False


def test_signup_validation_errors():
    # Invalid PIN length
    res = client.post(
        "/api/auth/signup",
        json={"shop_name": "Kirana", "owner_name": "Raju", "phone": "9876543210", "pin": "12", "recovery_word": "test"},
    )
    assert res.status_code == 400
    assert "4 ank" in res.json().get("error", "")

    # Invalid phone
    res = client.post(
        "/api/auth/signup",
        json={"shop_name": "Kirana", "owner_name": "Raju", "phone": "123", "pin": "1234", "recovery_word": "test"},
    )
    assert res.status_code == 400


class MockTable:
    def __init__(self, data=None):
        self._data = data or []
        self._query_filter = {}

    def select(self, *args, **kwargs):
        return self

    def insert(self, payload):
        items = payload if isinstance(payload, list) else [payload]
        assigned = []
        for i, item in enumerate(items, start=len(self._data) + 1):
            row = dict(item)
            row.setdefault("id", i)
            self._data.append(row)
            assigned.append(row)
        res = MagicMock()
        res.data = assigned
        return MagicMock(execute=lambda: res)

    def update(self, payload):
        self._pending_update = payload
        return self

    def eq(self, col, val):
        self._query_filter[col] = val
        return self

    def execute(self):
        filtered = self._data
        if getattr(self, "_pending_update", None) is not None:
            for row in self._data:
                match = all(row.get(k) == v for k, v in self._query_filter.items())
                if match:
                    row.update(self._pending_update)
            self._pending_update = None
        else:
            for k, v in self._query_filter.items():
                filtered = [row for row in filtered if row.get(k) == v]
        res = MagicMock()
        res.data = filtered
        self._query_filter = {}
        return res


def test_auth_full_cycle_mocked():
    mock_users_table = MockTable()
    mock_shops_table = MockTable()
    mock_products_table = MockTable()
    mock_activity_table = MockTable()

    mock_client = MagicMock()
    def table_router(table_name):
        if table_name == "users":
            return mock_users_table
        if table_name == "shops":
            return mock_shops_table
        if table_name == "products":
            return mock_products_table
        return mock_activity_table
    mock_client.table.side_effect = table_router

    with patch("app.db.get_supabase_client", return_value=mock_client):
        # 1. Sign up
        signup_payload = {
            "shop_name": "Raju Kirana",
            "owner_name": "Raju Sharma",
            "phone": "9876543210",
            "pin": "1234",
            "recovery_word": "ganesh",
        }
        res = client.post("/api/auth/signup", json=signup_payload)
        assert res.status_code == 201
        data = res.json()
        assert data.get("ok") is True
        assert data.get("next") == "/setup"

        # Check /api/auth/me with active session
        me_res = client.get("/api/auth/me")
        assert me_res.status_code == 200
        assert me_res.json().get("name") == "Raju Sharma"

        # 2. Duplicate signup fails
        dup_res = client.post("/api/auth/signup", json=signup_payload)
        assert dup_res.status_code == 400
        assert "pehle se bani hai" in dup_res.json().get("error", "")

        # 3. Logout
        logout_res = client.post("/api/auth/logout")
        assert logout_res.status_code == 200

        # /me after logout fails
        assert client.get("/api/auth/me").status_code == 401

        # 4. Login with wrong PIN
        wrong_login = client.post("/api/auth/login", json={"phone": "9876543210", "pin": "0000"})
        assert wrong_login.status_code == 400

        # 5. Successful login
        ok_login = client.post("/api/auth/login", json={"phone": "9876543210", "pin": "1234"})
        assert ok_login.status_code == 200
        assert ok_login.json().get("next") == "/"

        # 6. Reset PIN
        reset_res = client.post(
            "/api/auth/reset-pin",
            json={"phone": "9876543210", "recovery_word": "ganesh", "new_pin": "5678"},
        )
        assert reset_res.status_code == 200
        assert reset_res.json().get("ok") is True

        # Verify old PIN fails, new PIN succeeds
        client.post("/api/auth/logout")
        assert client.post("/api/auth/login", json={"phone": "9876543210", "pin": "1234"}).status_code == 400
        assert client.post("/api/auth/login", json={"phone": "9876543210", "pin": "5678"}).status_code == 200
