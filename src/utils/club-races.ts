/**
 * Club races where everyone starts together (the mile, 1500m and 3k), read
 * from the CRR Handicap sheet's Race history tab at build time.
 *
 * The sheet's timing page saves them there, and it decides positions and
 * winners. As with the handicap, nothing is judged here. A race decided on age
 * grade has no winners marked, and shows as a finishing order.
 *
 * COLUMNS ARE FOUND BY NAME, never by position. Every failure throws: a
 * results table with the wrong winner is wrong about a named member of the
 * club on a public page.
 */
import { CLUB_RACES_CSV_URL } from '../consts.ts';
import { formatDate } from './date.ts';
import { fetchSheetCsv } from './sheet.ts';

export interface RaceFinisher {
	/** Finishing position, or null if they started and no finish was recorded. */
	position: number | null;
	name: string;
	/** 'M', 'F', or '' when the sheet does not say. Only used to label winners. */
	sex: 'M' | 'F' | '';
	/** As the sheet shows it, e.g. "4:45". */
	time: string | null;
	winner: boolean;
}

export interface ClubRace {
	/** For the address: "2026-12-27-mile". */
	slug: string;
	/** YYYY-MM-DD. */
	dateIso: string;
	/** Midnight UTC on that day, for FormattedDate. */
	date: Date;
	/** "Mile", as the sheet has it. */
	distance: string;
	/** What to call it: its name from results.md, or else its distance. */
	name: string;
	/** Placed finishers in order, then anyone without a position, A–Z. */
	finishers: RaceFinisher[];
	/** Both null for a race decided on age grade. */
	womensWinner: RaceFinisher | null;
	mensWinner: RaceFinisher | null;
}

export interface ClubRaces {
	/** Newest first. */
	races: ClubRace[];
	readAt: Date;
}

/** Names given to races in results.md, because the sheet only knows distances. */
export type RaceName = { date: Date; distance: string; name: string };

