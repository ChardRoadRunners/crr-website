import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";
import { CROP_NAMES, DEFAULT_CROP } from "./utils/crop";

const distance = z.object({
  value: z.number(),
  unit: z.enum(["km", "mi"]),
});

// A date that may legitimately not be set yet. YAML gives us a Date for
// `2025-02-19`; an unset one arrives as "" from a hand-edited file, and both
// mean the same thing to a template, so "" is normalised away here.
const reviewDate = z
  .union([z.date(), z.literal("")])
  .optional()
  .transform((value) => (value === "" ? undefined : value));

const raceReports = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/race-reports" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),

      // One entry per race the post covers. Weekend round-ups have several.
      // Sort posts by the EARLIEST raceDate in this array — there is no
      // top-level date field, so nothing can drift out of sync.
      races: z
        .array(
          z.object({
            name: z.string(),
            // Optional: timed events (12-hour, lapped ultras) have no fixed distance.
            // Stored as value + unit so the site-wide mi/km switch can convert.
            distance: distance.optional(),
            raceDate: z.date(),
          })
        )
        .min(1),

      // True when a raceDate is a best guess rather than confirmed.
      // Templates should render month and year only when this is set.
      dateApproximate: z.boolean().default(false),

      // When the report was written. Display only — never used for ordering.
      posted: z.date().optional(),

      // Empty string allowed: archive posts often have no byline.
      author: z.string().default(""),

      // "Club News" moved to its own collection, `news`, on 28 October 2026:
      // a notice has no race to be dated by. No report ever used it. Couch to
      // 5k and Social stay, for a report on a race that was one of those — a
      // Couch to 5k graduation parkrun, say.
      category: z
        .enum(["Race Report", "Couch to 5k", "Social"])
        .default("Race Report"),

      // True for Chard Flyer and Forde Abbey — races the club puts on.
      clubRace: z.boolean().default(false),

      // Optional throughout: posts without photos must render cleanly.
      heroImage: image().optional(),
      // Only meaningful alongside heroImage. Provisional on archive posts
      // where nobody who was there has confirmed who's in the photo.
      //
      // INTENTIONALLY LOOSER THAN THE CMS — do not tighten to match it.
      // Optional here so the archive posts that arrived without alt text keep
      // building. The CMS requires it whenever a photo is set, enforced by the
      // preSave hook in public/admin/index.html, because Sveltia has no
      // conditional validation and `required: true` would demand a description
      // on posts that have no photo at all. New content gets alt text; old
      // content is left alone. See the matching note in public/admin/config.yml.
      heroImageAlt: z.string().optional(),
      // Which band of the hero survives being cut to a wide shape — on the
      // page, in the lists and on the share card alike. One of five positions,
      // top to bottom; see src/utils/crop.ts for what each means and why
      // "upper" is the default.
      //
      // Replaced heroImagePosition on 17 October 2026, which had three values
      // and only moved the share card: Facebook and WhatsApp cut a portrait to
      // a letterbox, centre decapitated three named members, top fixed those
      // and broke a photo whose subjects stood low. There is no correct global
      // value, so it is set per post, and now the page follows it too.
      heroImageCrop: z.enum(CROP_NAMES).default(DEFAULT_CROP),
      images: z
        .array(z.object({ src: image(), alt: z.string() }))
        .default([]),

      excerpt: z.string(),
      draft: z.boolean().default(false),
      // Automatic Facebook and Instagram posts (src/utils/social.ts). The CMS
      // ticks the box for a new post; a post with no `social` key, which is
      // everything from before it existed, is not posted.
      social: z.boolean().default(false),
      // Optional. Empty means the post's own text goes out.
      socialCaption: z.string().optional(),
    }),
});

// Club news: notices, Couch to 5k updates, socials — anything that is not a
// report on a race. Added 28 October 2026, with the News page.
//
// Its own collection rather than a category of race-reports, because what
// dates a post is different. A race report is dated by its races, and that
// rule is worth keeping exactly as it is. A notice has no race, so here the
// date is `posted`, required, and it is what orders the post. Keeping the two
// apart means neither has a conditional rule ("races, unless…") for the CMS
// to fail to express.
//
// Routed at /news/<file name>/ by src/pages/news/[...slug].astro, and listed
// with race reports and handicap results on the News page and the homepage.
const news = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/news" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      // The day the post went up. Required: it is the only date a news post
      // has, and it orders it among the race reports and results.
      posted: z.date(),
      author: z.string().default(""),
      category: z
        .enum(["Club News", "Couch to 5k", "Social"])
        .default("Club News"),
      // The photo fields work exactly as on race reports, including the
      // deliberate looseness of heroImageAlt — see there.
      heroImage: image().optional(),
      heroImageAlt: z.string().optional(),
      heroImageCrop: z.enum(CROP_NAMES).default(DEFAULT_CROP),
      images: z
        .array(z.object({ src: image(), alt: z.string() }))
        .default([]),
      excerpt: z.string(),
      draft: z.boolean().default(false),
      // Automatic Facebook and Instagram posts (src/utils/social.ts). The CMS
      // ticks the box for a new post; a post with no `social` key, which is
      // everything from before it existed, is not posted.
      social: z.boolean().default(false),
      // Optional. Empty means the post's own text goes out.
      socialCaption: z.string().optional(),
    }),
});

