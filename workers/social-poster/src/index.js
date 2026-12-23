/**
 * Automatic Facebook and Instagram posts for the club.
 *
 * At each posting slot (weekdays 18:00, weekends 10:00, UK time) this reads
 * the queue the website build publishes at /social.json, takes the oldest
 * item it has not posted yet, and posts it twice: to the club's Facebook Page
 * and to its Instagram. One item per slot. It records what it has posted in
 * KV, so nothing goes out twice, and emails the alert address if a post fails.
 *
 * Everything a post says was decided by the website build
 * (src/utils/social.ts); this file only carries it to Meta. See README.md for
 * how it is set up, renewed and tested, and docs/social-posting.md for why it
 * works this way.
 */
import { EmailMessage } from 'cloudflare:email';

// Meta's Graph API. Versions are supported for about two years; when this one
// is retired Meta emails the app's admins, and the fix is this one line.
const GRAPH = 'https://graph.facebook.com/v27.0';

// After this many failed slots an item is given up on, so one bad post cannot
// block everything behind it. The alert email says so.
const MAX_ATTEMPTS = 3;

// Instagram prepares each photo before it can be published. Images are
// usually ready in seconds; Meta suggests checking for up to five minutes.
const READY_CHECKS = 10;
const READY_WAIT_MS = 15_000;

// The one KV key that holds the record of every item: id -> what happened.
const STATE_KEY = 'posted';

export default {
	async scheduled(event, env, ctx) {
		if (!isPostingSlot(new Date(event.scheduledTime))) return;
		await postNext(env);
	},
};

/**
 * The cron runs at both 17:00 and 18:00 UTC on weekdays (and 09:00 and 10:00
 * at weekends), because UK time is UTC in winter and UTC+1 in summer. Only the
 * run that lands on 18:00 (or 10:00) UK time does anything.
 */
function isPostingSlot(date) {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
			.formatToParts(date)
			.map((part) => [part.type, part.value]),
	);
	const weekend = parts.weekday === 'Sat' || parts.weekday === 'Sun';
	return Number(parts.hour) === (weekend ? 10 : 18);
}

async function postNext(env) {
	for (const name of ['SITE_URL', 'FACEBOOK_PAGE_ID', 'INSTAGRAM_ACCOUNT_ID', 'META_PAGE_TOKEN']) {
		// Thrown, not logged: a silent no-op would look like a quiet week.
		if (!env[name]) throw new Error(`${name} is not set. See workers/social-poster/README.md.`);
	}
	const dryRun = env.DRY_RUN === 'true';

	const response = await fetch(`${env.SITE_URL}/social.json`, { headers: { 'Cache-Control': 'no-cache' } });
	if (!response.ok) throw new Error(`Could not read ${env.SITE_URL}/social.json: ${response.status}`);
	const { items } = await response.json();

	const state = (await env.SOCIAL_STATE.get(STATE_KEY, 'json')) ?? {};
	const item = items.find((candidate) => {
		const record = state[candidate.id];
		return !record?.done && (record?.attempts ?? 0) < MAX_ATTEMPTS;
	});
	if (!item) {
		console.log('Nothing waiting to post.');
		return;
	}

	if (dryRun) {
		console.log(`DRY RUN: would post "${item.title}" (${item.id}).`);
		console.log(`Facebook: ${item.facebook.photos.length} photo(s), ${item.facebook.message.length} characters.`);
		console.log(`Instagram: ${item.instagram.photos.length} photo(s), caption:\n${item.instagram.caption}`);
		return;
	}

	const record = state[item.id] ?? { attempts: 0 };
	const save = async () => {
		state[item.id] = record;
		await env.SOCIAL_STATE.put(STATE_KEY, JSON.stringify(state));
	};
	const failures = [];

	// Each platform is recorded the moment it succeeds, so a retry after a
	// failure on the other one never posts this one again.
	if (!record.facebook) {
		try {
			record.facebook = await postToFacebook(env, item);
			await save();
			await sendShareNudge(env, item, record.facebook);
		} catch (error) {
			failures.push(['Facebook', error]);
		}
	}
	if (!record.instagram) {
		if (item.instagram.photos.length === 0) {
			// Instagram will not take a post with no photo.
			record.instagram = 'skipped: no photo';
		} else {
			try {
				record.instagram = await postToInstagram(env, item);
				await save();
			} catch (error) {
				failures.push(['Instagram', error]);
			}
		}
	}

	if (failures.length === 0) {
		record.done = new Date().toISOString();
		await save();
		console.log(`Posted "${item.title}" (${item.id}): Facebook ${record.facebook}, Instagram ${record.instagram}.`);
		return;
	}

	record.attempts += 1;
	record.lastError = failures.map(([where, error]) => `${where}: ${error.message}`).join(' | ');
	await save();
	console.error(`Failed to post "${item.title}" (${item.id}): ${record.lastError}`);
	await sendAlert(env, item, failures, record.attempts >= MAX_ATTEMPTS);
}

