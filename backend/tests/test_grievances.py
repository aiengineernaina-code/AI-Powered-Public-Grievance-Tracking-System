import re
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.supabase import get_current_user, get_supabase_admin
from app.main import app


class FakeQuery:
    def __init__(self, db: dict[str, list[dict]], table_name: str, fail_ops: set[tuple[str, str]] | None = None):
        self.db = db
        self.table_name = table_name
        self.fail_ops = fail_ops or set()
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

    def upsert(self, payload, **_kwargs):
        self._op = "upsert"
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

    def order(self, col: str, desc: bool = False):
        self._order_col = col
        self._order_desc = desc
        return self

    def limit(self, count: int):
        self._limit = count
        return self

    def _matches(self, row: dict) -> bool:
        return all(row.get(col) == val for col, val in self._filters)

    def execute(self):
        if (self.table_name, self._op) in self.fail_ops:
            raise RuntimeError(f"Simulated {self._op} failure on {self.table_name}")

        rows = self.db[self.table_name]
        now = datetime.now(timezone.utc).isoformat()

        if self._op == "select":
            matched = [dict(r) for r in rows if self._matches(r)]
            if self._order_col:
                matched.sort(key=lambda r: r.get(self._order_col, ""), reverse=self._order_desc)
            if self._limit is not None:
                matched = matched[: self._limit]
            return SimpleNamespace(data=matched)

        if self._op == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            created = []
            for item in items:
                record = dict(item)
                record.setdefault("id", str(uuid4()))
                record.setdefault("created_at", now)
                record.setdefault("updated_at", now)
                rows.append(record)
                created.append(dict(record))
            return SimpleNamespace(data=created)

        if self._op == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self._payload)
                    row["updated_at"] = now
                    updated.append(dict(row))
            return SimpleNamespace(data=updated)

        if self._op == "delete":
            kept = [r for r in rows if not self._matches(r)]
            deleted = [dict(r) for r in rows if self._matches(r)]
            self.db[self.table_name] = kept
            return SimpleNamespace(data=deleted)

        return SimpleNamespace(data=[])


class FakeBucket:
    def __init__(self, name: str, files: dict[str, bytes]):
        self.name = name
        self.id = name
        self.files = files

    def upload(self, path: str, file: bytes, **_kwargs):
        self.files[path] = file

    def get_public_url(self, path: str) -> str:
        return f"https://example.supabase.co/storage/v1/object/public/{self.name}/{path}"


class FakeStorage:
    def __init__(self):
        self.buckets: dict[str, FakeBucket] = {"grievance-attachments": FakeBucket("grievance-attachments", {})}

    def list_buckets(self):
        return list(self.buckets.values())

    def create_bucket(self, name: str, **_kwargs):
        self.buckets[name] = FakeBucket(name, {})

    def from_(self, name: str) -> FakeBucket:
        return self.buckets[name]


class FakeSupabase:
    def __init__(self):
        self.dept_id = str(uuid4())
        self.fail_ops: set[tuple[str, str]] = set()
        self.db: dict[str, list[dict]] = {
            "departments": [
                {"id": self.dept_id, "code": "WATER", "name": "Water Supply", "description": "Water issues"}
            ],
            "grievances": [],
            "grievance_updates": [],
        }
        self.storage = FakeStorage()

    def table(self, name: str) -> FakeQuery:
        return FakeQuery(self.db, name, self.fail_ops)


