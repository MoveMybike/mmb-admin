# Password update API: what the admin app needs from the backend

The admin app has two password screens. Both call the endpoints below and show a clear
"not available on the server yet" message until they exist. Passwords are always sent in the
**JSON body** (never in the URL or query string, which end up in access logs).

Password rule used by the screens (the backend should enforce the same):
**8 to 40 characters, at least one letter and one number, no leading/trailing spaces.**

---

## 1. Change my own password: Profile page

`PUT /v1/admin/changePassword` (any signed-in user; `Authorization: Bearer <jwt>`)

```json
{ "currentPassword": "old-secret", "newPassword": "N3w-secret" }
```

- The user is the one in the JWT; there is no user id in the body.
- Wrong `currentPassword` → **400** with `{ "message": "Current password is incorrect" }`.
  (The app also accepts 401 here and does **not** log the user out for it.)
- New password breaks the rule, or equals the current one → **400** with a `message`.
- Success → **200** (body optional).
- Recommended: invalidate the user's other sessions / tokens after a change.

## 2. Reset another user's password: User Management (Admins)

`PUT /v1/admin/updateUserPassword` (`ROLE_ADMIN` only; others → **403**)

```json
{ "userId": 42, "newPassword": "Tmp-7Kq9xPm2" }
```

- Unknown `userId` → **404** with a `message`.
- New password breaks the rule → **400** with a `message`.
- Success → **200** (body optional).
- Recommended: invalidate that user's existing sessions / tokens, and optionally mark the
  password as temporary so the user is asked to change it at next login.

## Both endpoints

- Store only a strong hash (bcrypt / argon2), never the password itself.
- Never write passwords to logs (request-body logging must exclude these two endpoints).
- Record an audit entry: who changed whose password, and when (not the password).
- Rate-limit `changePassword` failures (wrong current password) like the login endpoint.
