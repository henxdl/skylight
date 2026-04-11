import type { ChangeEvent, ChangeSet } from './diff.js';


export function prettyCourse(name: string): string {
	return name
		.toLowerCase()
		.replace(/\b([a-z])/g, (m) => m.toUpperCase())
		.replace(/\b(Ap|Apgt|Ii|Iii|Iv|Bc|Ab|Pe)\b/g, (m) => m.toUpperCase());
}


type GradeEvent = Extract<ChangeEvent, { type: 'grade' }>;

const score = (earned: number, possible: number) => (possible === 100 ? String(earned) : `${earned}/${possible}`);

function classGrade(e: GradeEvent): { before: number | null; after: number | null } {
	if (e.finalBefore != null || e.finalAfter != null) return { before: e.finalBefore, after: e.finalAfter };
	return { before: e.before, after: e.after };
}

function whatHappened(e: GradeEvent): string {
	const [first] = e.items;
	if (e.items.length === 1 && first) {
		return first.previous
			? `${first.name} re-scored ${score(first.previous.earned, first.previous.possible)} → ${score(first.earned, first.possible)}`
			: `${score(first.earned, first.possible)} on ${first.name}`;
	}
	return e.items.every((i) => i.kind === 'updated') ? `${e.items.length} grades updated` : `${e.items.length} new grades`;
}

function missingLine(before: number, after: number): string {
	return `${after} missing assignment${after === 1 ? '' : 's'}, was ${before}`;
}

function scheduleLine(added: string[], removed: string[]): string {
	return [...added.map((a) => `Added ${a}`), ...removed.map((r) => `Dropped ${r}`)].join(', ');
}

const markLine = (period: string, code: string) => `Period ${period}: ${code}`;



// split so a feed row can render title/line/numbers separately (arrow, delta chip, colour)
export interface Brief {
	title: string;
	line: string;
	before: number | null;
	after: number | null;
	delta: number | null;
	kind: ChangeEvent['type'];
}

export function briefEvent(e: ChangeEvent): Brief {
	switch (e.type) {
		case 'grade': {
			const { before, after } = classGrade(e);
			return {
				title: prettyCourse(e.course),
				line: whatHappened(e),
				before,
				after,
				delta: before != null && after != null ? after - before : null,
				kind: 'grade'
			};
		}
		case 'attendance': {
			const marks = e.days.flatMap((d) => d.marks.map((m) => markLine(m.period, m.code)));
			return {
				title: 'Attendance',
				line: marks.length ? marks.join(', ') : 'New entry',
				before: null,
				after: null,
				delta: null,
				kind: 'attendance'
			};
		}
		case 'missing':
			return {
				title: prettyCourse(e.course),
				line: missingLine(e.before, e.after),
				before: null,
				after: null,
				delta: null,
				kind: 'missing'
			};
		case 'schedule':
			return {
				title: 'Schedule',
				line: scheduleLine(e.added, e.removed),
				before: null,
				after: null,
				delta: null,
				kind: 'schedule'
			};
	}
}
