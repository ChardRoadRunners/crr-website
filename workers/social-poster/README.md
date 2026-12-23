# Facebook and Instagram poster

Posts the club's race reports and news to the Facebook Page and Instagram, so
nobody has to post them again by hand.

A webmaster ticks **Post to Facebook and Instagram** on a post in the CMS (it is
ticked by default). The website build lists every ticked post in
[`/social.json`](https://chardroadrunners.com/social.json), with the words for
each platform already written and JPEG copies of the photos. This Worker reads
that file at each posting time and posts the oldest item it has not posted yet:

- **Weekdays at 6pm and weekends at 10am, UK time.** One post per slot.
- **Facebook:** the title and the whole text, never cut, with every photo at its
  own shape. No hashtags, no link.
- **Instagram:** the same photos made square with club purple bands, the title
  and text cut at the end of a sentence if it is over 2,200 characters, and the
  club hashtags. A post with no photo goes to Facebook only, because Instagram
  will not take one.
- It **records what it has posted** (in a KV store, a small database Cloudflare
  keeps for the Worker), so nothing goes out twice, even if one platform fails
  and the other succeeds.
- When a post reaches Facebook it **emails the alert address a link**, so it
  can be shared into the members' group by hand (`SHARE_EMAIL`).
- If a post fails it **emails the alert address** and tries again at the next
  slot. After three failures it gives up on that post, says so in the email, and
  moves on, so one bad post cannot block the queue.

What a post says is decided by the website build, in `src/utils/social.ts`, not
here. Why it works this way, and what Kate asked for: `docs/social-posting.md`.

## What it needs

| Name | Kind | What |
| :--- | :--- | :--- |
| `META_PAGE_TOKEN` | **Secret** | The never-expiring Page token for the Chard Road Runners Page. Never in the repository, a chat or a sheet. |
| `ALERT_TO` | **Secret** | Where failure emails go. Must be a verified destination address in Cloudflare Email Routing. A secret only because the repository is public. |
| `DRY_RUN` | Variable, in `wrangler.jsonc` | `"true"` logs what it would post and posts nothing. |
| `SITE_URL`, `FACEBOOK_PAGE_ID`, `INSTAGRAM_ACCOUNT_ID` | Variables, in `wrangler.jsonc` | Not secret. |
| `ALERT_FROM`, `ALERT_REPLY_TO` | Variables, in `wrangler.jsonc` | The alert's sender (send only, no mailbox or routing rule needed) and where a reply goes (webmaster@, which must keep forwarding somewhere). |
| `SHARE_EMAIL` | Variable, in `wrangler.jsonc` | `"true"`: after each post reaches Facebook, email `ALERT_TO` a link to it, so it can be shared into the members' Facebook group by hand (Meta's API can't post to groups). Set to `"false"` to stop these emails; failure alerts are unaffected. |
| `SOCIAL_STATE` | KV namespace | The record of what has been posted. Created by Wrangler on the first deploy. |
| `ALERT_EMAIL` | Send email binding | Sends through Email Routing. |

The code refuses to run if the token or IDs are missing: it throws, so the run
shows as an error in the dashboard instead of looking like a quiet week.

## Setting it up

Same shape as `workers/diary-rebuild/` (read its README's "Four things that look
like it worked" first; every one applies here too).

1. **Create the Worker from the repository**: Workers & Pages → Create
   application → Import a repository → `ChardRoadRunners/crr-website`.
2. **Build settings** (Settings → Build):

   | Setting | Value |
   | :------ | :---- |
   | Project name | `social-poster` (must match `name` in `wrangler.jsonc`) |
   | Root directory | `workers/social-poster` |
   | Build command | *empty* |
   | Deploy command | `npx wrangler deploy` |
   | Branch control | `main` |

   The first deploy creates the KV namespace for `SOCIAL_STATE` on its own
   (Wrangler does this when `wrangler.jsonc` gives a binding with no id). If the
   build log says it could not, create one under Storage & Databases → KV named
   `social-poster-state`, and add its id to the binding in `wrangler.jsonc`.
3. **Secrets** (Settings → Variables and Secrets → Add, type **Secret**):
   `META_PAGE_TOKEN` and `ALERT_TO`. Deleting and recreating the Worker loses
   them.
4. **Check Meta can fetch the photos.** Meta downloads every photo from the
   website. If Cloudflare's bot protection challenges Meta's fetchers, posts fail
   with an error about the image URL. Facebook's crawlers are on Cloudflare's
   verified-bot list, so the default settings let them through; if that ever
   changes, the fix is a Cloudflare security setting, not code.

It starts in **dry run**. At each posting time its Logs tab shows "DRY RUN: would
post …" with the Instagram caption in full, or "Nothing waiting to post."

## Going live

In this order, on the same day:

1. Kate turns **off** Instagram's own "share to Facebook" on the club account,
   or every post appears on the Page twice.
2. Set `"DRY_RUN": "false"` in `wrangler.jsonc`, in its own commit, and merge.
   The push redeploys the Worker.
3. Watch the next posting time in the Logs tab: "Posted …" with both ids.

**To pause posting**, set `DRY_RUN` back to `"true"` and merge. To stop one post,
untick its box before its slot.

## Renewing the Page token

The token belongs to a real person's Facebook login (Facebook allows nothing
else) and lasts until that person loses admin of the Page, changes their
Facebook password, or removes the "CRR Social Poster" app. Then every post fails
and the alert email says the login has stopped working. To renew it, a Page admin
who is also an admin of the Meta app:

1. In the [Graph API Explorer](https://developers.facebook.com/tools/explorer/),
   pick the **CRR Social Poster** app, get a User token with `pages_show_list`,
   `pages_read_engagement`, `pages_manage_posts`, `instagram_basic` and
   `instagram_content_publish`.
2. Swap it for a long-lived user token in the
   [Access Token Debugger](https://developers.facebook.com/tools/debug/accesstoken/)
   ("Extend Access Token" at the bottom). Skip this and the Page token you get
   next expires in an hour instead of never.
3. Back in the Explorer, with the long-lived token in the token box, run
   `GET 104663597548486?fields=name,access_token` (the Page's ID). The
   `access_token` in the answer is the Page token. (`GET me/accounts` can come
   back with just your own name and id, which is not it.)
4. **Check it in the Debugger before saving it.** It must say **Type: Page**,
   Page ID 104663597548486, and **Expires: Never**. A token that says Type: User
   is the wrong one, however long it lasts.
5. Paste it into the `META_PAGE_TOKEN` secret. Nothing else changes.

**What the wrong token looks like.** With a User token saved instead of the Page
token, Instagram still posts but Facebook fails with *"(#200) Unpublished posts
must be posted to a page as the page itself"*. That happened on the first live
run, 23 December 2026. An expired token fails both, with code 190, and the
alert email says the login has stopped working.

**Keep at least two real people as admins of both the Page and the Meta app**,
so the token can be renewed when somebody steps down.

The Meta app belongs to the club's business portfolio, so people are given it
there, not on the app's own Roles page (that refuses with "Unable to add a user
with a role on the app's owning business"): Meta Business Suite → Settings →
Accounts → Apps → CRR Social Poster → Assign people → full control. Matthew and
Kate both have it (22 December 2026).

## Limits

- **Ten photos per post**, hero first. Instagram takes up to 20, but a free
  Worker may make 50 outgoing requests per run and each photo costs two or three.
- Instagram allows 100 posts a day through the API. One a slot is two a day.
- Instagram captions: 2,200 characters, 30 hashtags, 20 @mentions.
- Meta retires Graph API versions after about two years and emails the app's
  admins first. The version is one line, `GRAPH`, at the top of `src/index.js`.

## Testing it without posting

`DRY_RUN` is the test: the Logs tab shows exactly what would go. To read the
queue itself, open `/social.json` on the website. To see what has been posted,
look at the `posted` key in the `SOCIAL_STATE` KV namespace in the dashboard.
Deleting an item from that record makes it eligible to post again, so don't,
unless that is what you want.
