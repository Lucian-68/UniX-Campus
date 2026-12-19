# UniX Auth Service

This is an isolated standard-library Python service for UniX account creation,
email verification, login, logout, and profile updates. It owns its SQLite
database and listens only on `127.0.0.1`; Nginx exposes it under `/unix-auth`.

Endpoints:

- `POST /api/v1/auth/send-code` with `{ "email": "..." }`
- `POST /api/v1/auth/register` with `{ "email": "...", "password": "...", "code": "...", "displayName": "..." }`
- `POST /api/v1/auth/login` with `{ "email": "...", "password": "..." }`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`
- `PATCH /api/v1/auth/me` with profile fields (`displayName`, `school`, `major`, `avatarDataUrl`, `signature`)

Passwords are PBKDF2-SHA256 hashes. Sessions and verification codes are stored
as hashes. The browser receives an HttpOnly, Secure, SameSite cookie; no SMTP
secret or password is sent to the frontend. Existing databases are migrated at
startup to add the optional avatar and signature columns without replacing data.

For local HTTP development only, set `UNIX_AUTH_COOKIE_SECURE=false`. Production
must keep it `true` behind HTTPS. The service defaults to `127.0.0.1:18543` so
it does not overlap the existing AI proxy or other server projects.
