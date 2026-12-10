# Launch checklist

Everything that has to happen before the site is announced, and the one thing
that has to happen on the day.

**Two dates, not one.**

- **November 2026 — committee review.** The site is live at its address and the
  committee are asked to read it. `PRE_LAUNCH` stays `true`: readable by anyone
  with the link, not findable by anyone without it. That is not a compromise,
  it is exactly what a review period wants.
- **December 2026 — public launch.** `PRE_LAUNCH` goes `false` and the site
  becomes findable.

Nothing here is broken. These are decisions and facts nobody has supplied yet,
left as gaps on purpose rather than filled with guesses.

---

## On the day — the switch

**Set `PRE_LAUNCH` to `false` in `src/consts.ts`, commit, push.**

**Done on 10 December 2026**, the day before the launch party. The checks below still apply after
the deploy: `robots.txt`, the homepage without `noindex`, and Search Console.

That one line is the difference between a site nobody can find and a site
people can. While it is `true`:

- every page carries `<meta name="robots" content="noindex, nofollow">`
- `/robots.txt` says `Disallow: /` — nothing at all is to be crawled
- the build prints a yellow reminder saying so

With it `false`, `/robots.txt` goes back to allowing everything except the CMS
screen and starts advertising the sitemap. **Check `chardroadrunners.com/robots.txt`
after the deploy** — if it still says `Disallow: /`, the change did not deploy,
and the site will never appear in a search for the club with nothing looking
broken.

Then check the page as well as the file: fetch the live homepage and confirm
`noindex` is **absent** from it. The tag and `robots.txt` come from the same
flag, but they are two different things a crawler reads, and a cached page can
still carry the tag after the file has changed.

There is no separate `public/robots.txt` to edit. It is generated from that
flag, deliberately, so there is only one thing to remember.

This is not security. Anyone with the address can read every page today, and
this repository is public. It only stops the site being found by accident.

### Old links live on other people's websites

**This is the continuity job the redirects turned out not to cover**, and it
waits on the domain because nothing can point at an address that does not
resolve yet. The old site only ever lived at `chard-road-runners.webador.co.uk`,
so every link the club has ever been given out there points at a hostname
Cloudflare cannot touch — see `docs/old-site-urls.md`. Changing the links at
source is the only fix, and nobody will tell the club they are broken.

Once the domain resolves, work through:

- the club Facebook page — the About section, the pinned post, and any post
  that links the calendar, a race or the membership form
- the England Athletics club listing
- the Somerset Series, and runbritain
- race-entry listings for the Chard Flyer and Forde Abbey 10k, including
  Race Nation
- anywhere else the club turns up in a search for it

Who can edit each of these is worth establishing *before* the day — it is on
the **Before the day** list for that reason.

**And the new domain starts from zero.** There is no inherited search standing,
because there is no old path on this domain for a 301 to carry it over. Being
findable depends on the sitemap and on real links from the places above, not on
a redirect. So once `PRE_LAUNCH` is `false`, add the site to Google Search
Console and submit `https://chardroadrunners.com/sitemap-index.xml`. Skip it
and the first few weeks are quieter than they need to be, with nothing looking
broken.

### ~~And confirm ALLOWED_DOMAINS includes the live domain~~

**Done — read from the new Worker on 20 September 2026, and correct.** It was
checked once before, on 18 September, but that reading came off the old
`buddygoestravelling` authenticator and did not survive the account move:
environment variables do not follow a Worker across accounts on their own, so
the variable had to be set again rather than inherited. This reading came from
`crr-cms-auth.chardrunners.workers.dev`, which is the Worker sign-in actually
runs on, and `/admin` has since been tested end to end against it.

It is set to:

```
chardroadrunners.com, *.chardroadrunners.com, crr-website.chardrunners.workers.dev
```

The naked domain, its subdomains listed separately as they have to be, and the
`workers.dev` hostname kept on while that address is still in use. Note the
third is the *site's* hostname, not the authenticator's: what gets checked is
the domain serving `/admin`, not the address the CMS calls. It names the site's
Worker on the club's account, which is the right value — the easy mistake is to
"correct" it to the authenticator's own address, and it has been avoided here.

**It is not dashboard-only, as this entry used to say.** Sveltia inlines the
compiled patterns into every error response — the browser needs them to check
the origin of the `postMessage` it receives — so the list is public, and can be
read again in one command without opening Cloudflare:

```
curl -s 'https://crr-cms-auth.chardrunners.workers.dev/auth' \
  | grep -o 'trustedPatterns = .*;'
```

