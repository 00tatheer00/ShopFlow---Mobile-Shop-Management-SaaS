# ShopFlow Architecture

## System context

ShopFlow is a Next.js application for mobile retail operations. The browser communicates with Next.js App Router pages and Server Actions. Server-side application code uses Supabase for authentication and PostgreSQL data access.

```mermaid
flowchart TD
  U[Shop user] --> B[Browser / PWA]
  B --> N[Next.js App Router]
  N --> A[Authentication and shop access]
  N --> S[Server Actions and data access]
  A --> SB[Supabase Auth]
  S --> DB[(Supabase PostgreSQL)]
  DB --> RLS[Row Level Security]
  N --> P[POS, inventory, customers, purchases, reports]
```

## Main application areas

- Authentication and password recovery: `src/app/(auth)/`
- Shop operations and dashboard: `src/app/(dashboard)/`
- Platform administration: `src/app/admin/`
- Shared UI: `src/components/`
- Supabase clients, validation, and application helpers: `src/lib/`
- SQL migrations: `supabase/migrations/`
- PWA assets: `public/`

## Data isolation and trust boundaries

1. A user authenticates through Supabase Auth.
2. Protected application routes enforce shop access before rendering shop operations.
3. Database access is scoped to the authenticated shop.
4. PostgreSQL Row Level Security is the real enforcement boundary. The Supabase anon key ships to every browser, so any signed-in user can call PostgREST directly and skip the Server Actions. Every rule must therefore hold in the database:
   - Tenant policies limit rows to `get_user_shop_id()`.
   - Restrictive role policies (migration 011) limit writes on catalogue, purchasing, expense and financial tables to owners and managers.
   - Cashiers write sales and udhaar only through the `process_sale`, `record_udhaar_payment` and `add_udhaar_credit` functions.
   - `SECURITY DEFINER` functions derive the caller's shop and role from `auth.uid()` (`require_shop_role`) and never accept a shop ID from the caller. Internal helpers have `EXECUTE` revoked from API roles.
   - Shop owners can manage only manager/cashier memberships of other users in their own shop; a user has at most one active membership.
   - Users cannot change `profiles.email`, and only super admins can change a shop's status, plan or billing fields.
5. The privileged service-role client is server-only and must never be exposed to browser code.
6. POS checkout, sale cancellation and udhaar entries each run in a single database transaction with row locks, so stock, IMEI state, payments and ledger balances cannot be left half-written or raced.
7. The service worker never caches HTML pages, and logout clears browser caches, so shop data does not outlive a session on a shared device.

Routing guard: `src/proxy.ts` (Next.js 16 proxy, formerly middleware) refreshes the Supabase session and redirects unauthenticated requests. Server Components still re-check access with `getAuthUser()` / `requireRole()`.

## Operational notes

- Apply migrations in filename order and review them before production rollout.
- Keep environment-specific values outside source control.
- Test tenant isolation with at least two independent shop accounts (`npm run test:db` does this against a local PostgreSQL).
- Validate authorization on every server action that mutates data.
- Confirm backup and restore procedures for the production Supabase project.

## Scope

This document describes the architecture visible in the repository structure and current application entry points. It is not a substitute for a full database threat model or deployment review.
