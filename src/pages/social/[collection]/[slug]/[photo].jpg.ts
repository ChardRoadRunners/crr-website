/**
 * JPEG copies of a queued post's photos, for the posting Worker:
 * /social/<collection>/<post>/<n>.jpg for Facebook, at the photo's own shape,
 * and /social/<collection>/<post>/<n>-square.jpg for Instagram, fitted whole
 * inside a square with club purple bands. Numbered from 1, hero first.
 *
 * JPEG because Instagram takes nothing else, and the site's own copies are
 * WebP. Only made for posts in /social.json, so the archive adds nothing to
 * the build. The work is in src/utils/social.ts.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection } from 'astro:content';

import { isQueued, photoFiles, photoJpeg } from '../../../../utils/social';

export const getStaticPaths = (async () => {
	const posts = [...(await getCollection('race-reports', isQueued)), ...(await getCollection('news', isQueued))];
	const paths = [];
	for (const post of posts) {
		const photos = await photoFiles(post);
		for (const [index, { file }] of photos.entries()) {
			for (const square of [false, true]) {
				paths.push({
					params: { collection: post.collection, slug: post.id, photo: `${index + 1}${square ? '-square' : ''}` },
					props: { file, square },
				});
			}
		}
	}
	return paths;
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ file: string; square: boolean }> = async ({ props }) =>
	new Response(new Uint8Array(await photoJpeg(props.file, props.square)), { headers: { 'Content-Type': 'image/jpeg' } });