That is upstream behaviour rather than a leak: an allow-list of domains is not
a secret. But it is worth knowing it is readable by anyone.

Still worth knowing where this lives. `ALLOWED_DOMAINS` is on the
`crr-cms-auth` Worker, not this site's — the GitHub sign-in proxy the CMS
calls, named as `base_url` in `public/admin/config.yml`. The patterns are
exact, and a hostname matching none of the three is refused with "Your domain
is not allowed to use the authenticator". That fails quietly from the outside:
the website is completely fine, it is only the committee who cannot sign in to
edit it, which is the one group who will not be looking at it on launch day.

---

## November handover

Everything the website runs on moves from one person to the club: the club
Google account, the Cloudflare account that holds the domain and the Workers,
and the GitHub repository. Until then the maintainer holds all of it alone —
deliberately, not as an oversight. That is why the email test below waits on
this date, and why the club calendar turns out not to.

**It is one job, not four.** The CRR Gmail account is the root of all of it:
the CRR Cloudflare account is opened from that Gmail account, the domain
registration moves into that Cloudflare account, and the Workers follow it
there. So the Google account has to land first and everything else is
downstream of it.

In order, because each step needs the one before it:

1. **Name the responsible people.** Who owns `welfare@`, `membership@`,
   `hello@` and the two race addresses, who holds the club Google account
   afterwards, and who holds the CRR Cloudflare account. Names still to be
   supplied — nothing below can start without them.
2. **Hand over the club Google account.** Transfer it to the people named
   above, so it belongs to the club as an organisation rather than to whoever
   set it up.
3. **Set up the forwarders.** One per published address, pointing at the
   people named in step 1. Then test them end to end, as **Before the day**
   requires — that test is the proof this section actually happened.
4. **Open the CRR Cloudflare account from the CRR Gmail account**, then move
   the domain registration and the Workers into it. See what this breaks,
   below — it is more than it looks. **The Workers have moved**, and the old
   ones are deleted. The domain is deliberately last: it waits on the
   committee's green light rather than on anybody's time.
5. **Move the GitHub repository** to the club's own GitHub account, and
   reconnect Workers Builds to it so that a push still deploys. **Done** — it
   is `ChardRoadRunners/crr-website`, and both Workers Builds are connected and
   checked: the site's because a push to `main` reached the live site, and
   `diary-rebuild`'s because the code deployed on it is this repository's and
   not the placeholder. Its first scheduled run is the one proof still
   outstanding.

### What the Cloudflare move breaks

Worth reading, because it is not obvious — and the Workers part of it has now
happened, so this is a record of what it took rather than a warning about what
is coming. **The `workers.dev` subdomain belongs to the account, not to the
Worker.** Both Workers moved into the club's Cloudflare account, so every
`*.buddygoestravelling.workers.dev` address became
`*.chardrunners.workers.dev`.

Three things named the old address and break if they are not moved with it.
All three are done, and `/admin` has been tested end to end against the result:

- `public/admin/config.yml` — `base_url`, the address the CMS calls. It reads
  `https://crr-cms-auth.chardrunners.workers.dev`.
- the GitHub OAuth App's **Authorization callback URL**, set on GitHub rather
  than in this repository. The App is owned by the ChardRoadRunners
  organisation and its callback is
  `https://crr-cms-auth.chardrunners.workers.dev/callback`.
- `ALLOWED_DOMAINS` on `crr-cms-auth`, which had to be set again rather than
  inherited. Confirmed on the new Worker — see the entry above.

`workers/cms-auth/README.md` records these too.

Note that README says the callback URL "does not change when the site's domain
changes". That is true and stays true — but an account move is not a domain
change, and it did change then.

Get any one of these wrong and the website is completely fine while the
committee cannot sign in to edit it. Which is why the end-to-end `/admin` test
is what proves this section happened, and the site loading is not.

#### ~~The old Workers are both still live~~

**Done — both deleted 20 September 2026**, and both addresses now return
Cloudflare's error code 1042 rather than a copy of anything. Kept here rather
than removed, because the reason they mattered is worth a future reader's
attention.

They were `crr-cms-auth.buddygoestravelling.workers.dev`, the superseded
authenticator, and `crr-website.buddygoestravelling.workers.dev`, a second copy
of the website. The second was the interesting one: it had stopped building
from this repository, and was still serving homepage wording that commit
`8bc1086` had already changed — frozen rather than divergent-and-live. It
carried `noindex` like everything else while `PRE_LAUNCH` was `true`, and CMS
sign-in from it already failed because its hostname was no longer in
`ALLOWED_DOMAINS`. Both correct behaviour, and neither a reason to leave it up.

