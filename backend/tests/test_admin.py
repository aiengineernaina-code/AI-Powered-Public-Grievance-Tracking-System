import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.supabase import get_current_user, get_supabase_admin
from app.main import app


class FakeAdminQuery:
    def __init__(self, db: dict[str, list[dict]], table_name: str):
        self.db = db
        self.table_name = table_name
        self._op = "select"
        self._filters: list[tuple[str, object]] = []
        self._payload = None
        self._order_col: str | None = None
        self._order_desc = False
        self._limit: int | None = None

    def select(self, *_args):
        self._op = "select"
        return self

    def insert(self, payload):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload):
        self._op = "update"
        self._payload = payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, col: str, value: object):
        self._filters.append((col, value))
        return self

    def in_(self, col: str, values: list[object]):
        self._filters.append((col, set(values)))
        return self

    def ilike(self, col: str, value: str):
        self._filters.append((col, value.lower()))
        return self

    def upsert(self, payload, **_kwargs):
        self._op = "upsert"
        self._payload = payload
        return self

    def gte(self, _col: str, _value: object):
        return self

    def lte(self, _col: str, _value: object):
        return self

    def order(self, col: str, desc: bool = False):
        self._order_col = col
        self._order_desc = desc
        return self

    def limit(self, count: int):
        self._limit = count
        return self

    def execute(self):
        rows = self.db[self.table_name]
        now = datetime.now(timezone.utc).isoformat()

        if self._op == "select":
            matched = [
                dict(r)
                for r in rows
                if all(r.get(c) in v if isinstance(v, set) else r.get(c) == v for c, v in self._filters)
            ]
            if self._order_col:
                matched.sort(key=lambda r: r.get(self._order_col, ""), reverse=self._order_desc)
            if self._limit is not None:
                matched = matched[: self._limit]
            return SimpleNamespace(data=matched)

        if self._op == "insert":
            record = dict(self._payload)
            record.setdefault("id", str(uuid4()))
            record.setdefault("created_at", now)
            rows.append(record)
            return SimpleNamespace(data=[dict(record)])

        if self._op == "upsert":
            record = dict(self._payload)
            existing = next((r for r in rows if r.get("id") == record.get("id")), None)
            if existing:
                existing.update(record)
                return SimpleNamespace(data=[dict(existing)])
            record.setdefault("created_at", now)
            rows.append(record)
            return SimpleNamespace(data=[dict(record)])

        if self._op == "update":
            updated = []
            for row in rows:
                if all(row.get(c) == v for c, v in self._filters):
                    row.update(self._payload)
                    updated.append(dict(row))
            return SimpleNamespace(data=updated)

        if self._op == "delete":
            deleted = [dict(r) for r in rows if all(r.get(c) == v for c, v in self._filters)]
            self.db[self.table_name] = [
                r for r in rows if not all(r.get(c) == v for c, v in self._filters)
            ]
            return SimpleNamespace(data=deleted)

        return SimpleNamespace(data=[])


class FakeAdminAuth:
    def __init__(self):
        self.admin = SimpleNamespace(create_user=self._create_user, update_user_by_id=self._update_user)

    def _create_user(self, attrs: dict):
        return SimpleNamespace(user=SimpleNamespace(id=str(uuid4()), email=attrs["email"]))

    def _update_user(self, _user_id: str, _attrs: dict):
        return SimpleNamespace(user=SimpleNamespace(id=_user_id))


class FakeAdminSupabase:
    def __init__(self):
        self.auth = FakeAdminAuth()
        self.dept_id = str(uuid4())
        self.db = {
            "departments": [{"id": self.dept_id, "code": "WATER", "name": "Water Supply", "description": "Water"}],
            "profiles": [
                {"id": "citizen-1", "full_name": "Alice", "email": "alice@example.com", "phone": "1234567890", "role": "citizen", "created_at": "2026-12-01T10:00:00Z"},
                {"id": "admin-1", "full_name": "Admin", "email": "admin@example.com", "phone": None, "role": "admin", "created_at": "2026-12-01T09:00:00Z"},
            ],
            "grievances": [
                {
                    "id": str(uuid4()),
                    "tracking_code": "GRV-20261213-111111",
                    "citizen_id": "citizen-1",
                    "department_id": self.dept_id,
                    "title": "Water leak",
                    "description": "Pipe leaking on road",
                    "category": "Water Supply",
                    "priority": "high",
                    "status": "submitted",
                    "location": "Ward 1",
                    "created_at": "2026-12-13T10:00:00Z",
                }
            ],
        }

    def table(self, name: str) -> FakeAdminQuery:
        return FakeAdminQuery(self.db, name)


