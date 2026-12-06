# Security notes: MMB admin app

What is handled in this app, what the web server and backend must do, and what is left.

## Handled in the app

| Area | What is in place |
|---|---|
| Build tool | Vite (`vite.config.js`) replaces the unmaintained Create React App (`react-scripts`) and its outdated dependency tree. Needs Node.js 22.12+ (Node 16 is end-of-life). |
| Content Security Policy | `index.html` sets a CSP from `REACT_APP_CSP` (one per env file: `.env.localhost`, `.env.development`, `.env.production`). Only the app's own scripts may run; data may only be sent to that environment's backend. The dev server relaxes it just for live reload; built files never are. |
| No inline script / no source maps | Vite builds emit no inline scripts and (per `vite.config.js`) no source maps, so the readable source code is not published. |
| Error logging | `src/utils/logError.js`: failed requests are logged as method / path / status / message only, never the login token, the request body (customer details, passwords) or query strings. |
| Login redirect | `safeNextPath` (`src/common/RequireAuth.js`) only allows in-app paths after login and refuses backslashes, tabs/control characters and their %-encoded forms (React Router 6 open-redirect advisories). |
| Pages | Every page needs a valid login; role-only pages are checked on screen (the backend must still enforce roles). |
| Logout | Clears the login and the old cached customer data; other tabs log out too. |
| Packages | `axios` 1.x, `react-router-dom` 6.30.x; unused / vulnerable packages removed (`moment`, `react-datepicker`, `react-table`, `styled-components`, `react-validation`, `validator`). |

## Web server: response headers to add

These cannot be set from inside the app (a `<meta>` tag can't do them). Add them on whatever
serves the built files (Nginx, Apache, S3/CloudFront, Netlify, …):

```
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Frame-Options: DENY
Content-Security-Policy: frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

- `X-Frame-Options` / `frame-ancestors` stop other sites from loading the admin app in a hidden
  frame (clickjacking).
- Serve the app over HTTPS only and redirect HTTP to HTTPS.
- Serve `index.html` with `Cache-Control: no-cache` so a security fix reaches users on the next visit.

## Backend

- **Login token storage:** the JWT is kept in `localStorage`, readable by any script that gets
  onto the page (the CSP above makes that much harder). Safer: an `httpOnly`, `Secure`,
  `SameSite=Strict` cookie set by the backend.
- **Rate-limit** `/api/auth/signin` and `/v1/admin/changePassword` (lock out after repeated failures).
- **Sign Up** (`/api/auth/signup`) is public: new accounts must get **no** staff roles until an
  Admin assigns them.
- **Enforce every role check on the server** (the screen checks are only for convenience).
- **CORS:** allow only the admin app's own origin(s), not `*`.
- Passwords: see `docs/user-password-api.md`.

## Packages (`npm audit`)

- Create React App was replaced by Vite and React Router moved to 7.x, which removes the
  `react-scripts` dependency tree (webpack-dev-server, jest, svgo, websocket-driver, …) and the
  React Router 6 advisories. Run `npm audit` after any dependency change.
- Keep Node.js on a supported LTS (22.x) on developer machines **and** the build/deploy server.
- The dev server (`npm run start:*`) listens only on `localhost`.