const races = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/races" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      slug: z.string(),

      distance,

      // Next running of the race. Optional so the page still builds between
      // one year's race and the next year's date being confirmed.
      nextDate: z.date().optional(),
      startTime: z.string().optional(),
      venue: z.string().optional(),

      // entryUrl only renders when entriesOpen is true — this is what stops
      // a dead entry link sitting on the page for eleven months of the year.
      entryUrl: z.string().url().optional(),
      entriesOpen: z.boolean().default(false),

      series: z.string().optional(),
      seriesNote: z.string().optional(),

      juniorRace: z.boolean().default(false),
      juniorRaceNote: z.string().optional(),

      raceDirector: z.string().optional(),

      // The race's own address, for entrants asking about the race itself —
      // road closures, parking, whether the junior race is on. A club address
      // per race rather than the director's own, so it survives them handing
      // the job on and no volunteer's personal inbox goes on the website.
      contactEmail: z.string().email().optional(),

      timing: z.string().optional(),
      // Where each year's results are, on whichever timing company's site did
      // that year. One line per running; the page puts the newest first. A
      // year nobody can find results for is left out, not listed without a
      // link.
      results: z
        .array(
          z.object({
            year: z.number().int().min(1981).max(2100),
            url: z.string().url(),
          })
        )
        .default([]),
      facebookEventUrl: z.string().url().optional(),

      heroImage: image().optional(),
      // Same intentional mismatch as race-reports: optional here, required by
      // the CMS whenever a photo is set. See the note above.
      heroImageAlt: z.string().optional(),

      // Controls order on the Our Races landing page.
      order: z.number().default(99),
    }),
});

const cta = z.object({ label: z.string(), href: z.string() });

// One menu item. `href` is a site route or a full URL; the components decide
// which by whether it starts with http, so there is no flag to forget.
const navLink = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
});

const night = z.object({
  day: z.string(),
  time: z.string(),
  venue: z.string(),
  summary: z.string(),
  detail: z.string(),
});

// Copy nobody has written yet is parked in the content file as "TODO — …".
// Stripping it here means the page renders without that line, rather than
// publishing a note that was meant for whoever edits the file.
const draftable = z
  .string()
  .optional()
  .transform((value) =>
    value?.trimStart().startsWith("TODO") ? undefined : value
  );

// The pub runs teaser, on the homepage and on Join Us.
//
// Wording only. The dates are read from the socials calendar by
// PubRuns.astro, so there is deliberately no day, pub or start-time field
// here: hand-copying those from the calendar would give one fact two homes,
// which is the drift /pub-runs exists to avoid.
const pubRunsTeaser = z.object({
  heading: z.string(),
  body: z.string(),
  linkLabel: z.string(),
  // Shown when the calendar holds no pub runs, which is most of the year.
  emptyState: z.string(),
  // Anything standing that the calendar cannot say. draftable, so a "TODO —"
  // placeholder is stripped rather than published.
  note: draftable,
});

