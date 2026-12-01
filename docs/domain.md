# The domain

How `chardroadrunners.com` reaches the website, what still lives on
`workers.dev`, and what to check if any of it stops working. Attached on
1 December 2026.

## How it is wired

- **`chardroadrunners.com`** is a **Custom Domain** on the `crr-website`
  Worker (Workers & Pages → `crr-website` → **Domains** tab, listed under
  Custom Domains and Routes with the type Production). Production only, not
  Preview: the domain only ever shows what `main` builds.
  Cloudflare made the DNS record and the certificate itself; neither is
  edited by hand. A Custom Domain record shows in DNS → Records with type
  `Worker` and cannot be changed there, only from the Worker.
- **`www.chardroadrunners.com`** is not served. It redirects to the naked
  domain with a 301, through a Redirect Rule (Rules → Redirect Rules), and a
  proxied `AAAA` record for `www` pointing at `100::`. That address goes
  nowhere on purpose: it only exists so Cloudflare receives the request and
  the rule can answer it. One address, so search engines and shared links
  never split the site in two.
- **Email** for `@chardroadrunners.com` runs through Cloudflare Email Routing
  on the same zone. Its `MX` and `TXT` records sit alongside the Worker's
  record and do not clash with it. **Never delete an `MX` or `TXT` record
  while tidying DNS**: the website would be fine and the club's email would
  stop, including `welfare@`.

## DNSSEC: read this before moving the domain anywhere

DNSSEC is on (since 30 November 2026). It means the registrar holds a **DS
record**, a fingerprint of Cloudflare's signing key, so resolvers can check
that the DNS answers for the domain really came from Cloudflare.

**Before changing nameservers, moving the domain to another registrar, or
moving the zone to another Cloudflare account, remove the DS record at the
registrar first**, and turn DNSSEC off in Cloudflare (DNS → Settings). Then
wait at least a day before making the move. Skip this and resolvers reject
every answer for the domain: the website **and the club's email** stop working
until the old DS record expires, with nothing obviously wrong in Cloudflare.

If the domain is registered with Cloudflare Registrar, Cloudflare manages the
DS record itself. The rule still applies if it ever leaves.

## HSTS: the site has promised browsers it is HTTPS only

HSTS is on (since 1 December 2026; SSL/TLS → Edge Certificates). It tells
every browser that visits to use HTTPS for this domain, and nothing else, for
the length of its **max-age**, currently **1 month**. Include subdomains and
preload are off; No-Sniff is on.

- **Any future host must serve the site over HTTPS.** A browser that has
  visited will refuse plain HTTP, and the visitor gets an error with no way
  past it.
- **To ever drop HTTPS, switch HSTS off first and wait out the max-age**
  (a month, or whatever it has been raised to) before making the change.
- **Raise the max-age after launch**, once the site has run happily on
  HTTPS for a few weeks: 6 months, then a year. Don't tick preload without
  reading what it commits to: it is very slow to undo.

## What stays on workers.dev, and why

| Address | Keep? | Why |
| --- | --- | --- |
| `crr-cms-auth.chardrunners.workers.dev` | **Yes, always** | CMS sign-in. `base_url` in `public/admin/config.yml` and the GitHub OAuth App's callback both point at it. It is the sign-in Worker's address, not the site's, so the domain move does not touch it. See `workers/cms-auth/README.md`. |
| `crr-website.chardrunners.workers.dev` | Until after launch | A second address for the same site. Harmless while it lasts: every page names `chardroadrunners.com` as its canonical address, so search engines credit the real domain. Turn it off once nobody uses the old link (below). |
| `diary-rebuild` | Not used | It calls a deploy hook, not the site, so no address of its own matters. |

## Turning off the old site address

Once the site has been live on the domain for a few weeks and nobody is still
using the `workers.dev` link:

1. Workers & Pages → `crr-website` → **Domains** tab → under Worker URL,
   switch off the **Production** `crr-website.chardrunners.workers.dev` row.
   Leave the **Preview** row on: it gives each pull request its own test
   address.
2. Workers & Pages → `crr-cms-auth` → Settings → Variables and Secrets →
   edit `ALLOWED_DOMAINS` and remove `crr-website.chardrunners.workers.dev`,
   leaving `chardroadrunners.com, *.chardroadrunners.com`.
3. Sign in at `https://chardroadrunners.com/admin` to prove CMS sign-in still
   works.

Do them in that order. Removing the `ALLOWED_DOMAINS` entry first stops
sign-in on the old address while somebody might still be using it.

**Not on `crr-cms-auth`.** Disabling `workers.dev` there breaks CMS sign-in
for everybody.

## If something goes wrong

- **The site does not load on the domain**: check the Custom Domain shows
  listed on the Worker's Domains tab, and that the zone shows
  *Active* on the Cloudflare account's home page. A new certificate can take
  a few minutes.
- **The site loads but the committee cannot sign in to edit**: almost always
  `ALLOWED_DOMAINS`. The error is "Your domain is not allowed to use the
  authenticator". See `workers/cms-auth/README.md`.
- **Email stops**: an `MX` or `TXT` record has gone from DNS. Email Routing →
  Settings shows what it needs and can add the records back.
