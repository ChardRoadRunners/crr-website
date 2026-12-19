/**
 * The queue for automatic Facebook and Instagram posts: /social.json.
 *
 * Every race report and club news post that is ticked, published and dated
 * on or after SOCIAL_START, oldest first, with the words for each platform
 * written out and the address of every photo. The posting Worker
 * (workers/social-poster/) reads this at each posting slot and posts the
 * first item it has not posted yet. It keeps its own record of what has gone,
 * so an item stays in this file for good and is never posted twice.
 *
 * Public, like the rest of the site: it holds nothing the posts themselves
 * don't. See docs/social-posting.md, and src/utils/social.ts for the rules.
 */
import type { APIRoute } from 'astro';
import { getCollection, getEntry } from 'astro:content';

import { isQueued, photoFiles, postPath, socialDate, socialText } from '../utils/social';

export const GET: APIRoute = async ({ site }) => {
	if (!site) throw new Error('social.json needs `site` set in astro.config.mjs, for the photo addresses.');

	const settings = await getEntry('pages', 'social');
	if (settings?.data.page !== 'social') throw new Error('src/content/pages/social.md is missing.');

	const posts = [...(await getCollection('race-reports', isQueued)), ...(await getCollection('news', isQueued))].sort(
		(a, b) => socialDate(a).valueOf() - socialDate(b).valueOf(),
	);

	const items = await Promise.all(
		posts.map(async (post) => {
			const photos = await photoFiles(post);
			const photo = (n: number, square: boolean) =>
				new URL(`/social/${post.collection}/${post.id}/${n}${square ? '-square' : ''}.jpg`, site).href;
			const text = await socialText(post, settings.data);
			return {
				// Never changes for a post, so it is what the Worker records.
				id: `${post.collection}/${post.id}`,
				url: new URL(postPath(post), site).href,
				title: post.data.title,
				date: socialDate(post).toISOString().slice(0, 10),
				facebook: {
					message: text.facebook,
					photos: photos.map((p, i) => ({ url: photo(i + 1, false), alt: p.alt })),
				},
				instagram: {
					caption: text.instagram,
					photos: photos.map((p, i) => ({ url: photo(i + 1, true), alt: p.alt })),
				},
			};
		}),
	);

	return new Response(JSON.stringify({ generated: new Date().toISOString(), items }, null, '\t'), {
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
	});
};