// src/content/pages/home.md
const homePage = z.object({
  page: z.literal("home"),
  hero: z.object({
    heading: z.string(),
    strapline: z.string(),
    primaryCta: cta,
    secondaryCta: cta,
  }),
  clubNights: z.object({
    heading: z.string(),
    intro: z.string(),
    nights: z.array(night),
    reassurance: z.string(),
  }),
  handicap: z.object({
    heading: z.string(),
    body: z.string(),
  }),
  pubRuns: pubRunsTeaser,
  couchTo5k: z.object({
    heading: z.string(),
    body: z.string(),
    // Empty until a course date is confirmed — the page shows
    // emptyState instead of a blank or invented date.
    nextCourse: z.string().default(""),
    // Shown when nextCourse is empty.
    emptyState: z.string(),
    cta,
  }),
  // The top of the page, under the hero: latest result, championship
  // leaders, coming up and the latest posts. Replaced the separate "Latest
  // race reports" and "Coming up" sections on 28 October 2026 and carries
  // their wording. Words in {braces} are filled in at build time: {winner},
  // {month}, {count} from the handicap sheet; {run}, {total} and {points}
  // from the championship sheet.
  whatsOn: z.object({
    heading: z.string(),
    handicapLabel: z.string(),
    // Over the tile when a club race is newer than the latest handicap.
    raceLabel: z.string(),
    winnerLine: z.string(),
    noWinnerLine: z.string(),
    ranLabel: z.string(),
    fullResultLabel: z.string(),
    championshipHeading: z.string(),
    racesRunLabel: z.string(),
    womenLabel: z.string(),
    menLabel: z.string(),
    pointsLabel: z.string(),
    standingsLabel: z.string(),
    comingUpHeading: z.string(),
    comingUpLinkLabel: z.string(),
    comingUpEmpty: z.string(),
    // Shown on a race that counts towards the championship. The homepage
    // carries its own wording rather than reading the calendar page's — each
    // page owns what it says.
    championshipBadge: z.string().min(1),
    latestHeading: z.string(),
    latestLinkLabel: z.string(),
    latestEmpty: z.string(),
  }),
  ourRaces: z.object({
    heading: z.string(),
    intro: z.string(),
    linkLabel: z.string(),
  }),
});

// src/content/pages/join-us.md
const joinUsPage = z.object({
  page: z.literal("join-us"),
  hero: z.object({
    heading: z.string(),
    strapline: z.string(),
  }),
  firstVisit: z.object({
    heading: z.string(),
    intro: draftable,
    // Rendered as a labelled list. `detail` may hold what3words references
    // (///word.word.word) and, for the address, meaningful line breaks.
    steps: z
      .array(
        z.object({
          label: z.string(),
          detail: z.string(),
          // Optional, and per step rather than per page, so the map sits with
          // whichever step describes the place and travels with it if the
          // steps are reordered. Only "Where" carries one today. The picture
          // is a file in the repository — this is just the copy around it.
          map: z
            .object({
              // Describes the place, not the picture.
              alt: z.string().min(1),
              // The anchor's own text, so the link reads as a link with
              // images off.
              linkLabel: z.string().min(1),
              url: z.string().url(),
              // OpenStreetMap's licence requires attribution wherever the
              // map appears.
              credit: z.string().min(1),
            })
            .optional(),
        })
      )
      .min(1),
    reassurance: z.string(),
  }),
  whichNight: z.object({
    heading: z.string(),
    // Each already names its own day — the template adds no heading of
    // its own, so the day stays part of the copy.
    tuesday: z.string(),
    thursday: z.string(),
  }),
  pubRuns: pubRunsTeaser,
  membership: z.object({
    heading: z.string(),
    intro: draftable,
    options: z
      .array(
        z.object({
          name: z.string(),
          price: z.string(),
          detail: z.string(),
        })
      )
      .min(1),
    renewal: draftable,
    howToPay: z.string(),
    connectMyClubCode: z.string(),
    // Empty until there's a form to point at. Nothing renders while it is,
    // so the page never shows a dead link.
    formUrl: z.string().default(""),
    membershipEmail: z.string().email(),
  }),
  couchTo5k: z.object({
    heading: z.string(),
    body: z.string(),
    // Same pattern as the homepage: emptyState shows while this is blank.
    nextCourse: z.string().default(""),
    emptyState: z.string(),
  }),
  questions: z.object({
    heading: z.string(),
    body: z.string(),
  }),
});

