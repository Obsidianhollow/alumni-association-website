# AGCS Haldia alumni API

Express API for the alumni association site. Members register, apply, and pay by UPI. Admins verify those payments, approve memberships, and manage notices, events, donations, and reports.

The website is a separate project. It calls this API with `credentials: "include"` and reads the base URL from `VITE_API_URL`.

## Run it

Node.js 18 or newer.

```bash
cp .env.example .env
npm install
npm run dev
```

`npm run dev` restarts on file changes. `npm start` runs it once. The example env uses port **5001** because macOS AirPlay often occupies 5000. Check `GET /api/health`.

## Environment

Copy `.env.example` and fill in real values. `.env` is gitignored.

| Variable | Purpose |
| --- | --- |
| `PORT` | Listen port. Code default is `5000`. |
| `HOST` | Bind address. Default `0.0.0.0`. |
| `NODE_ENV` | `development` skips the API rate limit. `production` allows 100 requests per 15 minutes. |
| `MONGODB_URI` | MongoDB connection string. The app database name is `alumni_app`. |
| `CLIENT_URL` | Allowed browser origin for cookies and CORS. Comma-separate more than one. |
| `JWT_SECRET` | Signs the `memberToken` and `adminToken` cookies. |
| `JWT_EXPIRES_IN` | Cookie lifetime, for example `1d`. |
| `SUPER_ADMIN_PASSWORD` | Used only by the super-admin script. 12–128 characters. |
| `UPI_ID` | Fallback UPI ID when Admin → Settings has no receiving account. |
| `UPI_PAYEE_NAME` | Fallback payee name. |
| `IMAGEKIT_PRIVATE_KEY` | Stores payment screenshots, notices, and event images. |

Razorpay helpers exist in the membership payment code, but those routes are not mounted.

## First super admin

Set `MONGODB_URI` and `SUPER_ADMIN_PASSWORD`, then:

```bash
node scripts/createSuperAdmin.js
```

The script asks for a name and email. It refuses to run if a super admin already exists. Later admins are invited from Admin Access.

## Auth

Logins set httpOnly cookies: `memberToken` for alumni and `adminToken` for the admin panel. Send requests with credentials. A password change bumps `tokenVersion` and signs out other sessions.

## Routes

| Prefix | Who | What |
| --- | --- | --- |
| `/api/auth` | Public, then member | Register, log in, profile, log out |
| `/api/membership` | Public fee, then member or admin | Apply, UPI QR, payment proof, review applications, fee and receiving account |
| `/api/donations` | Public, then admin | Create a donation, show its QR, submit a UTR and screenshot, verify or reject |
| `/api/notices` | Public, then admin | Published notices, and admin create, edit, delete |
| `/api/events` | Public, then admin | Published events. The first empty database is seeded with the original meets. |
| `/api/reports` | Admin | Membership and donation totals, plus CSV export |
| `/api/admin` | Public, then admin | Admin login, account, notifications, members, invitations, and access requests |
| `/api/health` | Public | Liveness check |

Admin actions are limited by the permissions on the admin account. A super admin bypasses those checks.

Notifications are not a separate inbox. `GET /api/admin/notifications` lists membership payments to verify, paid applications ready for approval, donations to verify, and pending admin access requests. An item disappears when that work is finished.
