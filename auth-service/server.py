#!/usr/bin/env python3
"""Small isolated UniX authentication service.

The service deliberately uses only Python's standard library so it can run next
to the existing AI proxy without sharing its process, database, or secrets.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import threading
import time
from email.message import EmailMessage
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


HOST = os.environ.get("UNIX_AUTH_HOST", "127.0.0.1")
PORT = int(os.environ.get("UNIX_AUTH_PORT", "18543"))
DB_PATH = Path(os.environ.get("UNIX_AUTH_DB", "/var/lib/unix-auth/auth.db"))
SESSION_SECRET = os.environ.get("UNIX_AUTH_SESSION_SECRET", "")
SESSION_DAYS = int(os.environ.get("UNIX_AUTH_SESSION_DAYS", "30"))
CODE_TTL_SECONDS = int(os.environ.get("UNIX_AUTH_CODE_TTL_SECONDS", "600"))
CODE_COOLDOWN_SECONDS = int(os.environ.get("UNIX_AUTH_CODE_COOLDOWN_SECONDS", "60"))
MAX_BODY_BYTES = int(os.environ.get("UNIX_AUTH_MAX_BODY_BYTES", str(1 * 1024 * 1024)))
MAX_AVATAR_DATA_URL_BYTES = int(os.environ.get("UNIX_AUTH_MAX_AVATAR_BYTES", str(550 * 1024)))
AVATAR_DATA_URL_RE = re.compile(r"^data:image/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
COOKIE_SECURE = os.environ.get("UNIX_AUTH_COOKIE_SECURE", "true").lower() == "true"
MAX_CODE_ATTEMPTS = int(os.environ.get("UNIX_AUTH_MAX_CODE_ATTEMPTS", "5"))
SEND_CODE_IP_LIMIT = int(os.environ.get("UNIX_AUTH_SEND_CODE_IP_LIMIT", "10"))
SEND_CODE_IP_WINDOW = int(os.environ.get("UNIX_AUTH_SEND_CODE_IP_WINDOW", "3600"))
ALLOWED_ORIGINS = {
    value.strip().rstrip("/")
    for value in os.environ.get("UNIX_AUTH_ALLOWED_ORIGINS", "").split(",")
    if value.strip()
}
_send_code_attempts: dict[str, list[int]] = {}
_send_code_lock = threading.Lock()


def required_secret() -> bytes:
    if len(SESSION_SECRET) < 32:
        raise RuntimeError("UNIX_AUTH_SESSION_SECRET must contain at least 32 characters")
    return SESSION_SECRET.encode("utf-8")


def now() -> int:
    return int(time.time())


def db_connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA foreign_keys=ON")
    return connection


def init_db() -> None:
    with db_connect() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                display_name TEXT NOT NULL,
                school TEXT NOT NULL DEFAULT '',
                major TEXT NOT NULL DEFAULT '',
                avatar_data_url TEXT NOT NULL DEFAULT '',
                signature TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS verification_codes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL COLLATE NOCASE,
                purpose TEXT NOT NULL,
                code_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                expires_at INTEGER NOT NULL,
                used_at INTEGER,
                attempts INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_codes_email_purpose_created
                ON verification_codes(email, purpose, created_at DESC);
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at INTEGER NOT NULL,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
            """
        )
        code_columns = {row[1] for row in db.execute("PRAGMA table_info(verification_codes)")}
        if "attempts" not in code_columns:
            db.execute("ALTER TABLE verification_codes ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0")
        user_columns = {row[1] for row in db.execute("PRAGMA table_info(users)")}
        if "avatar_data_url" not in user_columns:
            db.execute("ALTER TABLE users ADD COLUMN avatar_data_url TEXT NOT NULL DEFAULT ''")
        if "signature" not in user_columns:
            db.execute("ALTER TABLE users ADD COLUMN signature TEXT NOT NULL DEFAULT ''")


def normalize_email(value: Any) -> str:
    email = str(value or "").strip().lower()
    if not EMAIL_RE.fullmatch(email) or len(email) > 254:
        raise ValueError("请输入有效的邮箱地址")
    return email


def password_hash(password: str) -> str:
    if len(password) < 8 or len(password) > 128:
        raise ValueError("密码长度需要为 8 到 128 位")
    salt = secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)
    return "pbkdf2_sha256$600000$%s$%s" % (
        base64.urlsafe_b64encode(salt).decode(),
        base64.urlsafe_b64encode(derived).decode(),
    )


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, rounds_text, salt_text, digest_text = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        rounds = int(rounds_text)
        salt = base64.urlsafe_b64decode(salt_text.encode())
        expected = base64.urlsafe_b64decode(digest_text.encode())
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, rounds)
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def code_hash(code: str) -> str:
    return hmac.new(required_secret(), code.encode(), hashlib.sha256).hexdigest()