// src/content/pages/contact.md
//
// Only ONE address is stored here — the general one, which has nowhere else to
// live. The membership, welfare and race addresses belong to the join-us page,
// the welfare page and the races collection, and the contact page reads them
// from there. Restating them would be a second source of truth for a thing that
// changes rarely and silently: the day somebody updates the welfare address on
// the welfare page, a stale copy here would send a safeguarding concern into a
// dead mailbox, and nothing would fail.
const contactPage = z.object({
  page: z.literal("contact"),
  hero: z.object({
    heading: z.string(),
    strapline: z.string(),
  }),
  intro: z.string(),

  general: z.object({
    label: z.string(),
    detail: z.string(),
    email: z.string().email(),
  }),

  // Label and wording only. Each of these three renders the address owned by
  // the collection named above.
  membership: z.object({ label: z.string(), detail: z.string() }),
  welfare: z.object({ label: z.string(), detail: z.string() }),
  races: z.object({ label: z.string(), detail: z.string() }),

  // Where we meet. The map is a committed image, not an embed: no third-party
  // script, no cookie banner, and nothing extra to explain on the privacy
  // page. It is regenerated by hand when the map needs to change, which is
  // roughly never.
  whereWeAre: z.object({
    heading: z.string(),
    address: z.string(),
    // Describes the place, not the picture. Somebody who cannot see the map
    // needs to know where the club is, not that a map is present.
    mapAlt: z.string().min(1),
    // The anchor's own text, so the link still reads as a link with images
    // off and announces itself properly to a screen reader.
    linkLabel: z.string().min(1),
    mapUrl: z.string().url(),
    // OpenStreetMap's licence requires attribution wherever the map is shown.
    // Required, and min(1), so it cannot be emptied by accident.
    credit: z.string().min(1),
  }),

  committee: z.object({
    heading: z.string(),
    intro: draftable,
    // One entry per role. A role shows with its club address straight away;
    // the name is added only once that person has said they are happy to be
    // listed — so an entry with no name is a "not asked yet", not a gap. An
    // entry with neither a name nor an address shows nothing.
    //
    // This repository is public, so a name typed here is published the moment
    // it is committed, whether or not the page shows it. That is why names
    // wait for a yes rather than sitting here hidden.
    roles: z
      .array(
        z.object({
          role: z.string().min(1),
          name: z.string().min(1).optional(),
          // Club addresses only. A committee member's own inbox never goes on
          // the website: the role address forwards to it, and survives the
          // role changing hands at the AGM.
          email: z
            .string()
            .regex(
              /^[a-z0-9.+-]+@chardroadrunners\.com$/,
              "Committee emails must be a club address ending @chardroadrunners.com, never someone's own."
            )
            .optional(),
        })
      )
      .default([]),
  }),
});

// The calendar page.
//
// Two of its three sections are read from the club's Google calendars at
// build time; the third is the rule-based race diary. The empty states are
// real copy rather than "no events found" in a component, because an empty
// calendar is a legitimate state somebody has to read.
const calendarPage = z.object({
  page: z.literal("calendar"),
  hero: z.object({ heading: z.string(), strapline: z.string() }),
  seo: z.object({ description: z.string() }),

  clubNights: z.object({
    heading: z.string(),
    intro: z.string(),
    emptyState: z.string(),
  }),

  socials: z.object({
    heading: z.string(),
    intro: z.string(),
    emptyState: z.string(),
  }),

  races: z.object({
    heading: z.string(),
    intro: z.string(),
    emptyState: z.string(),
  }),

  // A short version of the championship page, linking to it. {season} is
  // filled in at build time from that page.
  championship: z.object({
    heading: z.string(),
    body: z.string(),
    linkLabel: z.string().min(1),
  }),

  // Wording shown on individual events, shared by every page that lists them.
  championshipLabel: z.string().min(1),
  entryLabel: z.string().min(1),

  raceDiary: z.object({ heading: z.string(), intro: z.string() }),
});