class AdminApiTests(unittest.TestCase):
    def setUp(self):
        self.fake_sb = FakeAdminSupabase()
        self.active_user = {"id": "admin-1", "email": "admin@example.com", "role": "admin"}
        app.dependency_overrides[get_supabase_admin] = lambda: self.fake_sb
        app.dependency_overrides[get_current_user] = lambda: self.active_user
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_unauthenticated_cannot_access_admin_endpoints(self):
        app.dependency_overrides.pop(get_current_user, None)
        for path in ("/api/admin/stats", "/api/admin/grievances", "/api/admin/analytics", "/api/admin/citizens"):
            self.assertEqual(self.client.get(path).status_code, 401)

    def test_citizen_cannot_access_admin_endpoints(self):
        self.active_user = {"id": "citizen-1", "email": "alice@example.com", "role": "citizen"}
        for path in ("/api/admin/stats", "/api/admin/grievances", "/api/admin/analytics", "/api/admin/citizens"):
            self.assertEqual(self.client.get(path).status_code, 403)
        self.assertEqual(
            self.client.post("/api/admin/departments", json={"code": "TEST", "name": "Test Dept"}).status_code,
            403,
        )

    def test_admin_stats_grievances_analytics_citizens_and_departments(self):
        stats_res = self.client.get("/api/admin/stats")
        self.assertEqual(stats_res.status_code, 200)
        self.assertEqual(stats_res.json()["total"], 1)
        self.assertEqual(stats_res.json()["pending"], 1)
        self.assertEqual(stats_res.json()["high_priority"], 1)

        g_res = self.client.get("/api/admin/grievances?sort=priority")
        self.assertEqual(g_res.status_code, 200)
        self.assertEqual(g_res.json()[0]["citizen_name"], "Alice")

        a_res = self.client.get("/api/admin/analytics")
        self.assertEqual(a_res.status_code, 200)
        self.assertEqual(a_res.json()["total_records"], 1)

        c_res = self.client.get("/api/admin/citizens")
        self.assertEqual(c_res.status_code, 200)
        self.assertEqual(c_res.json()[0]["grievance_count"], 1)

        d_create = self.client.post("/api/admin/departments", json={"code": "PARKS", "name": "Parks"})
        self.assertEqual(d_create.status_code, 201)
        dept_id = d_create.json()["id"]

        d_del = self.client.delete(f"/api/admin/departments/{dept_id}")
        self.assertEqual(d_del.status_code, 200)

    def test_admin_registration_is_restricted_to_admins(self):
        payload = {
            "full_name": "New Admin",
            "email": "newadmin@example.com",
            "password": "StrongPassword123!",
            "role": "admin",
        }
        self.active_user = {"id": "citizen-1", "email": "alice@example.com", "role": "citizen"}
        self.assertEqual(self.client.post("/api/admin/register", json=payload).status_code, 403)

        self.active_user = {"id": "staff-1", "email": "staff@example.com", "role": "department_staff"}
        self.assertEqual(self.client.post("/api/admin/register", json=payload).status_code, 403)

        self.active_user = {"id": "admin-1", "email": "admin@example.com", "role": "admin"}
        res = self.client.post("/api/admin/register", json=payload)
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()["role"], "admin")
        self.assertEqual(res.json()["email"], "newadmin@example.com")
        admin_profile = next(p for p in self.fake_sb.db["profiles"] if p.get("email") == "newadmin@example.com")
        self.assertEqual(admin_profile["role"], "admin")

        repair_res = self.client.post(
            "/api/admin/register",
            json={
                "email": "alice@example.com",
                "role": "admin",
            },
        )
        self.assertEqual(repair_res.status_code, 201)
        self.assertIn("password was not changed", repair_res.json()["message"])
        repaired_profile = next(p for p in self.fake_sb.db["profiles"] if p.get("email") == "alice@example.com")
        self.assertEqual(repaired_profile["role"], "admin")


if __name__ == "__main__":
    unittest.main()
