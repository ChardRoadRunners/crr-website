# Handover notes

Decisions that look like oversights unless you know why. Anything here is
deliberate — check with the note before "fixing" it.

---

## Deleting is switched off in the CMS

`public/admin/config.yml` sets `delete: false` on the `race-reports` and
`races` collections. This is deliberate. Do not set it back to `true` without
doing the work in the next section first.

**What happened.** On 4 September 2026, deleting a single test race report
through the CMS deleted every photo in `src/content/race-reports/images/` —
23 files belonging to twenty other posts. Commit `13784bc`, restored in
`7fb8f5b`. The post that triggered it referenced exactly one image, and that
image belonged to a different post, so this was not about which photos the
entry used.

**Why.** Both collections set an entry-relative media folder:

```yaml
folder: src/content/race-reports
media_folder: images      # no leading slash → relative to the entry
public_folder: ./images
```

Sveltia's rule, from its documentation:

> Assets stored in entry-relative folders are only accessible by the associated
> entry and not available for other entries. Therefore, Sveltia CMS
> automatically deletes these assets when the associated entry is deleted.

A path without a leading slash is resolved relative to the entry, so Sveltia
treats `src/content/race-reports/images/` as private to whichever post is being
deleted. Every post shares that one directory, so deleting any post takes all
of them.

There is no separate setting for this. The Sveltia config schema has no option
governing asset deletion — `delete` on the collection is the only lever, which
is why deletion is off entirely rather than made safer.

Until this is reworked, **removing a post or a race is a Git job.**

## The fix, still to be decided

Two viable options. **Option A is the intended direction**, deferred rather
than rejected — with `delete: false` live the cascade cannot fire, so there is
no urgency and it should not be rushed.

**Option A — make the media folder absolute.** Point `media_folder` at
`/src/content/race-reports/images` (leading slash). That is a project-root
path, not an entry-relative one, so the auto-delete rule stops applying. No
files move, no frontmatter paths change, and Astro's image optimisation is
untouched. Deleting a post would then leave its photos behind as orphans,
which is the safe direction to fail in.

*Needs testing on a branch before `delete` goes back on:* it pairs an absolute
`media_folder` with a relative `public_folder: ./images`, and that combination
needs checking — that Sveltia still writes `./images/…` into frontmatter, and
that the media picker still browses the folder.

**Option B — per-post page bundles.** `path: "{{slug}}/index"` with
`media_folder: ""`, giving every post its own folder with its photos beside it.
This is Sveltia's intended model and the only option where deletion becomes
genuinely correct and self-cleaning. Rejected for now because the migration
moves 21 posts, reassigns 25 images by hand, and **changes every race report's
URL** — Astro derives the route from the entry id, which gains `/index`.
Too costly this close to launch.

A third option, moving everything to `public/uploads`, was ruled out: it still
rewrites every path *and* loses Astro's image optimisation, because assets in
`public/` are not processed and `image()` in `src/content.config.ts` would have
to become `z.string()`.

## Related guards

`scripts/check-cms-schema.mjs` resolves every image path in every content file
against the filesystem, and fails the build if one is missing. That is the
general guard against this class of problem: had it existed, the deletion above
would have been a local error before the push rather than a red deploy.

`media_libraries.default.config.slugify_filename: true` normalises uploaded
filenames. Sveltia keeps the original name by default, which is how
`Baltonsborough 5Mile.jpg` — spaces and capitals — reached the repository. The
setting applies to new uploads only; the one file that predates it has since
been renamed by hand.

The top-level `slug` block does the same job for the **entry's own filename**,
which is a different thing. Sveltia's default encoding keeps whatever the title
contains, which is how `2026-09-09-last-of-the-summer...-5k-series.md` got its
dots. `encoding: ascii` restricts filenames to letters, digits, hyphen,
underscore and tilde. Astro already strips such characters when it builds the
URL, so this is about what the repository holds rather than what a visitor
sees — but a filename nobody can type is a filename nobody can fix. New entries
only; existing names are left alone, because renaming one breaks every link to
it.