// The results page.
//
// The championship standings are not here and never will be: they are read
// from the club's Google Sheet at build time, because the scoring lives in
// that sheet's formulas and two places working out the same table is two
// answers to "how many points have I got". This file holds the wording around
// them, including the wording shown while the sheet is not published yet.
//
// The address of the published sheet is CHAMPIONSHIP_CSV_URL in
// src/consts.ts, with the rest of the setup in docs/results.md.
const resultsPage = z.object({
  page: z.literal("results"),
  hero: z.object({ heading: z.string(), strapline: z.string() }),
  seo: z.object({ description: z.string() }),

  // Names the row of links to each section at the top of the page.
  jumpLabel: z.string().min(1),

  // "Find your name", added 28 October 2026: one runner's championship and
  // handicap results together. It needs a script, so it is hidden from
  // anybody without one — see FindYourName.astro and CLAUDE.md. Words in
  // {braces} are filled in from the sheets: {place} "1st" (or wonLabel),
  // {group}, {points}, {races}, {date}, {run}, {start}, {count}, {shown}.
  search: z.object({
    label: z.string().min(1),
    hint: z.string(),
    championshipLine: z.string(),
    womenGroup: z.string(),
    menGroup: z.string(),
    // {n} is the number. Two forms so 1 point is not "1 points".
    points: z.object({ one: z.string(), other: z.string() }),
    races: z.object({ one: z.string(), other: z.string() }),
    handicapLine: z.string(),
    // A handicap with no times recorded for that runner.
    handicapLineShort: z.string(),
    // A club race: {race}, {date}, {place}, {time}.
    raceLine: z.string(),
    wonLabel: z.string(),
    oneFound: z.string(),
    manyFound: z.string(),
    moreFound: z.string(),
    noneFound: z.string(),
  }),

  championship: z.object({
    heading: z.string(),
    intro: z.string(),

    // Under the heading: "13 of 15 races run." and the races still to come,
    // both counted from the sheet. {run}, {total}, {races}.
    progress: z.string(),
    stillToCome: z.string(),

    // Races that were called off. Each name must match the sheet's Races tab
    // exactly. They stay in the table, show cancelledMark for everybody, and
    // count as done in "races run". Clear the list when the season changes.
    cancelled: z.array(z.string()).default([]),
    cancelledMark: z.string(),

    // Shown while CHAMPIONSHIP_CSV_URL is empty. A real state with real
    // copy, not an error being swallowed — everything that can actually go
    // wrong with a published sheet fails the build instead.
    notPublished: z.string(),
    // Shown when the sheet is published and nobody has scored yet.
    emptyState: z.string(),

    womenHeading: z.string(),
    menHeading: z.string(),

    // Column headings. Here rather than in the component because they are
    // words a visitor reads, and CLAUDE.md keeps those in content.
    labels: z.object({
      position: z.string(),
      name: z.string(),
      racesRun: z.string(),
      points: z.string(),
      bonus: z.string(),
      championshipScore: z.string(),
    }),

    gridHeading: z.string(),
    gridIntro: z.string(),
    // Announced on the sideways-scrolling grid, to assistive tech only.
    // min(1) because an empty one leaves a scroll region with no name.
    gridRegionLabel: z.string().min(1),

    updatedLabel: z.string(),
    updatedNote: z.string(),

    // The caveat on the year-end column. draftable, so it can be emptied to
    // a "TODO —" and disappear once the committee confirms the rule rather
    // than leaving a note nobody needs.
    scoreNote: draftable,

    rulesHeading: z.string(),
    // The club's published championship rules, verbatim. An empty list
    // hides the section rather than printing a heading over nothing.
    rules: z.array(z.string()).default([]),

    // Empty until the Google Form exists. Nothing renders while it is, so
    // the page never offers a link that goes nowhere.
    formUrl: z.string().default(""),
    formLabel: z.string(),
  }),

  // The monthly handicap, read from the CRR Handicap sheet's Results tab at
  // build time (HANDICAP_CSV_URL in src/consts.ts). Like the championship,
  // nothing is worked out here: the timing page in the sheet decides positions
  // and the winner. This is the wording around the table.
  handicap: z.object({
    heading: z.string(),
    body: z.string(),
    // Shown while HANDICAP_CSV_URL is empty.
    notPublished: draftable,
    // Shown when the tab is published and has no results in it.
    emptyState: z.string(),
    latestHeading: z.string(),
    winnerLabel: z.string(),
    // A night where nobody eligible finished (only first-timers, say).
    noWinner: z.string(),
    firstHandicapLabel: z.string(),
    earlierHeading: z.string(),
    // Under the earlier nights, when some only recorded the winner.
    winnerOnlyNote: z.string(),
    labels: z.object({
      position: z.string(),
      name: z.string(),
      runTime: z.string(),
      startTime: z.string(),
    }),
    updatedLabel: z.string(),
    updatedNote: z.string(),
    // Under the latest night on the Results page, linking to its own page.
    latestLink: z.string(),

    // Each night's own page, /results/handicap/<date>/. Words in {braces} are
    // filled in from the sheet: {monthYear} "October 2026", {date} "Tue 27th
    // Oct 2026", {winner}, {count} runners, {run} and {start} times.
    night: z.object({
      title: z.string(),
      description: z.string(),
      descriptionWinnerOnly: z.string(),
      strapline: z.string(),
      straplineWinnerOnly: z.string(),
      backLabel: z.string(),
      winnerHeading: z.string(),
      winnerTimes: z.string(),
      quickestLabel: z.string(),
      furthestUnderLabel: z.string(),
      fullResultHeading: z.string(),
      vsStartLabel: z.string(),
      vsStartNote: z.string(),
      shareHeading: z.string(),
      earlierLabel: z.string(),
      laterLabel: z.string(),
      howItWorksHeading: z.string(),
    }),
  }),

  // Club races where everyone starts together, read from the CRR Handicap
  // sheet's Race history tab (CLUB_RACES_CSV_URL). {race}, {date} and {count}
  // are filled in from the sheet.
  races: z.object({
    heading: z.string(),
    body: z.string(),
    // Shown while CLUB_RACES_CSV_URL is empty.
    notPublished: z.string(),
    emptyState: z.string(),
    // The sheet only knows a race by its distance. A race listed here goes by
    // its name instead. The date and distance must match the sheet's.
    names: z
      .array(z.object({ date: z.coerce.date(), distance: z.string().min(1), name: z.string().min(1) }))
      .default([]),
    womensWinnerLabel: z.string(),
    mensWinnerLabel: z.string(),
    labels: z.object({ position: z.string(), name: z.string(), time: z.string() }),
    latestLink: z.string(),
    earlierHeading: z.string(),
    // Each race's own page, /results/races/<date>-<distance>/.
    title: z.string(),
    strapline: z.string(),
    description: z.string(),
    backLabel: z.string(),
    fullResultHeading: z.string(),
    shareHeading: z.string(),
  }),

  // No backend yet. Says so in its own words rather than a component printing
  // "coming soon" at it.
  records: z.object({
    heading: z.string(),
    body: z.string(),
    notPublished: draftable,
  }),

  footnote: z.string(),
});