The risk was the one `workers/cms-auth/README.md` describes for the duplicate
repository, in a different place: not that a frozen copy does harm by itself,
but that somebody finds it in a year and takes it for the live site. An account
move leaves these behind by default — the old account keeps everything until
somebody deletes it — so finishing a move means looking for what stayed
behind, not just checking that the new thing works.

#### ~~The domain is held back on purpose~~

**Done — the domain was attached on 1 December 2026**, once the committee had
given the green light. Until then it was deliberately unpointed, because
attaching it publishes the domain in public certificate transparency logs and
starts the clock on being findable. `PRE_LAUNCH` still controls the second of
those until 11 December. See `docs/domain.md` for how it is wired.

#### The preview-URL gap can now be decided

Branch deployments get a `workers.dev` hostname that `ALLOWED_DOMAINS` does not
match, so CMS sign-in fails on a branch preview. It was deferred because the
subdomain was about to change, and that reason has now expired — it has settled
as `chardrunners.workers.dev`. The objection to widening the allow-list has
weakened rather than vanished: `*.chardrunners.workers.dev` now covers only the
club's own Workers instead of a personal account's, which is a smaller blast
radius but not none. That is a decision rather than a typing job, so it is
still recorded here rather than done.

### What the GitHub move breaks

Less than the Cloudflare move, but it is not nothing, and it is a different
list — so do not assume the two are covered by the same pass.

**`public/admin/config.yml` names the repository**, in `backend.repo`. That is
the line the CMS uses to decide where to commit a race report. GitHub does
redirect a transferred repository, so this may appear to keep working for a
while, which is precisely what makes it worth changing on purpose rather than
leaning on: the redirect is somebody else's convenience feature, not a promise
to the club.

Two Workers Builds are connected to this repository, not one:
`crr-website` and `diary-rebuild`, the latter with its **Root directory** set
to `workers/diary-rebuild`. Reconnect both. The one that is easy to forget is
`diary-rebuild`, and it is also the one nobody would notice for weeks — it
only runs at 04:00, so a broken connection shows up as the race diary quietly
ceasing to roll forward.

**Both were reconnected on 20 September 2026**, and `diary-rebuild` did not come
good first time. It passed through several states on the way, and not one of
them reported an error: connecting a repository does not trigger a build; a new
Worker sits on Cloudflare's "Hello World" placeholder until one runs;
`wrangler versions upload` deploys code without applying cron triggers; and a
blank root directory would have deployed the site's own configuration over the
live site. All four are written up in `workers/diary-rebuild/README.md` under
**Four things that look like it worked**. Worth reading before reconnecting
anything, rather than after.

Also worth knowing, though neither lives in this repository:

- **The Claude GitHub App** is installed per account, so it needs installing on
  the organisation before it can open pull requests against the moved repo.
- **The GitHub OAuth App** behind CMS sign-in is unaffected by the *repository*
  move — it is bound to its callback URL, not to a repository. It has moved
  anyway, and separately: it is now owned by the **ChardRoadRunners**
  organisation, so it belongs to the club rather than to an individual. But
  whoever signs in to `/admin` still needs write access at the new location.

`workers/cms-auth/README.md` refers to `crr-cms-auth`. That is a **different**
repository: a superseded duplicate of `workers/cms-auth/` in this one, with no
Workers Build of its own, which is what makes it safe to retire. It moves to
the organisation alongside this repository and is then **archived**, so there
is only one copy and nobody later mistakes the read-only leftover for the live
source.

---

## Before the day

### Must be done, or the site is wrong

- ~~**Check the championship sheet publishes Standings and nothing else.**~~
  **Done — checked 30 October 2026 and it is set to Standings only.** Both
  results feeds are switched on: the championship Standings tab and, since
  28 Oct 2026, the handicap Results tab. When the handicap was published we
  found that the Publish to web dialog has a second setting, **Published
  content & settings**, and that it decides what is public, not the first
  dropdown. Both sheets are now confirmed narrow — the handicap's to Results
  only, the championship's to Standings only — so the raw form responses are
  not reachable by editing a published link.

  Kept rather than deleted, because it is the check to repeat and not a job
  that is finished for good. The setting lives in Google's dialog rather than
  in this repository, so nothing here can hold it in place or notice it
  changing — and the site reads Standings and looks perfectly normal whichever
  way it is set, which is what makes it invisible. Whether republishing or
  adding a tab can reset it has not been tested. Worth re-checking after any
  change to either sheet, and at the November handover: File > Share > Publish
  to web, in each sheet. See `docs/results.md`.

