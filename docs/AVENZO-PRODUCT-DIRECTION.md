# AVENZO product direction

Recorded on 2026-12-14 from the owner. Treat this as ongoing project guidance,
not as permission to delete data or apply production changes without review.

- Social product: use Instagram as a usability reference for account creation,
  profiles, feed, discover, 24-hour moments, short vertical Reels, messages,
  activity, saved items and settings. AVENZO retains its own logo and visual
  identity. Design each surface, its icons and interactions intentionally.
- Visual direction: simple solid surfaces, clean spacing and a single brand
  accent. Keep both themes; avoid pastel gradients, blur and decorative cards.
- Existing accounts and data are not disposable. Check the linked deployment
  and aggregate counts before migrations. Keep account IDs and saved settings.
  Never reset, silently rename, or invent data from a prior database reset.
- One owner-chosen username per account. Enforce uniqueness case-insensitively
  at the database level, make a successfully assigned username immutable, and
  keep display names editable. Explain that distinction before signup.
- Users can create genuine text, image and video posts and short vertical
  videos, with clear upload, pending, error and success states. Use real
  authenticated data, visibility rules and storage; no demo data in production.
- Messages and all other primary screens must have distinct responsive
  designs, meaningful icons, private data handling, empty/loading/error states
  and keyboard accessibility.
- No global slow-connection banner. A genuine offline notice may remain;
  reduced-data behavior should not interrupt use with a banner.
- Desktop web first; no native mobile build unless requested. Keep existing
  mobile-web layouts usable. Aim for smooth high-refresh scrolling without
  assuming a fixed FPS across devices, browsers or video sources.
- Keep each update in its own commit, branch and build. Test desktop and
  mobile. Keep preview and production separate, and verify the target
  database before any account tests, writes or promotion.
