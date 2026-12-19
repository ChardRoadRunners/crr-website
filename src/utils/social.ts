/**
 * Automatic Facebook and Instagram posts: everything the build works out.
 *
 * A webmaster ticks "Post to Facebook and Instagram" on a race report or club
 * news post. The build lists every ticked, published post in /social.json,
 * with the words already written for each platform and the addresses of JPEG
 * copies of its photos. A separate Worker, workers/social-poster/, reads that
 * file at each posting slot and posts the next item. The Worker only posts;
 * every decision about what a post says is made here, at build time, where it
 * can be checked before anything goes out.
 *
 * Plan and Kate's answers: docs/social-posting.md.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import type { CollectionEntry } from 'astro:content';
import sharp from 'sharp';
import { parse } from 'yaml';

import { SOCIAL_START } from '../consts';
import { renderMarkdown } from './markdown';
import { getEarliestRaceDate } from './race-reports';

export type SocialPost = CollectionEntry<'race-reports'> | CollectionEntry<'news'>;
export type SocialCollection = SocialPost['collection'];

/** Instagram takes at most 20 in a carousel; ten keeps one post inside the
 * Worker's limit on outgoing requests per run (see the Worker's README). */
export const MAX_PHOTOS = 10;

/** Instagram's caption limit, hashtags included. */
export const INSTAGRAM_CAPTION_LIMIT = 2200;

/** The square Instagram copy. 1080 is the width Instagram shows. */
const SQUARE = 1080;
/** The Facebook copy keeps its own shape, no longer than this on its long side. */
const FACEBOOK_LONG_SIDE = 2048;
/** Club purple (PMS 4147), filling the bands either side of a photo that is
 * not square. Decided with Kate, 3 December 2026. */
const BAND = '#262141';

/** The day the post is about, for ordering and for the start-date guard.
 * A race report counts from when it was written if that is set, otherwise
 * from its last race; a news post from the day it went up. */
export function socialDate(post: SocialPost): Date {
	if (post.collection === 'news') return post.data.posted;
	const { races, posted } = post.data;
	const latestRace = races.reduce((latest, race) => (race.raceDate > latest ? race.raceDate : latest), getEarliestRaceDate(races));
	return posted ?? latestRace;
}

/**
 * Whether a post goes in the queue.
 *
 * Ticked, not a draft, and dated on or after SOCIAL_START. The date guard is
 * belt and braces: posts from before the tick box existed have no `social`
 * key and count as unticked already, but if somebody opens an old report in
 * the CMS and saves it, the box could arrive ticked by default, and the
 * archive must never flood the Page.
 */
export function isQueued(post: SocialPost): boolean {
	return post.data.social && !post.data.draft && socialDate(post) >= SOCIAL_START;
}

/** The path a post lives at on the site, without the domain. */
export function postPath(post: SocialPost): string {
	return `/${post.collection}/${post.id}/`;
}

/**
 * The original photo files, hero first then the gallery, in the order the
 * post shows them, with each one's description. At most MAX_PHOTOS.
 *
 * Read from the post's own frontmatter, as the share card does, because
 * Astro's image objects only expose the file path through an internal
 * property.
 */
export async function photoFiles(post: SocialPost): Promise<{ file: string; alt: string }[]> {
	if (!post.filePath) throw new Error(`Post "${post.id}" has no file path to read its photos from.`);
	const markdown = join(process.cwd(), post.filePath);
	const frontmatter = (await readFile(markdown, 'utf8')).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
	const data = (parse(frontmatter) ?? {}) as {
		heroImage?: string;
		heroImageAlt?: string;
		images?: { src: string; alt?: string }[];
	};
	const photos: { file: string; alt: string }[] = [];
	if (data.heroImage) photos.push({ file: resolve(dirname(markdown), data.heroImage), alt: data.heroImageAlt ?? '' });
	for (const image of data.images ?? []) {
		const file = resolve(dirname(markdown), image.src);
		if (!photos.some((photo) => photo.file === file)) photos.push({ file, alt: image.alt ?? '' });
	}
	return photos.slice(0, MAX_PHOTOS);
}

/**
 * One photo as a JPEG. Instagram accepts nothing else, and the site's own
 * copies are WebP.
 *
 * `square` is the Instagram copy: the whole photo fitted inside a square,
 * club purple filling the gaps, never cropped. The build cannot see faces, so
 * cropping would cut people out of group photos. Instagram cuts every photo in
 * a carousel to the first one's shape, which is why they are all made square.
 * The Facebook copy keeps the photo's own shape.
 */