## When a post does not appear

On 22 September a race report was saved with a photo that never uploaded. The
frontmatter pointed at `./images/20136.webp`; the commit contained only the
`.md`, and that file has never existed in this repository. The guard above
caught it and the build went red.

**A red build does not take the site down. It stops the site updating.** The
last good build carries on being served, which is why nothing looks wrong. What
actually happened is that two unrelated Join Us edits, saved the same evening by
the same person, sat unpublished behind a broken image in a different post for
the best part of a day. The live page still showed the old wording, and nobody
was told.

That is the failure to recognise: not a broken site, a frozen one.

### What to do

1. **Look at the build.** Usually you will have been told already — see
   **Build failure alerts** below — and the emailed issue links straight to the
   log. Otherwise: Cloudflare dashboard → `crr-website` → Builds. A failed one
   names the file and the field; `check-cms-schema.mjs` says which photo in
   which post.
2. **Try the CMS first.** Re-upload the photo on the post that failed and save
   again. That fixes it without anyone touching Git.
3. **If it still fails, take the photo off the post and save.** The report
   publishes without it, everything queued behind it publishes too, and the
   photo can go back later. An unpublished post helps nobody.

### Photo uploads: three failures, and the one pattern so far

**Third failure, 4 November 2026, from a PC.** Shelley saved a new race report
(`3928465`) with three new photos — a main photo and two in the gallery — and
the commit carried none of them: one file, no `+1`. A second save (`a2bddad`,
`+1`) brought the main photo; the two gallery photos never arrived, and two
later saves changed nothing. The build stayed red behind it for four hours
until the two were taken off the post (`d8b16a1`). Their names,
`whatsapp-image-2026-11-03-at-21-57-03.webp` with `-1` and `-2`, say all three
started with the same filename, as WhatsApp gives photos sent in the same
minute.

**What the history shows.** Every save made through the editor since
September is listed in Git. Each successful one added exactly one new photo
(`+1`). No editor save has ever committed two or more photos at once; the
multi-photo posts from August were committed from a terminal. The only editor
save that tried three lost all three.

The first working theory was **several new photos in one save**. "It's
phones" was already ruled out twice over: phone saves have worked, and this
failure was on a PC.

**Tested and ruled out, 4 November 2026.** Steve saved a draft with two new
photos in one go, from a PC, and both arrived: `6d645a1`, `+2`. So the number
of photos is not the cause.

**What still sets Shelley's save apart:** her three photos were WhatsApp
downloads that all began with the same name, `WhatsApp Image 2026-11-03 at
21.57.03`, with dots in the time. Steve's two had different names. It is a
lead, not a finding, and it would not explain Kate's failures either.

**The same files, one per save, worked, 5 November 2026.** Shelley put her
two gallery photos back one save at a time, `6c42b9a` and `93360fe`, each
`+1`. So it is not the photos themselves, nor their names on their own, nor
the number in one save. What is left is the combination (several photos with
the same name in one save) or a one-off glitch on the night. Nobody has tried
to reproduce the combination. The webmasters' guide asks for one new photo
per save, which avoids it either way.

The editor is pinned to 0.205.1 and the current release is 0.252.0. One later
release note concerns saving "an entry with many new files". Upgrading is a
candidate fix, but test it first.

### Photo uploads from a phone: failed twice, then worked three times

**They do work from a phone.** On 11 October 2026 Matthew posted three race
reports from his phone in quick succession, each with a photo saved from the
club WhatsApp group, and all three photos committed with their entries:
`90684d7`, `a4cfce2` and `05d7d74`, each with a `+1` and a WebP. One main photo
then failed to show, but that was a different fault, a path written without
its `./` — see **Choosing a photo already in the media library** below — not
an upload that went missing.

**They also work from a computer.** On 26 September 2026 a photo went up
through `/admin` on a desktop browser and committed correctly: the entry and a
205 KB WebP together in commit `605950b`.

