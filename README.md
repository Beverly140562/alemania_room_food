# Alemania Plaza Hotel — Food Ordering & Room Service

Starter implementation based on the supplied TOGAF Architecture Definition Document.

## Stack
- React + JavaScript + Vite
- Node.js + Express REST API
- Supabase PostgreSQL and Supabase Auth
- Cash-only payment (no card/e-wallet collection)

## Included features
- Public active menu and categories
- Cart and guest order submission
- Guest order lookup using order reference + guest name
- Staff login through Supabase Auth
- Staff order queue and kitchen status updates
- Room-service completion
- Cashier payment recording
- Admin menu/category management endpoints
- Daily report and audit endpoint
- SQL schema and transactional order-creation function

## Setup

### 1. Supabase
1. Create a Supabase project.
2. Open SQL Editor and run `supabase/schema.sql`.
3. Enable Email/Password in Supabase Authentication.
4. Create staff users in Supabase Auth.
5. Insert a staff profile for each staff Auth UUID into `staff_profiles` (see SQL comments).
6. Add approved menu categories/items using SQL or the admin endpoints.

### 2. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Set:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (backend only; never put this in frontend)
- `PORT` (optional, default 5000)
- `FRONTEND_URL` (optional, e.g. http://localhost:5173)

### 3. Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Set `VITE_API_URL=http://localhost:5000/api`.

## Staff roles
`kitchen`, `room_service`, `cashier`, `admin`, `manager`

Role rules are enforced on the Express server, not just hidden in the UI:
- Kitchen/admin: Pending → Processing → Ready
- Room service/admin: Ready → Completed
- Cashier/admin: record cash payment
- Admin: manage categories and menu items
- Manager/admin: daily reports and audit logs

## Important production tasks
This is a functional starter, not a production approval. Before deployment:
- Configure Supabase Auth redirect URLs and strong staff passwords/MFA policy.
- Review RLS and restrict database access. The API uses service-role credentials server-side.
- Configure HTTPS, secret management, backups and restore tests.
- Add rate limiting, monitoring, retention policy, privacy notice, and sponsor-approved room/delivery rules.
- Add receipt/refund policy and guest order verification improvements as hotel policy requires.
- Replace sample styling and seed menu with the hotel's approved menu.

The project intentionally excludes reservations, check-in/check-out, online payments, PMS/POS integration, and public delivery marketplace features.
