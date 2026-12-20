// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { ChangeEvent, ChangeSet, ItemChange } from './diff.js';

// always the one class's grade, never a cumulative average (no "Ovr", no term codes leading a sentence)
const pct = (n: number | null | undefined, dp = 1) => (n == null ? '–' : `${n.toFixed(dp)}%`);

export function prettyCourse(name: string): string {
	return name
		.toLowerCase()
		.replace(/\b([a-z])/g, (m) => m.toUpperCase())
		.replace(/\b(Ap|Apgt|Ii|Iii|Iv|Bc|Ab|Pe)\b/g, (m) => m.toUpperCase());
}

export function fmtDelta(before: number | null, after: number | null): string {
	if (before == null || after == null) return '';
	const d = after - before;
	if (Math.abs(d) < 0.005) return 'no change';
	return `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}`;
}

type GradeEvent = Extract<ChangeEvent, { type: 'grade' }>;

const score = (earned: number, possible: number) => (possible === 100 ? String(earned) : `${earned}/${possible}`);

function classGrade(e: GradeEvent): { before: number | null; after: number | null } {
	if (e.finalBefore != null || e.finalAfter != null) return { before: e.finalBefore, after: e.finalAfter };
	return { before: e.before, after: e.after };
}

const MANY: Record<ItemChange['kind'], string> = {
	new: 'new grades',
	updated: 'grades updated',
	removed: 'grades removed',
	ungraded: 'grades no longer graded'
};

function whatHappened(e: GradeEvent): string {
	const [first] = e.items;
	if (e.items.length === 1 && first) {
		if (first.kind === 'removed') return `${first.name} removed`;
		if (first.kind === 'ungraded') return `${first.name} no longer graded`;
		return first.previous
			? `${first.name} re-scored ${score(first.previous.earned, first.previous.possible)} → ${score(first.earned, first.possible)}`
			: `${score(first.earned, first.possible)} on ${first.name}`;
	}
	const n = e.items.length;
	const kind = first?.kind ?? 'new';
	if (!e.items.every((i) => i.kind === kind)) return `${n} grade changes`;
	return `${n} ${MANY[kind]}`;
}

function missingLine(before: number, after: number): string {
	return `${after} missing assignment${after === 1 ? '' : 's'}, was ${before}`;
}

function scheduleLine(added: string[], removed: string[]): string {
	return [...added.map((a) => `Added ${a}`), ...removed.map((r) => `Dropped ${r}`)].join(', ');
}

const markLine = (period: string, code: string) => `Period ${period}: ${code}`;

type ExamEvent = Extract<ChangeEvent, { type: 'exam' }>;

const examName = (e: ExamEvent) => `Semester ${e.period.slice(2)} exam`;
const examScore = (n: number) => String(Math.round(n * 10) / 10);
const examLine = (e: ExamEvent) => `${examScore(e.after)} on ${examName(e)}`;

type MessageEvent = Extract<ChangeEvent, { type: 'message' }>;

const messageTitle = (e: MessageEvent) =>
	e.messages.length === 1 ? `Message from ${e.messages[0]!.from}` : `${e.messages.length} new messages`;

function messageBody(e: MessageEvent): string {
	if (e.messages.length === 1) return e.messages[0]!.subject;
	const lines = e.messages.slice(0, 3).map((m) => `${m.from}: ${m.subject}`);
	const more = e.messages.length - lines.length;
	return [...lines, ...(more > 0 ? [`+${more} more`] : [])].join(' · ');
}

function messageLine(e: MessageEvent): string {
	if (e.messages.length === 1) return e.messages[0]!.subject;
	return [...new Set(e.messages.map((m) => m.from))].slice(0, 3).join(', ');
}

export function describeEvent(e: ChangeEvent): { title: string; body: string } {
	switch (e.type) {
		case 'grade': {
			const { before, after } = classGrade(e);
			const grade =
				before != null && after != null
					? `Class grade ${pct(before)} → ${pct(after)} (${fmtDelta(before, after)})`
					: after != null
						? `Class grade now ${pct(after)}`
						: '';
			return {
				title: prettyCourse(e.course),
				body: [whatHappened(e), grade].filter(Boolean).join(' · ')
			};
		}
		case 'attendance':
			return {
				title: e.days.length === 1 ? 'New attendance entry' : `${e.days.length} new attendance entries`,
				body: e.days
					.map((d) => {
						const marks = d.marks.map((m) => markLine(m.period, m.code)).join(', ');
						return `${d.weekday || d.date}, ${marks || 'nothing recorded yet'}`;
					})
					.join(' · ')
			};
		case 'exam': {
			const was = e.before == null ? '' : `, was ${examScore(e.before)}`;
			const sem =
				e.semBefore != null && e.semAfter != null && Math.abs(e.semAfter - e.semBefore) >= 0.005
					? `Semester grade ${pct(e.semBefore)} → ${pct(e.semAfter)}`
					: e.semAfter != null
						? `Semester grade ${pct(e.semAfter)}`
						: '';
			return { title: prettyCourse(e.course), body: [`${examLine(e)}${was}`, sem].filter(Boolean).join(' · ') };
		}
		case 'missing':
			return { title: prettyCourse(e.course), body: missingLine(e.before, e.after) };
		case 'message':
			return { title: messageTitle(e), body: messageBody(e) };
		case 'schedule':
			return { title: 'Schedule changed', body: scheduleLine(e.added, e.removed) };
	}
}

export function summarize(set: ChangeSet): { title: string; body: string } {
	if (set.events.length === 1) return describeEvent(set.events[0]!);
	const lines = set.events.slice(0, 3).map((e) => {
		const b = briefEvent(e);
		return b.line ? `${b.title}: ${b.line}` : b.title;
	});
	const more = set.events.length - lines.length;
	return {
		title: `${set.events.length} updates in Skylight`,
		body: lines.join('\n') + (more > 0 ? `\n+${more} more` : '')
	};
}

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
		case 'exam':
			return {
				title: prettyCourse(e.course),
				line: examLine(e),
				before: e.semBefore,
				after: e.semAfter,
				delta: e.semBefore != null && e.semAfter != null ? e.semAfter - e.semBefore : null,
				kind: 'exam'
			};
		case 'missing':
			return {
				title: prettyCourse(e.course),
				line: missingLine(e.before, e.after),
				before: null,
				after: null,
				delta: null,
				kind: 'missing'
			};
		case 'message':
			return {
				title: messageTitle(e),
				line: messageLine(e),
				before: null,
				after: null,
				delta: null,
				kind: 'message'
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
