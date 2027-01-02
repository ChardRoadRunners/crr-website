# Automatic Facebook and Instagram posts

Built December 2026, at Kate's request (she runs the club's social media). A
webmaster publishes a race report or club news post in the CMS, and it goes to
the club's Facebook Page and Instagram without anyone posting it again, and
without the webmaster needing either login.

## The parts

1. **Two CMS fields** on race reports and club news: **Post to Facebook and
   Instagram** (ticked by default for a new post) and an optional **Social media
   caption**. See `docs/content-model.md`.
2. **A settings entry**, CMS → Pages → *Facebook and Instagram posts*
   (`src/content/pages/social.md`): the Instagram hashtags, and the line added
   where a post is too long for Instagram.
3. **The build** (`src/utils/social.ts`) writes `/social.json`: every ticked,
   published post dated on or after `SOCIAL_START`, oldest first, with the
   Facebook and Instagram words already written and the addresses of JPEG copies
   of its photos, at `/social/<collection>/<post>/<n>.jpg` (own shape, for
   Facebook) and `<n>-square.jpg` (for Instagram).
4. **A Worker**, `workers/social-poster/`, reads that file at each posting time
   and posts the next item. Its README covers setup, going live, renewing the
   Facebook token and the limits.

All the decisions about what a post says live in the build, where they can be
seen in `/social.json` before anything goes out. The Worker only carries them
to Meta.

## Decisions, and why

- **The Page, not the Group.** Meta took publishing to Groups out of its API in
  April 2024. The Page is the club's public Facebook; the Page is a member of
  the Group, so an admin can share a post into the Group with one tap. After
  each post reaches Facebook, Kate gets an email with a link to it as a nudge
  to do that (Matthew, 23 December 2026; `SHARE_EMAIL` switches it off).
- **Our own Worker, not a posting service.** Kate wanted several photos, the
  full text and set posting times. Feed-reading services post a title, a link
  and one picture the moment something appears. Meta's API and the Worker are
  both free.
- **Separate Facebook and Instagram posts**, not Instagram's own share to
  Facebook, which would carry the cut-off and hashtags onto Facebook. That
  setting must stay **off** on the club's Instagram, or every post shows twice.
- **Facebook gets a real post** (photos and full text), never a link post, and
  no hashtags.
- **Instagram:** at most 2,200 characters. Longer posts are cut at the end of a
  sentence with "Read the full report on our website, link in bio" (Kate was
  happy with an automatic cut). Members' words are cut, never reworded. Only the
  club's own hashtags: generic ones do nothing.
- **Photos are square for Instagram, fitted whole with club purple bands**,
  never cropped. Instagram cuts a carousel to its first photo's shape, and the
  build cannot see faces, so cropping would cut people out of group photos.
  Facebook gets each photo at its own shape.
- **Posting times: weekdays 6pm, weekends 10am**, one post per slot.
- **Handicap results** go out as a club news post from the night, with the photo
  of the award handover. No special field.
- **Failure emails go to Kate.** Her address is the Worker's `ALERT_TO` secret,
  not in this repository.
- **The Facebook login is a real person's.** Facebook allows nothing else. The
  Worker holds a never-expiring Page token from a Page admin, as a Worker secret.
  Keep at least two real people as admins of the Page, the Meta business
  portfolio and the "CRR Social Poster" Meta app, so it can be renewed by
  somebody else.

## Still to do at go-live

- Kate turns off Instagram's "share to Facebook" the same day.
- ~~A second admin is added to the "CRR Social Poster" Meta app.~~ Done 22 Dec
  2026: Kate, through the business portfolio.
- `DRY_RUN` set to `"false"` in `workers/social-poster/wrangler.jsonc`.