def user_payload(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "email": row["email"],
        "displayName": row["display_name"],
        "school": row["school"],
        "major": row["major"],
        "avatarDataUrl": row["avatar_data_url"] or "",
        "signature": row["signature"] or "",
    }


def normalize_avatar(value: Any) -> str:
    avatar = str(value or "").strip()
    if not avatar:
        return ""
    if len(avatar.encode("utf-8")) > MAX_AVATAR_DATA_URL_BYTES or not AVATAR_DATA_URL_RE.fullmatch(avatar):
        raise ValueError("头像格式或大小不符合要求")
    try:
        encoded = avatar.split(",", 1)[1]
        decoded = base64.b64decode(encoded, validate=True)
    except (ValueError, IndexError, base64.binascii.Error) as error:
        raise ValueError("头像格式或大小不符合要求") from error
    if not decoded or len(decoded) > 420 * 1024:
        raise ValueError("头像格式或大小不符合要求")
    return avatar


def normalize_signature(value: Any) -> str:
    signature = str(value or "").strip()
    if len(signature) > 120:
        raise ValueError("个性签名不能超过 120 个字符")
    return signature


def send_verification_email(email: str, code: str) -> None:
    host = os.environ.get("UNIX_AUTH_SMTP_HOST", "smtp.qq.com")
    port = int(os.environ.get("UNIX_AUTH_SMTP_PORT", "465"))
    username = os.environ.get("UNIX_AUTH_SMTP_USERNAME", "")
    password = os.environ.get("UNIX_AUTH_SMTP_PASSWORD", "")
    sender = os.environ.get("UNIX_AUTH_SMTP_FROM", username)
    sender_name = os.environ.get("UNIX_AUTH_SMTP_FROM_NAME", "UniX")
    use_tls = os.environ.get("UNIX_AUTH_SMTP_USE_TLS", "false").lower() == "true"
    if not username or not password or not sender:
        raise RuntimeError("SMTP 配置不完整")
    message = EmailMessage()
    message["Subject"] = "UniX 注册验证码"
    message["From"] = f"{sender_name} <{sender}>"
    message["To"] = email
    message.set_content(
        f"你的 UniX 注册验证码是：{code}\n\n验证码 10 分钟内有效。如果不是你本人操作，请忽略这封邮件。"
    )
    if use_tls and port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=15) as client:
            client.login(username, password)
            client.send_message(message)
    elif use_tls:
        context = ssl.create_default_context()
        with smtplib.SMTP(host, port, timeout=15) as client:
            client.starttls(context=context)
            client.login(username, password)
            client.send_message(message)
    else:
        with smtplib.SMTP(host, port, timeout=15) as client:
            client.login(username, password)
            client.send_message(message)


def create_session(db: sqlite3.Connection, user_id: int) -> str:
    raw = secrets.token_urlsafe(48)
    token_hash = hashlib.sha256(raw.encode()).hexdigest()
    created = now()
    db.execute("DELETE FROM sessions WHERE expires_at <= ?", (created,))
    db.execute(
        "INSERT INTO sessions(token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (token_hash, user_id, created, created + SESSION_DAYS * 86400),
    )
    return raw


def user_for_token(db: sqlite3.Connection, token: str | None) -> sqlite3.Row | None:
    if not token:
        return None
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    return db.execute(
        "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id "
        "WHERE sessions.token_hash = ? AND sessions.expires_at > ?",
        (token_hash, now()),
    ).fetchone()


