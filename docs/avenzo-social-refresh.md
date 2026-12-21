# Avenzo social refresh

Avenzo should feel familiar to people who already use a photo-and-video social app, without borrowing Instagram's assets, logo, visual identity, or exact screens. Keep the approved Avenzo shell and product naming, keep media central, and use the same layout rules on responsive web and in the Android shell.

## Initial review branch

- **Home:** refreshed Moments, For you / Following navigation and media-first post cards; existing feed, composer and engagement actions remain in place.
- **Discover:** a media grid for posts and reels, separate from people search. Reuses the profile tile component and the existing authorized post-detail route. It never loads Moments. Access stays within the existing Studio RLS rules.
- **Profile:** retains Posts, Reels and Saved entry points, using the shared grid instead of a separate renderer.

## Next increments

| Area | Existing on the Studio production baseline | Next change to design and verify |
| --- | --- | --- |
| Create & posts | Caption plus a single attachment; like, comment, save and copy link | Multi-photo/video carousels with ordering and accessible controls; edit and drafts |
| Moments | 24-hour visibility, composer, tray and detail | Immersive viewer with sequencing, pause/keyboard controls and reply flow; then highlights and audience controls |
| Reels | Scrolling player, on-screen and keyboard navigation, preference-aware playback | Creation improvements: trim, cover, captions; then in-app sharing |
| Messages & activity | One-to-one messaging, likes and follow requests | Internal post sharing, unread and delivery states; then group conversations |
| Profiles & safety | Media grid, private accounts, follow requests and blocking | Improve profile editing and moderation/reporting in Studio; verify permissions with separate test users |
| Content discovery | Separate media and people views | Better thumbnails and topic/hashtag discovery; improve relevance after measuring real needs |

## Release guardrails

Use synthetic data for previews. Test private and blocked-account states, real uploads with dedicated staging accounts, accessibility and responsive layouts. Verify changes with the app's quality gate. Keep review branches separate from the production release branch and do not migrate or promote production as part of a design review.

Product references: [Instagram feed controls](https://about.fb.com/news/2022/03/two-new-ways-to-control-your-instagram-feed/) and [Instagram Reels](https://about.fb.com/news/2020/08/introducing-instagram-reels/). They inform interaction patterns, not Avenzo's visual design.
