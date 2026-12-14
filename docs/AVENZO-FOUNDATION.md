# AVENZO Studio rebuild

## Baseline and risks

The production domain points to the December 3 Home rebuild, not GitHub `main`.
The live Supabase project currently has only the accounts/settings tables.
The previous client still queried missing social relations and quietly rendered an
empty feed on errors. Reapplying the old migration history or resetting the database
would risk existing accounts and settings, and would not restore deleted rows.

This branch keeps the existing Auth project, credentials, profile ids, account flows,
MFA and original bundled logo. A new prefixed schema and separate private storage
bucket restore social features without dropping or altering the five surviving
tables. No SQL in this branch should be applied to production without review.
The frontend distinguishes a missing migration or outage from a genuinely empty feed.

## Rollout order

1. Run the new migration against an isolated Supabase project/schema with the
   surviving account tables; use separate preview environment variables.
2. Verify two test accounts, MFA, private/blocked access, publishing, media, saves,
   follows, DMs and mobile. Do not reuse real user accounts for smoke tests.
3. Approve the additive production migration and Vercel promotion separately.
4. Roll back by repointing the deployment; retain the new tables while diagnosing.
   The migration is not a recovery source for old deleted social data.

The supported foundation is Home, Discover, moments, clips, saves, activity,
profiles and one-to-one text messages. The legacy Android shell, calls, group
messages, channels, and admin routes are not migrated in this foundation.

### Independent backend check

Run `npm ci`, then `npm run build`. For the isolated PostgreSQL policy test,
install `@electric-sql/pglite` outside the app and set
`DB_TEST_PGLITE_PATH` to its absolute `dist/index.js`. Run
`node --test tests/studio-rls.test.mjs`. This is not a live Supabase Auth or
Storage API smoke test; it validates the migration and database policies with
local test accounts and a minimal Supabase schema fixture.
