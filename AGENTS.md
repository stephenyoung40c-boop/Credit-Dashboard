# AGENTS.md: Credit Dashboard

Next.js 14 + Supabase app that tracks Stephen and Katie's card credits, certificates, points and hotel bookings. Live: https://credit-dashboard-v4.vercel.app. Shared rules: `AGENTS.md` in the private repo `stephenyoung40c-boop/ai-context`.

- Pull `main` first, commit to `main`, push. The push deploys by itself; never use `vercel --prod`. Then check the live URL once.
- Data-only changes go straight to Supabase, no deploy. After a live schema change, save the same SQL in `supabase/migrations/`.
- `usage_log` decides whether a credit is used: no row means unused. `autopilot = true` also shows as used.
- Pick months and years with `src/lib/central-today.ts`, never a bare `new Date()`.
- Points are valued at each program's own portal rate, not a transfer-partner estimate.
- Free plans only. This repo is public: no secrets, account numbers or personal details.
- Testing: run `npm run build` once and look at the changed screen once. Check more only for schema, saved data, money or date logic.
- Change only what was asked; list other ideas at the end.