What is still unexplained is the two failures below. "Phones cannot upload" is
now ruled out, so whatever went wrong was particular to that phone, browser,
account or photo. The test that would settle it is Kate trying again from her
own phone.

The account of the failures, as first written:

**Both failures were from a phone.** Kate tried twice, a week apart, on mobile
Chrome. Each time the path was written into the frontmatter and the file was
not committed, which fails the build and stops the site updating until someone
removes the reference by hand.

So the working theory is the device, and it is only a theory. The failures and
the success differ in more than that: different GitHub accounts, different
photos, different filenames. Two failures on a phone and one success on a
computer is suggestive, not proof.

**The test that would settle it:** whoever succeeded on a computer tries again
from their own phone, same account. Fails, and it is the device. Works, and
look at the account or the photo instead.

It matters because a running club's photos arrive on phones. "Upload from a
computer" is a workable instruction for one webmaster and a poor one for a
committee.

### `.jfif` photos: one cause found, 9 December 2026

Kate's retry on 9 December worked, and she found what had gone wrong
before. Saving a photo from WhatsApp on a computer with right-click and
**Save image** stored it as a `.jfif` file, the extension Windows sometimes
gives a JPEG. The CMS converted it under the name
`full-monty-group.jfifwebp`, and she had to upload it again. Saving the same
photo with WhatsApp's **Download** gives a normal `.jpg`, which uploads
cleanly.

This explains the `.jfif` upload. It does not prove it explains the earlier
failures, which nobody checked the file type for. The editors' guide, "CRR
Website: How to post and edit" in the website's Drive folder, now tells
editors to use Download, and to download again any photo that ends in
`.jfif`. Checking the file type is the first question to ask if a photo goes
missing again.

### How to tell whether an upload worked

Look at the commit, not the editor. A save that carried a photo shows **two**
files and a title ending `+1`:

    Update Race report “…” +1
      …/2026-09-09-….md
      …/images/0c889ae8-….webp

A save that lost the photo shows one file and no `+1`, with the `heroImage`
line added to the frontmatter regardless. From inside the CMS the two look
identical.

**Do not search the history for `Add photo …`.** That is the message
`config.yml` gives `backend.commit_messages.uploadMedia`, and a photo attached
to an entry never uses it — it rides along in the entry's own commit with the
`+1` suffix instead. An earlier version of this section leaned on that absence
to conclude uploads had never worked. The conclusion happened to be right at
the time, for a different reason: no commit had ever added a file under
`src/content/race-reports/images/` except `776b4cd`, which was made from a
terminal. That is the check worth repeating; the commit message is not.

### Choosing a photo already in the media library

Uploading a new photo writes its path as `./images/name.webp`. Choosing one
that is already in the media library writes `images/name.webp`, without the
`./`. Astro only looks next to the post for a path that starts with `./`, so the
photo silently does not appear. The build stays green, which is why nobody is
told.

Found 11 October 2026 on the RED Running Devon report. A photo was in the
gallery, uploaded fresh, and showed at the bottom of the post. The same file
picked from the library as the main photo did not show at the top. Fixed by
hand in that one file.

The preSave hook in `public/admin/index.html` now puts the `./` back on any
photo path that begins `images/`, for both the main photo and the gallery, in
race reports and races. Nothing else is touched. Tested against the hook code
with the same data structures the CMS passes it; not yet tried against the
live editing screen, so the first library pick after this lands is worth
checking in the commit: the frontmatter should read `./images/…`.

### The editor looks wrong after an update

**Close the tab and open `/admin` again in a new one.** That fixes it.

The editor is one page that loads once and then runs in the browser, so a tab
left open — or one the phone restores from memory — keeps running the old copy
after the site is updated, while reading the new settings. The two disagree,
and it shows: on 17 October 2026, straight after the photo crop picker went
live, the Photo crop field said **"Unsupported field type: crop"**. The
settings asked for the new picker; the old page had never heard of it. A
fresh tab loaded the new page and the picker appeared.