const HEADERS = {
	date: 'Date',
	distance: 'Distance',
	name: 'Runner',
	sex: 'M or F',
	time: 'Time',
	position: 'Position',
	winner: 'Winner',
} as const;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const tidy = (value: string) => value.replace(/\s+/g, ' ').trim();
const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** "27 Dec 2026", as the sheet shows it, or "2026-12-27", to the latter. Null for anything else. */
export function sheetDateToIso(text: string): string | null {
	const words = /^(\d{1,2}) ([a-z]{3})[a-z]* (\d{4})$/i.exec(tidy(text));
	const iso = words
		? `${words[3]}-${String(MONTHS.indexOf(words[2].toLowerCase()) + 1).padStart(2, '0')}-${words[1].padStart(2, '0')}`
		: tidy(text);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
	const date = new Date(`${iso}T00:00:00Z`);
	// "31 Feb" rolls over rather than failing, so check it came back the same.
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

export function parseClubRaces(rows: string[][], names: RaceName[] = [], readAt = new Date()): ClubRaces {
	const sheet = 'The Race history tab of the CRR Handicap sheet';
	const header = (rows[0] ?? []).map(tidy);
	const column = {} as Record<keyof typeof HEADERS, number>;
	for (const [key, wanted] of Object.entries(HEADERS) as [keyof typeof HEADERS, string][]) {
		column[key] = header.findIndex((cell) => cell.toLowerCase() === wanted.toLowerCase());
		if (column[key] === -1) {
			throw new Error(
				`${sheet} has no "${wanted}" column. Its first row reads: ${header.slice(0, 11).join(', ')}. ` +
					'If a heading was renamed, put it back; if that looks like a different tab, the wrong tab got published.',
			);
		}
	}

	const bySlug = new Map<string, { dateIso: string; distance: string; finishers: RaceFinisher[] }>();
	for (const row of rows.slice(1)) {
		const cell = (key: keyof typeof HEADERS) => tidy(row[column[key]] ?? '');
		const name = cell('name');
		if (name === '') continue;

		const dateIso = sheetDateToIso(cell('date'));
		if (dateIso === null) {
			throw new Error(`${sheet} has "${cell('date')}" as the date for ${name}. It should look like 27 Dec 2026.`);
		}
		const distance = cell('distance');
		if (distance === '') throw new Error(`${sheet} has no distance for ${name} on ${dateIso}.`);

		const positionText = cell('position');
		const position = positionText === '' ? null : Number(positionText);
		if (position !== null && (!Number.isInteger(position) || position < 1)) {
			throw new Error(`${sheet} has "${positionText}" as ${name}'s position on ${dateIso}. A position is a whole number from 1, or blank.`);
		}

		const sexText = cell('sex').toUpperCase();
		const sex = sexText === 'M' || sexText === 'F' ? sexText : '';
		const slug = `${dateIso}-${slugify(distance)}`;
		const race = bySlug.get(slug) ?? { dateIso, distance, finishers: [] };
		race.finishers.push({ position, name, sex, time: cell('time') || null, winner: cell('winner').toUpperCase() === 'TRUE' });
		bySlug.set(slug, race);
	}

	const used = new Set<RaceName>();
	const races = [...bySlug.entries()].map(([slug, { dateIso, distance, finishers }]): ClubRace => {
		const where = `the ${distance} on ${dateIso}`;

		const holders = new Map<number, string>();
		for (const f of finishers) {
			if (f.position === null) continue;
			const other = holders.get(f.position);
			if (other) throw new Error(`${sheet} has ${other} and ${f.name} both in position ${f.position} in ${where}. Fix the Position column.`);
			holders.set(f.position, f.name);
		}

		const unlabelled = finishers.find((f) => f.winner && f.sex === '');
		if (unlabelled) throw new Error(`${sheet} has ${unlabelled.name} as a winner of ${where} with no M or F. Fill in the M or F column.`);
		const winnerOf = (sex: 'M' | 'F') => {
			const winners = finishers.filter((f) => f.winner && f.sex === sex);
			if (winners.length > 1) {
				throw new Error(
					`${sheet} has ${winners.map((w) => w.name).join(' and ')} both marked as the ${sex === 'F' ? "women's" : "men's"} winner of ${where}. Fix the Winner column.`,
				);
			}
			return winners[0] ?? null;
		};

		const named = names.find((n) => n.date.toISOString().slice(0, 10) === dateIso && slugify(n.distance) === slugify(distance));
		if (named) used.add(named);

		return {
			slug,
			dateIso,
			date: new Date(`${dateIso}T00:00:00Z`),
			distance,
			name: named?.name ?? distance,
			finishers: finishers.sort((a, b) =>
				a.position !== null && b.position !== null
					? a.position - b.position
					: a.position !== null ? -1 : b.position !== null ? 1 : a.name.localeCompare(b.name, 'en-GB'),
			),
			womensWinner: winnerOf('F'),
			mensWinner: winnerOf('M'),
		};
	});

	// A name for a race that is not there is a typo, and would silently do nothing.
	const stray = names.find((n) => !used.has(n));
	if (stray) {
		throw new Error(
			`results.md names a race "${stray.name}" (${stray.distance}, ${stray.date.toISOString().slice(0, 10)}), but the Race history tab has no such race. Check its date and distance.`,
		);
	}

	races.sort((a, b) => b.slug.localeCompare(a.slug));
	return { races, readAt };
}

/** Fills {race}, {date} and {count} in a line of content about one race. */
export const fillRace = (line: string, race: ClubRace): string =>
	line
		.replaceAll('{race}', race.name)
		.replaceAll('{date}', formatDate(race.date))
		.replaceAll('{count}', String(race.finishers.length));

export const raceHref = (race: ClubRace) => `/results/races/${race.slug}/`;

/** The club races, or null while the tab has not been published. Any other failure throws. */
export async function getClubRaces(names: RaceName[]): Promise<ClubRaces | null> {
	if (CLUB_RACES_CSV_URL === '') return null;
	return parseClubRaces(await fetchSheetCsv(CLUB_RACES_CSV_URL, 'club races'), names);
}