class GrievanceApiTests(unittest.TestCase):
    def setUp(self):
        self.fake_supabase = FakeSupabase()
        self.active_user = {"id": "user-1", "email": "user1@example.com", "role": "citizen"}

        app.dependency_overrides[get_supabase_admin] = lambda: self.fake_supabase
        app.dependency_overrides[get_current_user] = lambda: self.active_user
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_unauthenticated_requests_are_rejected(self):
        app.dependency_overrides.pop(get_current_user, None)
        res_list = self.client.get("/api/grievances")
        res_post = self.client.post(
            "/api/grievances",
            json={
                "title": "Water leak",
                "description": "Pipe leaking for two days on Main Road.",
                "category": "Water Supply",
                "location": "Ward 5",
                "priority": "high",
            },
        )
        self.assertEqual(res_list.status_code, 401)
        self.assertEqual(res_post.status_code, 401)

    def test_submit_validation_rejects_blank_or_short_inputs(self):
        res = self.client.post(
            "/api/grievances",
            json={
                "title": "   ",
                "description": "short",
                "category": "Water Supply",
                "location": "ab",
                "priority": "high",
            },
        )
        self.assertEqual(res.status_code, 422)

    def test_full_grievance_crud_and_authorization(self):
        # 1. Submit grievance as user-1
        create_res = self.client.post(
            "/api/grievances",
            json={
                "title": "Broken water pipe",
                "description": "Main water supply pipe is leaking near the park.",
                "category": "Water Supply",
                "location": "Sector 4, Main Road",
                "department_id": self.fake_supabase.dept_id,
                "priority": "high",
            },
        )
        self.assertEqual(create_res.status_code, 201)
        created = create_res.json()
        self.assertTrue(created["tracking_code"].startswith("GRV-"))
        self.assertEqual(created["citizen_id"], "user-1")
        self.assertEqual(created["department_name"], "Water Supply")
        self.assertIsNotNone(created["ai_summary"])
        self.assertIsNotNone(created["ai_priority"])
        self.assertIsNotNone(created["ai_model"])

        grievance_id = created["id"]

        # 2. List user-1 grievances
        list_res = self.client.get("/api/grievances")
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(len(list_res.json()), 1)

        # 3. Get grievance by ID as owner
        detail_res = self.client.get(f"/api/grievances/{grievance_id}")
        self.assertEqual(detail_res.status_code, 200)
        self.assertEqual(len(detail_res.json()["updates"]), 1)

        # 4. Update grievance details as owner
        patch_res = self.client.patch(
            f"/api/grievances/{grievance_id}",
            json={"title": "Broken water pipe near gate", "priority": "urgent"},
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.json()["priority"], patch_res.json()["ai_priority"])

        # 5. Another citizen cannot view, edit, or delete user-1's grievance
        self.active_user = {"id": "user-2", "email": "user2@example.com", "role": "citizen"}
        self.assertEqual(self.client.get("/api/grievances").json(), [])
        self.assertEqual(self.client.get(f"/api/grievances/{grievance_id}").status_code, 403)
        self.assertEqual(
            self.client.patch(f"/api/grievances/{grievance_id}", json={"title": "Hijacked title"}).status_code,
            403,
        )
        self.assertEqual(self.client.delete(f"/api/grievances/{grievance_id}").status_code, 403)

        # 6. Once in_progress, owner cannot edit or withdraw
        self.active_user = {"id": "user-1", "email": "user1@example.com", "role": "citizen"}
        self.fake_supabase.db["grievances"][0]["status"] = "in_progress"
        self.assertEqual(
            self.client.patch(f"/api/grievances/{grievance_id}", json={"title": "Updated late"}).status_code,
            400,
        )
        self.assertEqual(self.client.delete(f"/api/grievances/{grievance_id}").status_code, 400)

        # 7. Admin can override AI predictions, citizen cannot
        self.assertEqual(
            self.client.patch(
                f"/api/grievances/{grievance_id}/classification",
                json={"category": "Public Safety", "priority": "critical"},
            ).status_code,
            403,
        )
        self.active_user = {"id": "admin-1", "email": "admin@example.com", "role": "admin"}
        override_res = self.client.patch(
            f"/api/grievances/{grievance_id}/classification",
            json={"category": "Public Safety", "priority": "critical", "comment": "Escalated by admin"},
        )
        self.assertEqual(override_res.status_code, 200)
        self.assertEqual(override_res.json()["category"], "Public Safety")
        self.assertEqual(override_res.json()["priority"], "critical")
        self.assertEqual(override_res.json()["ai_overridden_by"], "admin-1")

        # 8. When submitted, owner can withdraw/delete
        self.active_user = {"id": "user-1", "email": "user1@example.com", "role": "citizen"}
        self.fake_supabase.db["grievances"][0]["status"] = "submitted"
        del_res = self.client.delete(f"/api/grievances/{grievance_id}")
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(self.client.get("/api/grievances").json(), [])

    def test_attachment_upload_validates_extension_and_accepts_valid_image(self):
        bad_res = self.client.post(
            "/api/grievances/attachments",
            files={"file": ("script.exe", b"mz", "application/octet-stream")},
        )
        self.assertEqual(bad_res.status_code, 400)

        ok_res = self.client.post(
            "/api/grievances/attachments",
            files={"file": ("photo.png", b"\x89PNG\r\n\x1a\n", "image/png")},
        )
        self.assertEqual(ok_res.status_code, 201)
        self.assertIn("attachment_url", ok_res.json())

    def test_tracking_code_format_and_public_tracking_privacy(self):
        create_res = self.client.post(
            "/api/grievances",
            json={
                "title": "Streetlight failure",
                "description": "Private description mentioning house #42 and phone 555-0199.",
                "category": "Electricity",
                "location": "Private Lane 42",
                "priority": "high",
                "attachment_url": "https://example.supabase.co/storage/v1/object/public/grievance-attachments/user-1/secret.png",
            },
        )
        self.assertEqual(create_res.status_code, 201)
        code = create_res.json()["tracking_code"]
        self.assertRegex(code, r"^GRV-\d{8}-[0-9A-F]{16}$")

        # Public tracking endpoint does not require auth and must omit private details
        app.dependency_overrides.pop(get_current_user, None)
        track_res = self.client.get(f"/api/grievances/track/{code.lower()}")
        self.assertEqual(track_res.status_code, 200)
        body = track_res.json()
        grievance = body["grievance"]
        self.assertEqual(grievance["tracking_code"], code)
        self.assertEqual(grievance["status"], "submitted")
        for private_field in (
            "citizen_id",
            "description",
            "location",
            "attachment_url",
            "assigned_to",
            "ai_summary",
            "ai_overridden_by",
        ):
            self.assertNotIn(private_field, grievance)
        self.assertEqual(len(body["updates"]), 1)
        self.assertNotIn("updated_by", body["updates"][0])

        injection_res = self.client.get(
            "/api/grievances/track/GRV-20261213-ABCD%27%3B%20DROP%20TABLE%20public.grievances%3B%20--"
        )
        self.assertEqual(injection_res.status_code, 404)

    def test_submission_and_status_update_roll_back_when_history_fails(self):
        # 1. If initial grievance_updates insert fails, grievance row is rolled back
        self.fake_supabase.fail_ops.add(("grievance_updates", "insert"))
        fail_create = self.client.post(
            "/api/grievances",
            json={
                "title": "Burst water main",
                "description": "Large pipe burst flooding main junction.",
                "category": "Water Supply",
                "location": "Main Junction",
                "priority": "high",
            },
        )
        self.assertEqual(fail_create.status_code, 500)
        self.assertEqual(self.fake_supabase.db["grievances"], [])
        self.assertEqual(self.fake_supabase.db["grievance_updates"], [])

        # 2. Normal creation succeeds and records 1 initial history entry
        self.fake_supabase.fail_ops.clear()
        create_res = self.client.post(
            "/api/grievances",
            json={
                "title": "Burst water main",
                "description": "Large pipe burst flooding main junction.",
                "category": "Water Supply",
                "location": "Main Junction",
                "priority": "high",
            },
        )
        self.assertEqual(create_res.status_code, 201)
        grievance_id = create_res.json()["id"]
        original_priority = create_res.json()["priority"]
        self.assertEqual(len(self.fake_supabase.db["grievance_updates"]), 1)

        # 3. Invalid department on status update fails before mutating grievance or history
        self.active_user = {"id": "admin-1", "email": "admin@example.com", "role": "admin"}
        bad_dept_res = self.client.patch(
            f"/api/grievances/{grievance_id}/status",
            json={"status": "in_progress", "department_id": str(uuid4())},
        )
        self.assertEqual(bad_dept_res.status_code, 400)
        self.assertEqual(self.fake_supabase.db["grievances"][0]["status"], "submitted")
        self.assertEqual(len(self.fake_supabase.db["grievance_updates"]), 1)

        # 4. If grievance_updates insert fails during status update, status change is rolled back
        self.fake_supabase.fail_ops.add(("grievance_updates", "insert"))
        fail_status_res = self.client.patch(
            f"/api/grievances/{grievance_id}/status",
            json={"status": "resolved", "priority": "low", "comment": "Resolved"},
        )
        self.assertEqual(fail_status_res.status_code, 500)
        self.assertEqual(self.fake_supabase.db["grievances"][0]["status"], "submitted")
        self.assertEqual(self.fake_supabase.db["grievances"][0]["priority"], original_priority)
        self.assertEqual(len(self.fake_supabase.db["grievance_updates"]), 1)


if __name__ == "__main__":
    unittest.main()