/** A POST to the Graph API, with the Page token. Returns the parsed reply. */
async function graph(env, path, params) {
	const body = new URLSearchParams({ ...params, access_token: env.META_PAGE_TOKEN });
	const response = await fetch(`${GRAPH}/${path}`, { method: 'POST', body });
	return reply(response);
}

async function reply(response) {
	const data = await response.json().catch(() => ({}));
	if (!response.ok || data.error) {
		const error = data.error ?? {};
		const failure = new Error(error.message ?? `HTTP ${response.status}`);
		failure.code = error.code;
		throw failure;
	}
	return data;
}

/**
 * Facebook: the whole text and every photo, at their own shape, as one post.
 * Photos are uploaded unpublished first, then attached to the post, which is
 * how the Graph API makes a multi-photo post. Returns the post's id.
 */
async function postToFacebook(env, item) {
	const page = env.FACEBOOK_PAGE_ID;
	const attached = [];
	for (const photo of item.facebook.photos) {
		const params = { url: photo.url, published: 'false' };
		if (photo.alt) params.alt_text_custom = photo.alt;
		const { id } = await graph(env, `${page}/photos`, params);
		attached.push({ media_fbid: id });
	}
	const params = { message: item.facebook.message };
	attached.forEach((media, index) => (params[`attached_media[${index}]`] = JSON.stringify(media)));
	const { id } = await graph(env, `${page}/feed`, params);
	return id;
}

/**
 * Instagram: the square photos and the caption. One photo is a single post;
 * more is a carousel, whose photos are each made a container first. Returns
 * the published media id.
 */
async function postToInstagram(env, item) {
	const account = env.INSTAGRAM_ACCOUNT_ID;
	const { photos, caption } = item.instagram;
	const image = (photo, extra) => ({ image_url: photo.url, ...(photo.alt ? { alt_text: photo.alt } : {}), ...extra });

	let container;
	if (photos.length === 1) {
		({ id: container } = await graph(env, `${account}/media`, image(photos[0], { caption })));
	} else {
		const children = [];
		for (const photo of photos) {
			const { id } = await graph(env, `${account}/media`, image(photo, { is_carousel_item: 'true' }));
			children.push(id);
		}
		({ id: container } = await graph(env, `${account}/media`, {
			media_type: 'CAROUSEL',
			children: children.join(','),
			caption,
		}));
	}

	await waitUntilReady(env, container);
	const { id } = await graph(env, `${account}/media_publish`, { creation_id: container });
	return id;
}

async function waitUntilReady(env, container) {
	for (let check = 0; check < READY_CHECKS; check++) {
		const url = `${GRAPH}/${container}?fields=status_code,status&access_token=${encodeURIComponent(env.META_PAGE_TOKEN)}`;
		const { status_code: status, status: detail } = await reply(await fetch(url));
		if (status === 'FINISHED') return;
		if (status === 'ERROR' || status === 'EXPIRED') throw new Error(`Instagram could not prepare the photos: ${detail ?? status}`);
		await new Promise((resolve) => setTimeout(resolve, READY_WAIT_MS));
	}
	throw new Error('Instagram was still preparing the photos after a few minutes.');
}