- ~~**DNS and the custom domain in Cloudflare.**~~ **Done, 1 December 2026.**
  `chardroadrunners.com` is a Custom Domain on the `crr-website` Worker, and
  `www` redirects to it. The old `workers.dev` address still works and is
  turned off after launch — see `docs/domain.md`, which also covers taking it
  out of `ALLOWED_DOMAINS` afterwards.
- **Photo uploads from a phone: proved to work, two failures unexplained.**
  On 11 October 2026 three reports went up from a phone, each with its photo
  committed alongside it. They work from a computer too, proved 26 September.

  Still open: Kate's two failures from mobile Chrome, a week apart, each
  leaving the frontmatter pointing at a file that was never committed. That
  fails the build and stops the site updating until somebody removes the
  reference by hand. Since phones in general are now ruled out, the cause was
  something about that phone, browser, account or photo. The test is Kate
  trying again from her own phone, worth doing before launch.

  **Kate tried again on 9 December 2026 and it worked**: the Full MontyCute
  report went up with both photos committed. One clue from that post: a
  `.jfif` photo (the extension Windows sometimes gives a JPEG) was saved as
  `full-monty-group.jfifwebp`, and she re-uploaded it to get a working file.
  Worth checking a `.jfif` upload if a photo goes missing again.

  See **Photo uploads from a phone** in `docs/handover.md`.

  **A third failure on 4 November 2026, from a PC:** three new photos in one
  save, none committed. The obvious suspect, several photos at once, was
  tested the same evening and ruled out: two photos in one save worked
  (`6d645a1`, `+2`). Cause still open; see **Photo uploads: three failures**
  in `docs/handover.md`.
- ~~**Redirects from the old Webador URLs.**~~ **Done, 30 October 2026 —
  `public/_redirects`, tested locally.** All eleven old addresses go somewhere;
  the five that needed a choice were decided by Matthew. Still to do on launch
  day: try a few old addresses on the real domain once it has switched.

  **They will almost certainly never fire, and that was understood too late to
  change the work.** The old site's only address was
  `chard-road-runners.webador.co.uk` — it never answered on
  `chardroadrunners.com`. A `_redirects` rule matches paths on the hostname
  serving this Worker, so these rules answer new-domain addresses that have
  never existed. Every link anybody shared points at Webador's subdomain, and
  that site was cancelled on 30 September 2026. Keep the rules: they cost
  nothing and `docs/old-site-urls.md` is the record of where each old page
  went. Do not read a passing test as old links being safe.

- **Find out where the club is listed, and who can change each entry.** The
  changing itself happens after the domain resolves — see **Old links live on
  other people's websites** under the switch — but the finding out does not,
  and it is the slow half. Who administers the Facebook page. Who holds the
  England Athletics login. Whether a listings site changes a URL on request or
  needs an account nobody has used in three years. Done beforehand, launch day
  is pasting a new address; left until then, it is a fortnight of chasing
  people while the old links are already dead.
- ~~**Capture every old Webador URL by 30 September 2026**, before the old site
  is cancelled.~~ **Done — captured 19 September 2026 from the old site's own
  sitemap, while it was still up. All eleven are in `docs/old-site-urls.md`,
  with the old pub runs wording alongside them.** The redirects are written
  too — see above.
- **Test every published email address end to end.** Not "the address is
  spelled right" — send a real message to each and have the recipient confirm
  it arrived. Covers `welfare@`, `membership@`, `hello@` and the two race
  addresses. A safeguarding address that looks official and quietly routes
  nowhere is the worst failure this site could have, and it is invisible from
  the outside.
  **None of them forward anywhere yet, and that is deliberate.** A forwarder
  needs somebody to forward to, and who owns each address is settled at the
  November handover below. So this test cannot be run until the forwarders
  exist — and running it is how you prove they do.
- ~~**Verify CMS sign-in on the final domain, after the switch, in a fresh
  browser, by somebody who is not the maintainer.**~~ **Done, 9 December
  2026** — several committee members signed in to `/admin` on
  `chardroadrunners.com`. A maintainer with a live session cannot detect this
  class of failure, and `ALLOWED_DOMAINS` above is the thing most likely to
  cause it, so repeat the test after any change to that list.