// The pub runs page.
//
// Its dates are not here. They are read from the socials calendar in Google
// and filtered by title, because a pub run IS a social and the secretaries
// already keep that calendar — giving it a second home here would be the
// two-dates-for-one-race problem that resolveRaceDate exists to catch. This
// file holds the wording around them.
const pubRunsPage = z.object({
  page: z.literal("pub-runs"),
  hero: z.object({ heading: z.string(), strapline: z.string() }),
  seo: z.object({ description: z.string() }),

  intro: z.string(),

  upcoming: z.object({
    heading: z.string(),
    intro: z.string(),
    emptyState: z.string(),
  }),

  pubsRun: z.object({ heading: z.string(), body: z.string() }),

  // Pace, guests and food: the questions a newcomer asks, none of them
  // confirmed at the time of writing. An empty list is a legitimate state
  // and hides the section, rather than printing a heading over nothing or
  // an invented answer.
  practicalities: z.object({
    heading: z.string(),
    items: z
      .array(z.object({ question: z.string(), answer: z.string() }))
      .default([]),
  }),

  footnote: z.string(),
});

// The site's menus.
//
// One file, holding the top bar and the footer columns. It lives in content
// rather than consts.ts so the committee can rename and reorder items without
// a developer — the old race calendar lapsed because only one person could
// change it, and a menu is the same kind of thing.
//
// Routes sit beside their labels here. `scripts/check-cms-schema.mjs` resolves
// every internal href against the built routes, so a menu pointing at a page
// that does not exist fails the build rather than shipping a 404 in the
// header.
const navigation = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/navigation" }),
  schema: z.object({
    // The "Home" link in the top bar. Wording only: it always goes to "/".
    homeLabel: z.string().min(1),
    primary: z.array(navLink).min(1),
    cta: navLink,
    footerGroups: z
      .array(
        z.object({
          label: z.string().min(1),
          links: z.array(navLink).min(1),
        }),
      )
      .min(1),
  }),
});

// src/content/pages/news.md — the wording on the News page, /news/.
//
// The list itself is not here: it is every handicap result, race report and
// club news post, newest first, from src/utils/news.ts. Words in {braces} are
// filled in from the handicap sheet: {winner}, {month} "October", {monthYear}
// "October 2026", {count} runners.
const newsPage = z.object({
  page: z.literal("news"),
  hero: z.object({ heading: z.string(), strapline: z.string() }),
  seo: z.object({ description: z.string() }),
  // The label over a handicap result in the list. Posts are labelled by
  // their own category.
  handicapLabel: z.string(),
  handicapTitle: z.string(),
  // A night where nobody eligible finished.
  handicapTitleNoWinner: z.string(),
  // A club race. {race} is its name.
  raceLabel: z.string(),
  raceTitle: z.string(),
  ranLabel: z.string(),
  winnerLabel: z.string(),
  // After this many items the rest are a plain list of titles.
  olderHeading: z.string(),
  emptyState: z.string(),
  // Above the share buttons on a club news post.
  shareHeading: z.string(),
});

