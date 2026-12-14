# Instagram reference / AVENZO comparison

Instagram's current public web page was checked directly. It showed a split
introduction and sign-in, not the signed-in feed. For signed-in patterns this
review uses Meta's own public product examples; exact web/mobile layouts and
regional experiments are not interchangeable. No Instagram source code,
identity, content, assets, or accounts were used in the implementation.

| Surface | Instagram reference | AVENZO before | AVENZO decision |
| --- | --- | --- | --- |
| Home | Stories at the top, with Following as a separate feed choice. | Composer had the first full-width card; Moments had no entry when empty. | Moments first, real avatar circles and an always-available Your moment action. For you and Following remain separate. |
| Posts | Media is the focal point of the feed. | Caption appeared above media with a prominent divider. | Author, media, actions, then caption. Preserve Like, comment, copy link and save; desktop image double-click likes without unliking. |
| Mobile nav | Public Meta examples show Reels and DMs easy to reach. | Discover split Home from Clips and Messages. | Home, Reels, Messages, Discover, Profile; keep quick access for activity and saved posts. |
| DMs | Threads have a separate inbox. | First solid preview still had a basic list and thread. | Retain AVENZO's separately tested inbox with search, paging and retry. No claim of message pinning or edit parity. |
| Profile / Discover | Dedicated visual surfaces, separate from the feed. | Profile showed a post list. Discover searched people. | Keep as separate work; no fake follower counts, recommended users or posts. |
| Identity | Instagram colors and mark. | AVENZO already has a solid light/dark palette. | Keep the canonical AVENZO logo; retain solid surfaces and the single lime accent. |

References: [Instagram's public web entry](https://www.instagram.com/),
[Meta: feed controls](https://about.fb.com/news/2022/03/two-new-ways-to-control-your-instagram-feed/),
[Meta: app navigation and its India test](https://about.fb.com/news/2025/09/in-india-instagram-debuts-a-reels-first-experience-for-its-mobile-app/),
[Meta: creative features](https://about.fb.com/news/2023/11/new-ways-to-create-content-on-instagram/),
[Meta: DM examples](https://about.fb.com/news/2024/03/instagram-dm-updates/).

## Subsequent independent builds

- Reels: vertical scroll surface, previous/next and keyboard navigation; only
  the active reel may autoplay, subject to user preferences. The composer
  previews the selected media and can retry publishing without another upload.
- Profile: a media grid and separate server-filtered Posts and Reels tabs.
  Own profiles link to Saved. Existing visibility rules still govern every
  item. Discover remains people search, not an imitation recommendation engine.