class AuthHandler(BaseHTTPRequestHandler):
    server_version = "UniXAuth/0.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Do not log email addresses, cookies, or request bodies.
        super().log_message("%s", format % args)

    def send_json(self, status: int, payload: dict[str, Any], cookies: list[str] | None = None) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        if cookies:
            for cookie in cookies:
                self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BODY_BYTES:
            raise ValueError("请求内容无效")
        try:
            value = json.loads(self.rfile.read(length))
        except json.JSONDecodeError as error:
            raise ValueError("请求内容无效") from error
        if not isinstance(value, dict):
            raise ValueError("请求内容无效")
        return value

    def cookies(self) -> SimpleCookie[str]:
        parsed: SimpleCookie[str] = SimpleCookie()
        parsed.load(self.headers.get("Cookie", ""))
        return parsed

    def trusted_write_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        return not ALLOWED_ORIGINS or origin.rstrip("/") in ALLOWED_ORIGINS

    def send_code_rate_limited(self) -> bool:
        address = self.headers.get("X-Real-IP") or self.client_address[0]
        current = now()
        with _send_code_lock:
            attempts = [stamp for stamp in _send_code_attempts.get(address, []) if current - stamp < SEND_CODE_IP_WINDOW]
            if len(attempts) >= SEND_CODE_IP_LIMIT:
                _send_code_attempts[address] = attempts
                return True
            attempts.append(current)
            _send_code_attempts[address] = attempts
            if len(_send_code_attempts) > 4096:
                for key, stamps in list(_send_code_attempts.items()):
                    if not stamps or current - stamps[-1] >= SEND_CODE_IP_WINDOW:
                        _send_code_attempts.pop(key, None)
        return False

    def session_cookie(self, token: str, max_age: int) -> str:
        forwarded_proto = self.headers.get("X-Forwarded-Proto", "https").lower()
        secure = "; Secure" if COOKIE_SECURE and forwarded_proto != "http" else ""
        return f"unix_auth={token}; Max-Age={max_age}; Path=/unix-auth; HttpOnly{secure}; SameSite=Lax"

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "same-origin")
        self.send_header("Access-Control-Allow-Credentials", "true")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
        self.end_headers()

    def do_GET(self) -> None:
        if self.path == "/health":
            self.send_json(HTTPStatus.OK, {"status": "ok"})
            return
        if self.path != "/api/v1/auth/me":
            self.send_json(HTTPStatus.NOT_FOUND, {"code": "NOT_FOUND", "message": "未找到接口"})
            return
        with db_connect() as db:
            cookie = self.cookies().get("unix_auth")
            row = user_for_token(db, cookie.value if cookie else None)
        if not row:
            self.send_json(HTTPStatus.UNAUTHORIZED, {"code": "UNAUTHENTICATED", "message": "请先登录"})
            return
        self.send_json(HTTPStatus.OK, {"user": user_payload(row)})

    def do_PATCH(self) -> None:
        if not self.trusted_write_origin():
            self.send_json(HTTPStatus.FORBIDDEN, {"code": "ORIGIN_NOT_ALLOWED", "message": "请求来源不受信任"})
            return
        if self.path != "/api/v1/auth/me":
            self.send_json(HTTPStatus.NOT_FOUND, {"code": "NOT_FOUND", "message": "未找到接口"})
            return
        try:
            payload = self.read_json()
            display_name = str(payload.get("displayName", "")).strip()
            school = str(payload.get("school", "")).strip()
            major = str(payload.get("major", "")).strip()
            avatar_data_url = normalize_avatar(payload.get("avatarDataUrl"))
            signature = normalize_signature(payload.get("signature"))
            if not display_name or len(display_name) > 80:
                raise ValueError("请填写有效的显示名称")
        except ValueError as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"code": "INVALID_REQUEST", "message": str(error)})
            return
        with db_connect() as db:
            cookie = self.cookies().get("unix_auth")
            row = user_for_token(db, cookie.value if cookie else None)
            if not row:
                self.send_json(HTTPStatus.UNAUTHORIZED, {"code": "UNAUTHENTICATED", "message": "请先登录"})
                return
            db.execute(
                "UPDATE users SET display_name = ?, school = ?, major = ?, avatar_data_url = ?, signature = ? WHERE id = ?",
                (display_name, school[:120], major[:120], avatar_data_url, signature, row["id"]),
            )
            updated = db.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
        self.send_json(HTTPStatus.OK, {"user": user_payload(updated)})

    def do_POST(self) -> None:
        if not self.trusted_write_origin():
            self.send_json(HTTPStatus.FORBIDDEN, {"code": "ORIGIN_NOT_ALLOWED", "message": "请求来源不受信任"})
            return
        routes = {
            "/api/v1/auth/send-code": self.send_code,
            "/api/v1/auth/register": self.register,
            "/api/v1/auth/login": self.login,
            "/api/v1/auth/logout": self.logout,
        }
        handler = routes.get(self.path)
        if not handler:
            self.send_json(HTTPStatus.NOT_FOUND, {"code": "NOT_FOUND", "message": "未找到接口"})
            return
        try:
            handler()
        except Exception:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"code": "INTERNAL_ERROR", "message": "认证服务暂时不可用"})

    def send_code(self) -> None:
        if self.send_code_rate_limited():
            self.send_json(HTTPStatus.TOO_MANY_REQUESTS, {"code": "RATE_LIMITED", "message": "请求过于频繁，请稍后再试"})
            return
        try:
            payload = self.read_json()
            email = normalize_email(payload.get("email"))
        except ValueError as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"code": "INVALID_EMAIL", "message": str(error)})
            return
        created = now()
        with db_connect() as db:
            recent = db.execute(
                "SELECT created_at FROM verification_codes WHERE email = ? AND purpose = 'signup' "
                "ORDER BY created_at DESC LIMIT 1",
                (email,),
            ).fetchone()
            if recent and created - recent["created_at"] < CODE_COOLDOWN_SECONDS:
                self.send_json(HTTPStatus.TOO_MANY_REQUESTS, {"code": "CODE_COOLDOWN", "message": "请稍后再获取验证码"})
                return
            if db.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
                self.send_json(HTTPStatus.CONFLICT, {"code": "EMAIL_EXISTS", "message": "该邮箱已经注册"})
                return
            code = f"{secrets.randbelow(1_000_000):06d}"
            db.execute(
                "INSERT INTO verification_codes(email, purpose, code_hash, created_at, expires_at) VALUES (?, 'signup', ?, ?, ?)",
                (email, code_hash(code), created, created + CODE_TTL_SECONDS),
            )
        try:
            send_verification_email(email, code)
        except Exception:
            with db_connect() as db:
                db.execute("DELETE FROM verification_codes WHERE email = ? AND created_at = ?", (email, created))
            raise
        self.send_json(HTTPStatus.OK, {"expiresIn": CODE_TTL_SECONDS})

    def register(self) -> None:
        try:
            payload = self.read_json()
            email = normalize_email(payload.get("email"))
            password = str(payload.get("password", ""))
            code = str(payload.get("code", "")).strip()
            display_name = str(payload.get("displayName") or email.split("@", 1)[0]).strip()
            if len(code) != 6 or not code.isdigit():
                raise ValueError("请输入 6 位邮箱验证码")
            if not display_name or len(display_name) > 80:
                raise ValueError("请填写有效的显示名称")
        except ValueError as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"code": "INVALID_REQUEST", "message": str(error)})
            return
        with db_connect() as db:
            if db.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
                self.send_json(HTTPStatus.CONFLICT, {"code": "EMAIL_EXISTS", "message": "该邮箱已经注册"})
                return
            verification = db.execute(
                "SELECT * FROM verification_codes WHERE email = ? AND purpose = 'signup' AND used_at IS NULL "
                "ORDER BY created_at DESC LIMIT 1",
                (email,),
            ).fetchone()
            if not verification or verification["expires_at"] <= now():
                self.send_json(HTTPStatus.BAD_REQUEST, {"code": "INVALID_CODE", "message": "验证码无效或已过期"})
                return
            if verification["attempts"] >= MAX_CODE_ATTEMPTS:
                self.send_json(HTTPStatus.BAD_REQUEST, {"code": "INVALID_CODE", "message": "验证码尝试次数过多，请重新获取"})
                return
            if not hmac.compare_digest(verification["code_hash"], code_hash(code)):
                db.execute("UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ?", (verification["id"],))
                self.send_json(HTTPStatus.BAD_REQUEST, {"code": "INVALID_CODE", "message": "验证码无效或已过期"})
                return
            hashed_password = password_hash(password)
            try:
                cursor = db.execute(
                    "INSERT INTO users(email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?)",
                    (email, hashed_password, display_name, now()),
                )
            except sqlite3.IntegrityError:
                self.send_json(HTTPStatus.CONFLICT, {"code": "EMAIL_EXISTS", "message": "该邮箱已经注册"})
                return
            db.execute("UPDATE verification_codes SET used_at = ? WHERE id = ?", (now(), verification["id"]))
            token = create_session(db, cursor.lastrowid)
            row = db.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
        self.send_json(HTTPStatus.CREATED, {"user": user_payload(row)}, [self.session_cookie(token, SESSION_DAYS * 86400)])

    def login(self) -> None:
        try:
            payload = self.read_json()
            email = normalize_email(payload.get("email"))
            password = str(payload.get("password", ""))
        except ValueError as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"code": "INVALID_REQUEST", "message": str(error)})
            return
        with db_connect() as db:
            row = db.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                self.send_json(HTTPStatus.UNAUTHORIZED, {"code": "INVALID_CREDENTIALS", "message": "邮箱或密码不正确"})
                return
            token = create_session(db, row["id"])
        self.send_json(HTTPStatus.OK, {"user": user_payload(row)}, [self.session_cookie(token, SESSION_DAYS * 86400)])

    def logout(self) -> None:
        with db_connect() as db:
            cookie = self.cookies().get("unix_auth")
            if cookie:
                token_hash = hashlib.sha256(cookie.value.encode()).hexdigest()
                db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
        self.send_json(HTTPStatus.OK, {"ok": True}, [self.session_cookie("", 0)])


def main() -> None:
    required_secret()
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), AuthHandler)
    print(f"UniX auth listening on {HOST}:{PORT}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