// The Our Races page, /our-races. Added 20 November 2026: until then its
// labels were written into the page code, against the copy rule in CLAUDE.md.
// The races themselves are the `races` collection; this is only the wording
// around them. {time} is the race's start time, "11:00"; {name} the race
// director.
const ourRacesPage = z.object({
  page: z.literal("our-races"),
  hero: z.object({ heading: z.string() }),
  seo: z.object({ description: z.string() }),
  juniorRaceBadge: z.string(),
  // In place of the date while next year's is not on the club-races calendar.
  dateToBeConfirmed: z.string(),
  startsLabel: z.string(),
  raceDirectorLabel: z.string(),
  enterLabel: z.string(),
  entriesNotOpenLabel: z.string(),
  // In front of a race's list of years, each one a link to that year's results.
  resultsLabel: z.string(),
  facebookEventLabel: z.string(),
  // Above each race's email address.
  questionsLabel: z.string(),
});

// The championship page, /championship: the season's races and rules.
//
// The races are not here. They are the race diary entries whose
// championshipYear matches `season`, so the diary stays the one list. The
// Yeovilton series is the exception: six evenings that count as one event,
// which the diary has no shape for, so its dates are here. Points are not
// here either: the scoring lives in the championship sheet, and this is only
// the rules in words. {season} and {events} are filled in at build time.
const championshipPage = z.object({
  page: z.literal("championship"),
  season: z.number().int(),
  hero: z.object({ heading: z.string(), strapline: z.string() }),
  seo: z.object({ description: z.string() }),
  overview: z.object({
    heading: z.string(),
    body: z.string(),
    facts: z.array(z.object({ value: z.string(), label: z.string() })),
    changesHeading: z.string(),
    // Empty hides the box, for a year when nothing changes.
    changes: z.array(z.string()).default([]),
  }),
  races: z.object({
    heading: z.string(),
    intro: z.string(),
    toBeConfirmed: z.string(),
    // In the date box, where there is room for three letters.
    tbcShort: z.string(),
    parkrunNote: z.string(),
    entryLabel: z.string(),
    emptyState: z.string(),
  }),
  series: z.object({
    heading: z.string(),
    body: z.string(),
    // Empty hides the series and takes it out of {events}.
    dates: z.array(z.coerce.date()).default([]),
  }),
  rules: z.object({
    heading: z.string(),
    sections: z.array(z.object({ heading: z.string(), body: z.string() })),
  }),
  bonus: z.object({
    heading: z.string(),
    intro: z.string(),
    labels: z.object({ what: z.string(), points: z.string(), limit: z.string() }),
    items: z.array(
      z.object({ what: z.string(), points: z.number(), limit: z.string() }),
    ),
    note: z.string(),
  }),
  standings: z.object({ heading: z.string(), body: z.string() }),
});

// Not a page: the settings for automatic Facebook and Instagram posts, in
// src/content/pages/social.md. Here so the committee can change them in the
// CMS. Added 19 December 2026; see src/utils/social.ts.
const socialSettings = z.object({
  page: z.literal("social"),
  // Instagram only, on one line, after the caption. Facebook gets none.
  hashtags: z.string().default(""),
  // Added where a post is too long for Instagram and has been cut.
  reportCutLine: z.string().min(1),
  newsCutLine: z.string().min(1),
});

// One collection, one file per page, each page its own shape. The `page`
// field picks the branch — which also means a validation error names the
// field that's wrong instead of listing every page's fields at once.
const pages = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/pages" }),
  schema: z.discriminatedUnion("page", [
    homePage,
    joinUsPage,
    contactPage,
    calendarPage,
    pubRunsPage,
    resultsPage,
    newsPage,
    ourRacesPage,
    championshipPage,
    socialSettings,
  ]),
});

// Welfare, privacy, inclusion, social media, and the rules and constitution. Deliberately
// not part of `pages`: that collection is a discriminated union of one-off
// page shapes, and these five share one shape — a title, an intro and a
// Markdown body — so they would only bloat the union. They are also the only
// content whose Markdown body is rendered as the page.
//
// A file here gets its route automatically from src/pages/[legal].astro, but
// its footer link still has to be added to src/content/navigation/navigation.md.
const legal = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/legal" }),
  schema: z.object({
    title: z.string(),
    intro: z.string(),

    // Only the pages that carry a date have these. An empty string counts as
    // absent: the CMS omits empty optional fields, but a hand-authored file
    // can still arrive with `lastReviewed: ""`, and the page shows nothing
    // rather than a blank or invented date.
    lastUpdated: reviewDate,
    lastReviewed: reviewDate,

    // Welfare only. Named here rather than left to the body so the contact
    // can be rendered as a real mailto and kept findable, per CLAUDE.md.
    welfareOfficer: z
      .object({ name: z.string(), email: z.string().email() })
      .optional(),
  }),
});