/**
 * Email the alert address. Sent through Cloudflare Email Routing, which only
 * delivers to an address verified as a destination there, so ALERT_TO must be
 * one. If the email itself fails, the error is logged and thrown so the run
 * shows as failed in the dashboard.
 */
async function sendAlert(env, item, failures, givenUp) {
	if (!env.ALERT_EMAIL || !env.ALERT_TO || !env.ALERT_FROM) {
		throw new Error('A post failed and no alert email is configured. See workers/social-poster/README.md.');
	}
	const tokenProblem = failures.some(([, error]) => error.code === 190);
	const lines = [
		`The website tried to post "${item.title}" to the club's social media and it did not work.`,
		'',
		...failures.map(([where, error]) => `${where}: ${error.message}`),
		'',
		givenUp
			? `It has now failed ${MAX_ATTEMPTS} times, so it will not be tried again. Please post it by hand if it should still go out. The next post in the queue goes at the next posting time.`
			: 'It will be tried again at the next posting time (weekdays 6pm, weekends 10am). Anything that already went out will not be posted twice.',
		...(tokenProblem
			? ['', 'Facebook says the login the website uses has stopped working. Whoever looks after the website needs to renew it: see workers/social-poster/README.md, "Renewing the Page token".']
			: []),
		'',
		`The post on the website: ${item.url}`,
	];
	await sendEmail(env, `Social media post failed: ${plainSubject(item.title)}`, lines);
}

/**
 * Tell Kate a post is on the Facebook Page, so she can share it into the
 * members' Facebook group by hand: Meta's API cannot post to groups (April
 * 2024). Sent once per post, when Facebook accepts it, including when that is
 * a retry after Instagram went first. Asked for by Matthew, 23 December 2026.
 *
 * Switched off by setting SHARE_EMAIL to "false" in wrangler.jsonc; failure
 * alerts carry on regardless.
 *
 * A failure to send this is logged, never thrown: the post is already out and
 * recorded, and nothing should make it look as if the post failed.
 */
async function sendShareNudge(env, item, facebookPostId) {
	if (env.SHARE_EMAIL !== 'true' || !env.ALERT_EMAIL || !env.ALERT_TO || !env.ALERT_FROM) return;
	try {
		await sendEmail(env, `On Facebook now: ${plainSubject(item.title)}`, [
			`"${item.title}" is now on the club's Facebook Page:`,
			`https://www.facebook.com/${facebookPostId}`,
			'',
			'To put it in the members\' group too, open it, press Share and choose the group.',
			'',
			`The post on the website: ${item.url}`,
		]);
	} catch (error) {
		console.error(`Could not send the share email for "${item.title}": ${error.message}`);
	}
}

/** A plain-text email to ALERT_TO, from ALERT_FROM, replies to ALERT_REPLY_TO. */
async function sendEmail(env, subject, lines) {
	const raw = [
		`From: Chard Road Runners website <${env.ALERT_FROM}>`,
		`To: ${env.ALERT_TO}`,
		...(env.ALERT_REPLY_TO ? [`Reply-To: ${env.ALERT_REPLY_TO}`] : []),
		`Subject: ${subject}`,
		`Message-ID: <${crypto.randomUUID()}@${env.ALERT_FROM.split('@')[1]}>`,
		`Date: ${new Date().toUTCString()}`,
		'MIME-Version: 1.0',
		'Content-Type: text/plain; charset=utf-8',
		'Content-Transfer-Encoding: 8bit',
		'',
		lines.join('\r\n'),
	].join('\r\n');
	await env.ALERT_EMAIL.send(new EmailMessage(env.ALERT_FROM, env.ALERT_TO, raw));
}

/** Email subject lines are kept to plain ASCII, so curly quotes become
 * straight ones rather than vanishing. */
function plainSubject(text) {
	return text
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/[–—]/g, '-')
		.replace(/[^\x20-\x7E]/g, '');
}