export async function photoJpeg(file: string, square: boolean): Promise<Uint8Array> {
	// rotate() with no angle follows the phone's own orientation flag first.
	const image = sharp(file).rotate();
	const resized = square
		? image.resize(SQUARE, SQUARE, { fit: 'contain', background: BAND })
		: image.resize(FACEBOOK_LONG_SIDE, FACEBOOK_LONG_SIDE, { fit: 'inside', withoutEnlargement: true });
	return new Uint8Array(await resized.flatten({ background: BAND }).jpeg({ quality: 85, mozjpeg: true }).toBuffer());
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * Markdown as plain text, for a platform that shows no formatting.
 *
 * Rendered to HTML with the site's own Markdown processor first, so the words
 * are exactly the words on the page, then the tags are taken off. Paragraphs
 * stay paragraphs, list items get a bullet, links keep their words, and photos
 * in the body are dropped (they go with the post as photos, or not at all).
 * Nothing is reworded: members' writing goes out as they wrote it.
 */
export async function plainText(markdown: string): Promise<string> {
	const html = await renderMarkdown(markdown);
	return html
		.replace(/<img[^>]*>/gi, '')
		.replace(/<li[^>]*>/gi, '• ')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|h[1-6]|li|blockquote|tr)>/gi, '\n')
		.replace(/<\/(ul|ol|table)>/gi, '\n\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
			if (code[0] === '#') {
				const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
				return Number.isFinite(point) ? String.fromCodePoint(point) : whole;
			}
			return ENTITIES[code.toLowerCase()] ?? whole;
		})
		.split('\n')
		.map((line) => line.trim())
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		// One bullet to a line, not a blank line between each.
		.replace(/(• [^\n]*)\n\n(?=• )/g, '$1\n')
		.trim();
}

/**
 * Cut text to fit `limit` characters, at the end of a sentence.
 *
 * Kate's rule (18 November 2026): a report too long for Instagram is cut with
 * a line pointing to the website. Members' words are cut, never reworded, so
 * the cut falls after a full stop, question or exclamation mark (and any
 * closing quote), failing that at a paragraph break, failing that at a space.
 * Counted in code points, as Instagram counts, so an emoji is one.
 */
export function cutAtSentence(text: string, limit: number): string {
	const chars = Array.from(text);
	if (chars.length <= limit) return text;
	const head = chars.slice(0, limit).join('');
	const sentence = [...head.matchAll(/[.!?…]['"’”)]*(?=\s)/g)].pop();
	if (sentence && sentence.index! > limit / 2) return head.slice(0, sentence.index! + sentence[0].length).trim();
	const paragraph = head.lastIndexOf('\n\n');
	if (paragraph > limit / 2) return head.slice(0, paragraph).trim();
	const space = head.lastIndexOf(' ');
	return (space > 0 ? head.slice(0, space) : head).trim();
}

const length = (text: string) => Array.from(text).length;

export interface SocialWords {
	/** Instagram hashtags, on one line. */
	hashtags: string;
	/** Added where a race report is cut for Instagram. */
	reportCutLine: string;
	/** Added where a club news post is cut for Instagram. */
	newsCutLine: string;
}

/**
 * The words for each platform.
 *
 * Facebook: the title, then the whole text, never cut. No hashtags and no
 * link (Kate, 18 November: a real post, not a link post).
 *
 * Instagram: the title and the text, cut if it has to be with the cut line,
 * then the hashtags, all inside 2,200 characters.
 *
 * The text is the post's social caption if it has one, otherwise the post
 * itself.
 */
export async function socialText(post: SocialPost, words: SocialWords): Promise<{ facebook: string; instagram: string }> {
	const caption = post.data.socialCaption?.trim();
	const text = caption || (await plainText(post.body ?? ''));
	const full = [post.data.title, text].filter(Boolean).join('\n\n');

	const tags = words.hashtags.trim();
	const tail = tags ? `\n\n${tags}` : '';
	let instagram = full + tail;
	if (length(instagram) > INSTAGRAM_CAPTION_LIMIT) {
		const cutLine = post.collection === 'news' ? words.newsCutLine : words.reportCutLine;
		const room = INSTAGRAM_CAPTION_LIMIT - length(`\n\n${cutLine}${tail}`);
		instagram = `${cutAtSentence(full, room)}\n\n${cutLine}${tail}`;
	}
	return { facebook: full, instagram };
}