- **Domain: transfer unlock on 20 September 2026.**
- **Domain: confirm auto-renew is on and the card on file will not expire.**
  Losing the domain takes the website and every published email address with
  it, including the safeguarding one.
- ~~**Confirm Lizzie Cox is happy to be named as welfare officer.**~~
  **Done — consent given verbally on 12 September 2026.** Left here rather than
  deleted so a future reader can see it was asked as well as answered. The
  published contact is the forwarder, not a personal address; the detail is in
  `docs/handover.md` under Content notes.

### Words nobody has written yet

- ~~**The privacy page** — two sections still empty.~~ **Written**: every
  section is filled, completed 26 November 2026 from England Athletics'
  template. Two things still open, listed at the top of
  `src/content/legal/privacy.md`: the health information sentence waits on the
  new membership form, and so does the photo opt-out the Photographs section
  depends on.
- **The committee list** (`src/content/pages/contact.md`) is complete: every
  committee member agreed to be listed on 29 October 2026. Roles are from the
  "CRR Roles, Contacts and Email Forwarders" sheet. When a role changes hands,
  the new holder's name goes in only once they have said yes.
- **Forwarders for the committee addresses.** chair@, secretary@, captain@,
  championship@, handicap@, social@, couchto5k@ and media@ are
  published on the contact page and must each have a Cloudflare Email Routing
  rule before launch — tracked on the sheet's Email forwarders tab. A routing
  rule sends to one inbox only, so social@ (two social secretaries) needs one
  of them to own it, a shared inbox, or a small Email Worker.
- **Both race pages** (`src/content/races/`) — parking, registration times,
  facilities, baggage, prizes, the course description, and who marshals contact.
  Chard Flyer also has no race director named and no alt text on its hero image.

  **Parking is answered for club nights, and not for race day** (noted 30
  October 2026). Join Us now carries the club-night answer in full: the Cricket
  Club gate, the gravel car park opposite the school and Essex Close, each with
  a what3words address, the Thursday meet point out of season, and "please do
  not park at the football club". Both race files still read
  `- **Parking:** TODO` — `src/content/races/chard-flyer.md:32` and
  `src/content/races/forde-abbey-10k.md:48`.

  **Don't copy the Join Us wording across.** A dozen cars on a Tuesday and a
  New Year's Day field arriving inside the same half hour are different
  problems: the Flyer's answer has to say where several hundred people put a
  car and who is directing them, and Forde Abbey's is an evening race at
  somebody else's venue. The football club line is the one part likely to
  carry over word for word, and even that wants confirming rather than
  assuming.
- ~~**Join Us** — when membership renews.~~ **Done — renewals are due by the end
  of April** (confirmed 30 October 2026). The page had said 18th May, which was
  stale carry-over from the old site and contradicted
  `src/content/legal/rules-and-constitution.md`, where clause wording puts
  annual subscriptions at 30th April. The two agree now. Still undecided, and
  deliberately not written: whether Join Us should also say that anyone more
  than 60 days late is deemed to have left the club and rejoins as a new member
  without new-member benefits. The constitution says so; Join Us is where
  somebody would look for it.

### Decisions

- ~~**Whether the build should depend on Google Calendar at all.**~~ **Decided
  13 October 2026: it does not.** Every build used to fetch five calendars from
  Google, and Cloudflare's builders share a pool of addresses, so Google's rate
  limit could be spent by traffic that had nothing to do with this club. That
  stopped the site deploying three times in a week in September, and three
  more times in two days in October — a race report, the 04:00 nightly
  rebuild and an unrelated docs commit — each with nothing wrong in it.

  Now a nightly GitHub workflow, `.github/workflows/fetch-calendars.yml`,
  downloads the feeds patiently at 02:17 UTC and commits them to
  `src/data/calendars/` when they change, and the build reads those copies. It
  is a GitHub workflow rather than part of the `diary-rebuild` Worker because
  a Worker would need a GitHub token stored in Cloudflare to commit, and the
  workflow already has that permission.

  What it costs, accepted at the time: one more moving part to hand over, and
  a calendar change reaches the site overnight rather than on the next build
  — or sooner if somebody runs Fetch calendars by hand from the Actions tab. A
  failed download opens a "Calendar fetch failing" issue and leaves the last
  good copy showing.

- **Whether the build should depend on the championship Google Sheet.** The
  same problem in a smaller form: every build still fetches the published
  Standings tab from Google (`CHAMPIONSHIP_CSV_URL`), with retries, and a
  refusal fails the deploy. It has not failed a build yet that anyone has
  traced, and one request is far less exposed than five were. The calendar fix
  is the pattern if it ever does. Left as it is on purpose, not overlooked.