Pulling down to refresh is not always enough on a phone. Closing the tab is.

If a fresh tab still shows the problem, it is real: open the browser console on
`/admin` and look for an error from the scripts in `public/admin/index.html`.

### A build that fails with nothing changed

On 22 September a merge to `main` failed to deploy. The identical tree had
built and deployed from a branch four hours earlier, `npm run build` was green
locally, and `wrangler deploy --dry-run` validated the config. Retrying the
build, unchanged, succeeded.

So: **a build that fails when nothing in the repository changed is worth one
retry before anybody starts debugging.** If it fails twice, it is real and the
log is worth reading properly.

The likely cause was the deploy step reaching the network. Wrangler used to be
downloaded fresh on every build — the log line reads `npm warn exec The
following package was not found and will be installed: wrangler@4.136.3` — so
one flaky fetch from npm could fail a deploy with nothing wrong in the code.
It is pinned in `package.json` now and installed by `npm ci` alongside
everything else, so the site's deploy no longer depends on npm being reachable
at that moment.

Note what this does *not* claim. The retry used the same Wrangler version as
the failure, so the version was not at fault and pinning would not have
prevented that particular build from failing. What it buys is a smaller
surface for this to happen again, and a repository that records which version
works.

**`workers/diary-rebuild/` is still exposed.** That folder has no
`package.json` on purpose, so its deploy step still downloads Wrangler every
time. Closing that means adding one and setting a build command in the
dashboard — a bigger change than it looks, and left as a decision rather than
made quietly.

### The check that is not there yet

The preSave hook in `public/admin/index.html` requires alt text whenever a photo
is set. It cannot tell whether the photo uploaded — it only sees that the path
field is not empty, and a path pointing at nothing looks exactly like a path
pointing at a photo. That is why the report above saved cleanly: alt text was
written, so the rule it enforces was satisfied.

Sveltia passes what is needed to close this. The handler receives
`entry.mediaFiles`, whose entries carry a `file` property that is "only set for
newly uploaded files that haven't been saved yet", so a hook could compare the
image path against that list and refuse the save.

It is not written yet, deliberately. Getting it wrong stops the committee
posting at all, which is worse than the gap it closes, and the two cases that
must not be blocked — editing an older post, and choosing a photo already in the
media library — need trying against the real CMS rather than reasoning about.
The build guard already stops a broken photo reaching the site. What is missing
is telling the author, not protecting the site.

## Build failure alerts

### What it does

Every time a change is saved to the website — from the CMS or in code — GitHub
runs a check to see whether the site still builds. If the build breaks, GitHub
opens an issue called **"Website build failing"**, assigns it to the web admin,
and emails them.

- **It also runs every morning, with nothing saved.** The nightly rebuild
  reads the results sheets afresh, so a correction typed into a sheet can
  break the build without anybody touching the website. Nothing is pushed
  when that happens, so until 15 November 2026 the check never ran and the
  email the sheets' instructions promise could not be sent. The morning run
  (04:45 UTC, often later) builds `main` against the sheets as they are and
  raises the same issue, worded to say that nobody's save caused it.
- **One email per problem, not one per save.** While that issue is open,
  further failures send nothing.
- **It clears itself.** When a later save builds successfully, the issue closes
  automatically and sends one "fixed" email.
- **A failed build does not take the site down.** Cloudflare keeps serving the
  last version that worked; the new change simply has not appeared. That is the
  failure described in **When a post does not appear** above, and the reason
  these alerts exist: the site going quiet is invisible, so something has to
  say so out loud.

### Where it lives

- The check: `.github/workflows/build-check.yml`
- Who gets the email: the repository variable `BUILD_ALERT_ASSIGNEE`, under
  GitHub → the repo → Settings → Secrets and variables → Actions → Variables
- Past alerts: the repository's Issues tab, searching for "Website build
  failing"

### Who gets it now

