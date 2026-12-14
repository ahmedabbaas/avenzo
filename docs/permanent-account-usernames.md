# Permanent AVENZO usernames

Existing users keep their current username, account ID, credentials, profile,
settings, and content. Previous usernames remain reserved; they are not aliases
for sign-in and are not offered to new users. Account deletion still removes
the account and profile using existing behavior without releasing the username.

New signups continue to use the existing Supabase Auth flow. The database,
rather than a preliminary availability check or an interface field, is the final
authority for reservation. The existing lowercase format and uniqueness
constraint make the signup handle case-insensitive. The new partial unique index
reserves one account username per account without purging past reservations.

The old settings RPC accepts an exact normalized no-op and rejects any attempt
to rename. Profile details such as display name and bio remain editable. The
signup endpoint rechecks availability when a concurrent conflict is masked by
a generic Supabase Auth error.

## Validate in isolation

With PGlite installed in a scratch directory or in this checkout:

```sh
AVENZO_PGLITE_MODULE=/path/to/node_modules/@electric-sql/pglite/dist/index.js \
  node --test scripts/test-permanent-account-usernames.mjs
```

The test creates disposable PostgreSQL databases with legacy signup, settings
and username SQL. It doesn't read or alter live accounts.

## Release

1. Confirm a current database backup and validate on a non-production copy first.
   Check profile-to-claim ownership in aggregate; do not normalize or rename
   existing data to make a migration pass.
2. Apply only the new permanent-username migration to the intended database.
   It acquires short-lived locks, then validates ownership and updates the
   claim metadata in one transaction. On conflicting data or lock timeout it
   aborts without a partial migration.
3. Verify signup with synthetic data in staging, confirming email verification,
   case-insensitive collision handling, and login by unchanged username.
   Release the matching read-only settings interface afterward or alongside it.
   The backend remains compatible with older settings clients.