- **Whether the CMS should keep committing straight to `main`.**
  `public/admin/config.yml` turns editorial workflow off on purpose, on the
  grounds that routing every post through a pull request is "friction nobody
  needs yet". That was written before committee members were posting.

  What it costs became clear on 22 September: a race report whose photo never
  uploaded took the build red, and two unrelated Join Us edits stayed
  unpublished behind it for most of a day. The site was fine throughout — it
  simply stopped updating, and the person who wrote the posts was told nothing.

  Three ways to close it, and they are not exclusive:
  1. **Turn editorial workflow on.** A bad post becomes a pull request that
     fails rather than a `main` that fails. The cost is that every post then
     needs approving, and there may not be anybody reliably around to approve.
  2. ~~**Get a failure in front of somebody.**~~ **Done** — a GitHub Actions
     workflow now runs the build on every push to `main` and, when it fails,
     opens one issue assigned to the web admin, which emails them. It closes
     itself when a later build passes. See **Build failure alerts** in
     `docs/handover.md`. Two things still to do by hand: set the
     `BUILD_ALERT_ASSIGNEE` repository variable, and confirm Actions is
     allowed to open issues.
  3. **Leave it, and rely on the runbook** in `docs/handover.md` under "When a
     post does not appear".

  With 2 done, the remaining question is narrower: whether a post that breaks
  the build should be prevented from reaching `main` at all, or whether being
  told promptly is enough. Being told is enough while somebody reads the
  email. That is a person, not a setting, which is what makes it a handover
  question rather than a technical one.

  **Two notification routes deliberately not taken**, recorded because both
  look like the obvious answer:

  - **Cloudflare's own build notifications.** An earlier version of this entry
    called them a cheap dashboard setting. They are not. They go through
    Queues Event Subscriptions: Workers Builds publishes to a Queue, and a
    Worker you write reads it and forwards to Slack, email or a webhook.
    There is an official template, but it still means a Queue and **a third
    Worker** to hand over — the most expensive option, not the cheapest.
  - **The Cloudflare bot's pull request comment.** It arrives by email and
    looks like coverage. It is not: it only appears on pull requests, so a CMS
    post to `main` produces none, and the bot edits one comment in place as
    the status changes rather than posting again. GitHub does not email on an
    edit, so the message that arrives says the build *started*. A notification
    that fires on starting and stays silent on failing is worse than none,
    because it feels like cover.

- **Which races count for the championship.** The 2026 list has been received,
  but it is the wrong year for this. The diary runs twelve months ahead, so a
  December 2026 launch shows December 2026 to December 2027, and almost
  everything in it is a 2027 running. **The 2027 list is the one that settles
  the diary.** All 29 entries carry `championship: false` with a `TODO` until
  it arrives.

  **Flagging, not fixing — the field may be the wrong shape.** `championship`
  is a boolean on the recurring race, so setting it true says "this race
  counts", permanently, not "this race counts in 2027". If the list changes
  from season to season the field cannot say so, and each new list means
  editing every entry again. That is a decision about how the diary should
  work, not a typing job, so no diary entries have been changed.
- **Forde Abbey's slot** — fourth Wednesday in June, or last? 2026 was both, so
  the diary is guessing. It is the club's own race; somebody knows.

### Loose ends worth closing

- **`npm run check:diary`** lists diary entries running on evidence over three
  years old — 11 today. Each needs confirming with the organiser or retiring.
- **The Full MontyCute entry link** is commented out in its diary entry;
  entries are open and the real Race Nation URL needs pasting in.
- **The club Google Calendar** on `/calendar` — **not blocked on access.** The
  maintainer holds the club Google account alone, by design, until the November
  handover, so there is nothing to wait for and no one to chase: this is time,
  not permission. The agreed version reads the calendar's `.ics` feed at build
  time rather than embedding an iframe. See `backlog.md`.
- **The 2017 Dark Valley race report** is still `draft: true` and is the only
  history that entry has.
- **The nightly rebuild** (`workers/diary-rebuild/`) — confirm a scheduled run
  actually fired, in the Worker's Logs tab: "Rebuild requested" with a
  timestamp, and a build appearing on `crr-website` a moment after. It runs at
  04:00 UTC, which is 05:00 British Summer Time until the clocks change. Set up
  on the club's Cloudflare account 20 September 2026, so the first run is the
  night after. This entry asked for a *Monday* build until now, left over from
  when the schedule was weekly.