Matthew, as the current web admin — GitHub username `Smellyllama`, which is
what `BUILD_ALERT_ASSIGNEE` should read.

If the variable and this note ever disagree, **the variable is what decides who
gets emailed** and this note is the one that is wrong. Check the variable, not
the page.

**The variable must be a person's username, or the club account's — never the
organisation name** (`ChardRoadRunners`). Organisations cannot be assigned
issues, so nobody would be emailed. If it is ever blank the issue still opens,
and says in bold that nobody was told.

### The permission it needs

Opening an issue is a write, and a workflow only gets what the default workflow
permissions allow. Read-only is GitHub's default, and it caps what any workflow
can be granted however politely the file asks — so the `issues: write` in
`build-check.yml` is a request, not a guarantee.

**It is an organisation setting, not a repository one.** On the repository's own
page — Settings → Actions → General → Workflow permissions — the option appears
greyed out rather than missing, which reads like a bug and is not one: an
organisation default of read-only means no repository inside it may choose
otherwise. The place to change it is

    github.com/organizations/ChardRoadRunners/settings/actions

under Workflow permissions, set to **Read and write permissions**. Done there on
23 September 2026. GitHub's mobile site hides most of that page and the phone
app leaves it out altogether, so it is a desk job rather than a five-minute one.

**Leave "Allow GitHub Actions to create and approve pull requests" unticked.**
Nothing here uses it — this workflow touches issues and nothing else. It is the
sharper of the two settings, because approving pull requests is a way around
branch protection, and granting it for an alert that never opens one buys
nothing.

Worth checking first if alerts ever stop arriving, because the failure is quiet
in a particular way: the build still fails, the workflow still runs, and only
the step that opens the issue dies. From outside, a broken alarm and a silent
one look the same.

### Handing it over

The aim is for alerts to go to `webmaster@chardroadrunners.com`, a forwarding
address that passes mail to whoever is web admin at the time. Handing over then
means changing where that address forwards, rather than touching GitHub at all.

One-off setup, done once:

1. Make sure `webmaster@chardroadrunners.com` forwards to a real inbox. That
   forwarding is set in Cloudflare — Email → Email Routing — not in the
   website.
2. Create a GitHub account for the club, signed up with
   `webmaster@chardroadrunners.com`, and confirm the email GitHub sends.
3. Add that account to the ChardRoadRunners organisation with at least write
   access to `crr-website`.
4. Change `BUILD_ALERT_ASSIGNEE` to that account's username.
5. Test it, as below.

After that, each new web admin needs only the webmaster@ forwarder pointed at
their own inbox in Cloudflare.

### When an alert arrives

1. Open the issue and follow the **Build log** link.
2. Look for the step with a red cross, which holds the error message.
3. It is most often a CMS edit with a missing or wrongly formatted field — a
   date, a distance without a number, an image path that does not exist. The
   error usually names the file.
4. Fix it in the CMS or in code and save. The next successful build closes the
   issue.

Read **A build that fails with nothing changed** above before digging in. A
build that fails when nothing in the repository changed is worth one retry
first, and the alert closes itself when the retry passes.

### Testing it

**Tested 23 September 2026, and it worked both ways.** Run 3 of the Build check
workflow failed, the issue opened assigned to the web admin, and the email
arrived. Run 4 passed and closed the issue by itself. The Actions tab keeps
that history, so the evidence is still there to look at rather than take on
trust.

Worth having done, because until something actually failed, neither of the two
things that can silently stop the alert — `BUILD_ALERT_ASSIGNEE` and the
organisation permission above — had ever been exercised. A green build proves
nothing about an alarm.

**It cannot be tested from the CMS.** The obvious test, a race report whose
date is not a date, is impossible: the date field is a picker, so there is
nothing to mistype. The same goes for skipping a required field or entering a
bad option in a dropdown — the CMS refuses all of them. That is the CMS doing
its job, and it means a deliberate break has to come from Git.