// The race diary. Each entry is a race the club has run, with a rule for
// roughly when it happens rather than a date — see docs/race-diary.md.
//
// Every rule is derived from one observation, from one race report, so an
// entry is a decent guess and nothing more. That is why `status` defaults to
// `expected` and why the page must never render an expected entry as a
// specific day: somebody turning up a week late is worse than a page that
// admits it does not know.
const calendarEvents = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/calendar-events" }),
  schema: z
    .object({
      // The name the race goes by now.
      name: z.string(),

      // Every other name this race is known by, or has been known by.
      //
      // The diary lists the reports about each race by matching the race name
      // in the report's frontmatter, so without this a rename orphans every
      // report written before it, and merging two entries orphans one of them.
      // Both have happened here: the Bicton Blister became the Budleigh
      // Blister, and the Bridgwater 10k and Half turned out to be one event
      // with two distances, written up under both names.
      //
      // Never edit an old report to match the current name. It is a member's
      // account of a race that really was called that at the time.
      aliases: z.array(z.string()).default([]),

      month: z.number().int().min(1).max(12),

      // Two ways of saying when a race happens.
      //
      // fixedDate — a calendar date that never moves ("1 January").
      // nth + weekday — a rule ("last Sunday"), resolved at build time.
      //
      // Exactly one of these. See the refine below.
      fixedDate: z.string().optional(),
      nth: z.enum(["first", "second", "third", "fourth", "last"]).optional(),
      weekday: z
        .enum([
          "Monday", "Tuesday", "Wednesday",
          "Thursday", "Friday", "Saturday", "Sunday",
        ])
        .optional(),

      // One event can offer several. Bridgwater is a half, a 10k and a 5k from
      // a single start, which is why this is a list and not a field — it was
      // two calendar entries until somebody noticed. Empty is meaningful: a
      // timed lap event has no distance at all, only a duration.
      distances: z.array(distance).default([]),

      // Where a race is in its life, which is not the same question as whether
      // we know its date.
      //
      //   active   — happening, list it.
      //   renamed  — happening under a new name; this entry is the new one and
      //              `aliases` carries the old, so the history follows it.
      //   dormant  — did not run last time round and may return. Not listed.
      //   retired  — gone. Not listed.
      //
      // dormant and retired stay in the repository on purpose. Deleting them
      // loses the fact that somebody checked, and the next pass over the race
      // reports re-adds the Bad Cow from a 2017 write-up.
      status: z
        .enum(["active", "renamed", "dormant", "retired"])
        .default("active"),

      // The date of the next running, when we have one.
      //
      // Used for ordering whether or not it is confirmed — a date from an
      // aggregator still sorts the entry correctly. What it must not do is
      // print as a specific day unless dateConfirmed is true.
      date: z.date().optional(),

      // Has a human checked this date with the organiser?
      //
      // A boolean, and the page's wording is derived from it, so nothing has to
      // be edited in two places and no "check before entering" note can be left
      // behind after a date is confirmed.
      dateConfirmed: z.boolean().default(false),

      // The most recent date we have evidence for, from a club race report.
      // What the rule was derived from — not a prediction.
      lastSeen: z.date().optional(),

      clubRace: z.boolean().default(false),

      // The championship year this race counts towards, e.g. 2027. Absent for
      // a race that is not in the championship.
      //
      // A year rather than a yes/no, so it cannot carry over by mistake: the
      // badge shows only on the running that falls in this year (see
      // countsForChampionship in src/utils/race-diary.ts). When the 2028 list
      // is agreed, the organiser changes 2027 to 2028 on each race that stays
      // in. Until then the 2028 runnings show without a badge, which is true.
      //
      // Which races count is all this records. Points are worked out in the
      // championship sheet and never here — see docs/results.md.
      //
      // The CMS shows every race with a year set in its own "Championship"
      // section, which is a filtered view of these same files, not a copy.
      championshipYear: z.number().int().min(2000).max(2100).optional(),

      // Whoever takes the entries, which is usually not the organiser: Race
      // Nation, FullOnSport, a club's own page. Optional — several of these
      // have no booking link at all and take entries on the day.
      entryUrl: z.string().url().optional(),
      resultsUrl: z.string().url().optional(),
    })
    .refine((d) => Boolean(d.fixedDate) !== Boolean(d.nth && d.weekday), {
      message:
        "Provide either fixedDate, or both nth and weekday — not both, not neither.",
    }),
});

export const collections = {
  "race-reports": raceReports,
  news,
  races,
  pages,
  legal,
  "calendar-events": calendarEvents,
  navigation,
};
