#!/usr/bin/env python3
"""Integration test suite for UniX auth-service (zero external dependencies)."""

from __future__ import annotations

import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

SERVICE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SERVICE_DIR))

os.environ["UNIX_AUTH_SESSION_SECRET"] = "test-secret-key-at-least-32-characters-long-12345"
os.environ["UNIX_AUTH_COOKIE_SECURE"] = "false"
os.environ["UNIX_AUTH_LOGIN_FAIL_LIMIT"] = "3"

import server as auth_server  # noqa: E402


class AuthServiceIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        auth_server.DB_PATH = Path(self._tmp.name) / "auth_test.db"
        auth_server.SCHOOL_REGISTRY_PATH = SERVICE_DIR / "schools_registry.json"
        auth_server._send_code_attempts.clear()
        auth_server._login_failures.clear()
        auth_server.init_db()
        self.httpd = auth_server.ThreadingHTTPServer(("127.0.0.1", 0), auth_server.AuthHandler)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=2)
        self._tmp.cleanup()

    def request(
        self,
        method: str,
        path: str,
        body: dict | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, str], dict | None]:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        req_headers = dict(headers or {})
        raw = None
        if body is not None:
            raw = json.dumps(body).encode("utf-8")
            req_headers["Content-Type"] = "application/json"
        conn.request(method, path, body=raw, headers=req_headers)
        res = conn.getresponse()
        data = res.read()
        resp_headers = {k.lower(): v for k, v in res.getheaders()}
        conn.close()
        parsed = json.loads(data.decode("utf-8")) if data else None
        return res.status, resp_headers, parsed

    def register_and_cookie(self, email: str = "student@nwpu.edu.cn") -> str:
        sent_codes: list[str] = []

        def fake_send(_email: str, code: str) -> None:
            sent_codes.append(code)

        with mock.patch.object(auth_server, "send_verification_email", side_effect=fake_send):
            status, _, _ = self.request("POST", "/api/v1/auth/send-code", {"email": email})
            self.assertEqual(status, 200)
        self.assertEqual(len(sent_codes), 1)
        status, headers, body = self.request(
            "POST",
            "/api/v1/auth/register",
            {
                "email": email,
                "password": "StrongPassword2026!",
                "code": sent_codes[0],
                "displayName": "Test Student",
            },
        )
        self.assertEqual(status, 201)
        self.assertEqual(body["user"]["schoolId"], "nwpu")
        cookie = headers["set-cookie"].split(";", 1)[0]
        return cookie

    def test_health_and_school_registry_etag(self) -> None:
        status, _, body = self.request("GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")

        status, headers, reg = self.request("GET", "/api/v1/schools/registry")
        self.assertEqual(status, 200)
        self.assertEqual(reg["schemaVersion"], 1)
        school_ids = {s["id"] for s in reg["schools"]}
        self.assertTrue({"nwpu", "buct", "xidian", "xjtu", "generic"}.issubset(school_ids))
        etag = headers["etag"]

        status_304, _, body_304 = self.request(
            "GET",
            "/api/v1/schools/registry",
            headers={"If-None-Match": etag},
        )
        self.assertEqual(status_304, 304)
        self.assertIsNone(body_304)

    def test_profile_school_id_and_workspace_optimistic_sync(self) -> None:
        cookie = self.register_and_cookie()
        auth_h = {"Cookie": cookie}

        # Update schoolId to xidian
        status, _, patched = self.request(
            "PATCH",
            "/api/v1/auth/me",
            {
                "displayName": "Xidian Tester",
                "school": "西安电子科技大学",
                "schoolId": "xidian",
                "major": "CS",
                "avatarDataUrl": "",
                "signature": "",
            },
            headers=auth_h,
        )
        self.assertEqual(status, 200)
        self.assertEqual(patched["user"]["schoolId"], "xidian")

        # Initial empty workspace
        status, headers, empty_ws = self.request("GET", "/api/v1/workspace", headers=auth_h)
        self.assertEqual(status, 200)
        self.assertEqual(empty_ws["revision"], 0)
        self.assertIsNone(empty_ws["workspace"])

        # Put revision 0 -> 1
        sample_ws = {
            "courses": [{"id": "c1", "title": "信号与系统", "weekday": 1, "start": "08:30", "end": "10:05"}],
            "materials": [],
            "folders": [],
            "tasks": [],
            "semesterStart": "2026-09-07",
            "notificationOn": True,
            "schoolId": "xidian",
        }
        status, put_headers, saved = self.request(
            "PUT",
            "/api/v1/workspace",
            {"baseRevision": 0, "workspace": sample_ws},
            headers=auth_h,
        )
        self.assertEqual(status, 200)
        self.assertEqual(saved["revision"], 1)
        self.assertEqual(saved["workspace"]["schoolId"], "xidian")

        # ETag 304 check
        status_304, _, _ = self.request(
            "GET",
            "/api/v1/workspace",
            headers={"Cookie": cookie, "If-None-Match": put_headers["etag"]},
        )
        self.assertEqual(status_304, 304)

        # Optimistic concurrency conflict (stale baseRevision=0)
        status_409, _, conflict = self.request(
            "PUT",
            "/api/v1/workspace",
            {"baseRevision": 0, "workspace": sample_ws},
            headers=auth_h,
        )
        self.assertEqual(status_409, 409)
        self.assertEqual(conflict["code"], "WORKSPACE_CONFLICT")
        self.assertEqual(conflict["serverSnapshot"]["revision"], 1)

    def test_login_brute_force_throttle(self) -> None:
        self.register_and_cookie("guard@xjtu.edu.cn")
        for _ in range(3):
            status, _, _ = self.request(
                "POST",
                "/api/v1/auth/login",
                {"email": "guard@xjtu.edu.cn", "password": "wrong-password"},
            )
            self.assertEqual(status, 401)
        status, _, body = self.request(
            "POST",
            "/api/v1/auth/login",
            {"email": "guard@xjtu.edu.cn", "password": "StrongPassword2026!"},
        )
        self.assertEqual(status, 429)
        self.assertEqual(body["code"], "LOGIN_THROTTLED")

    def test_register_with_school_id_and_cors_headers(self) -> None:
        sent_codes: list[str] = []

        def fake_send(_email: str, code: str) -> None:
            sent_codes.append(code)

        email = "xidianer@xidian.edu.cn"
        with mock.patch.object(auth_server, "send_verification_email", side_effect=fake_send):
            st, _, _ = self.request("POST", "/api/v1/auth/send-code", {"email": email})
            self.assertEqual(st, 200)
        st, _, body = self.request(
            "POST",
            "/api/v1/auth/register",
            {
                "email": email,
                "password": "StrongPassword2026!",
                "code": sent_codes[0],
                "displayName": "XDU User",
                "schoolId": "xidian",
            },
        )
        self.assertEqual(st, 201)
        self.assertEqual(body["user"]["schoolId"], "xidian")

        # Strict CORS echo only when Origin is allow-listed
        prev_origins = set(auth_server.ALLOWED_ORIGINS)
        try:
            auth_server.ALLOWED_ORIGINS = {"https://app.unix.example"}
            st_ok, h_ok, _ = self.request(
                "OPTIONS",
                "/api/v1/workspace",
                headers={"Origin": "https://app.unix.example"},
            )
            self.assertEqual(st_ok, 204)
            self.assertEqual(h_ok.get("access-control-allow-origin"), "https://app.unix.example")
            self.assertEqual(h_ok.get("vary"), "Origin")

            st_evil, h_evil, _ = self.request(
                "OPTIONS",
                "/api/v1/workspace",
                headers={"Origin": "https://evil.example"},
            )
            self.assertEqual(st_evil, 204)
            self.assertIsNone(h_evil.get("access-control-allow-origin"))
        finally:
            auth_server.ALLOWED_ORIGINS = prev_origins


if __name__ == "__main__":
    unittest.main()