What was used: a race report whose `heroImage` pointed at a file that does not
exist, merged and then deleted. The same failure that prompted all of this, so
the alarm was tested against the fire it was built for. `check-cms-schema.mjs`
catches it before Astro starts and the build exits 1, which is what the
workflow reads.

Repeating it, expect **two** red things rather than one: the Actions check and
the Cloudflare build are separate systems running the same build. The site
keeps serving the last good version throughout, which is the whole reason the
alert exists.

### Good to know

- Editors whose save breaks the build may also get GitHub's own failure email,
  depending on their notification settings. Harmless, and theirs to turn off.
- The morning run is a scheduled job, and GitHub switches scheduled jobs off
  in a public repository after 60 days with no commits. Any save counts. If
  it stops appearing in the Actions tab, re-enable it there. The same goes
  for the nightly calendar download.
- The check runs the same build Cloudflare runs, but it is not Cloudflare's
  build. A problem that only affects Cloudflare's deploy step will not trigger
  it. Those are rare, and show as a red cross against the commit in GitHub.
- The Node version in the workflow should match Cloudflare's build settings.

## Content notes

### The welfare officer is named with consent

`src/content/legal/welfare.md` names **Lizzie Cox** as welfare officer, and the
welfare page and the contact page both print that name. That is deliberate and
consented to: **consent was given verbally on 12 September 2026.**

It is recorded here rather than as a comment in the content file because the
CMS rebuilds each file from the fields it knows about, and erases comments on
save.

The published contact is the forwarder, **welfare@chardroadrunners.com**, not a
personal address. A safeguarding contact should outlive the person holding the
role, and no volunteer's own inbox belongs on a public website. If the role
changes hands, the forwarder is repointed and the name here is updated — the
address on the page does not change.

There is a separate, unresolved question about the personal address that was
published before this, which is still in the git history. That is the
maintainer's decision and nothing here touches it.

## The map on the contact page

`src/assets/chard-cricket-club-map.png` is a picture of a map, not an embedded
one. That is deliberate: an iframe from a map provider would put a third-party
script on the page that also carries the welfare address, set cookies, and need
its own line on the privacy page — all for a view that never changes.

It is drawn from OpenStreetMap, which is free to use **provided the credit
stays**. "© OpenStreetMap contributors" appears under the image and is a
licence condition, not decoration. It is a required field in the CMS so it
cannot be emptied by accident, but it could still be edited to something wrong.
Leave it alone.

**To redraw it** — only needed if the club moves, or the map itself is wrong:

1. Tiles come from `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, zoom 17,
   centred on 50.8745829, -2.9647888. Those are the cricket ground's own
   coordinates in OpenStreetMap, not the postcode, which sits about 200m
   northeast and would have put the marker in the wrong field.
2. The image is 5x3 tiles cropped to 1024x576, covering roughly 772m across.
3. The marker is drawn on afterwards, in the club purple. The tiles label the
   rugby club but not the cricket ground, so without it nobody can tell which
   green field is ours.
4. Send a real `User-Agent` identifying the club when fetching tiles —
   OpenStreetMap's usage policy requires it and blocks anonymous bulk fetching.

Astro turns the PNG into three sized WebPs at build time, so the committed file
being large does not matter to visitors.

There is deliberately **no text baked into the image**, beyond the street names
in the map itself. The address sits above it as real text, and the alt text
describes where the club is rather than what the picture looks like — somebody
who cannot see the map needs directions, not "a map of Chard".

## Who can edit the site

Not listed here. This repository is public, so a list of names and GitHub
handles in this file would be readable by anyone, and CLAUDE.md rules that out
for members' details. It would also go stale the first time somebody joined or
left.

The real list is the one GitHub keeps: **Settings > Collaborators and teams**
on the repository. That is always current, visible only to people who already
have access, and it records when each invitation was sent. Nothing needs to be
copied out of it.

Anyone who can sign in there can also use the CMS at `/admin` — same GitHub
account, same permissions. Removing somebody from that list removes their CMS
access too, which is the reason there is nothing else to revoke.
