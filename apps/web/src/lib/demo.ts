// made-up student for the "try it" mode, nothing here is real and nothing touches the server
import { diffSnapshots, schoolYearOf, type ChangeSet, type Snapshot, type SnapshotAssignment, type SnapshotCourse } from '@skylight/core';

const DAY = 86_400_000;
const WEIGHTS = [
	{ category: 'Major', weight: 60 },
	{ category: 'Minor', weight: 40 }
];

interface Spec {
	code: string;
	name: string;
	teacher: string;
	room: string;
	// typical score, majors land a bit lower than minors
	skill: number;
	minor: string[];
	major: string[];
}

const SPECS: Spec[] = [
	{ code: 'MAT4410', name: 'AP Calculus BC', teacher: 'Okafor, Dana', room: '214', skill: 97, minor: ['Chain Rule HW', 'Series Quiz', 'Limits HW', 'Integration Practice', 'Related Rates HW'], major: ['Unit 2 Exam', 'Unit 3 Test', 'FRQ Set'] },
	{ code: 'ENG3310', name: 'AP English Lang & Comp', teacher: 'Marsh, Robin', room: '112', skill: 95, minor: ['Rhetoric Quiz', 'Annotation Check', 'Reading Response', 'Vocab Quiz'], major: ['Synthesis Essay', 'Argument Essay', 'Timed Write'] },
	{ code: 'SCI4210', name: 'AP Physics 1', teacher: 'Lindqvist, Pat', room: '308', skill: 94, minor: ['Forces Quiz', 'Lab Report', 'Kinematics HW', 'Energy Practice'], major: ['Unit 2 Test', 'Lab Practical', 'Unit 3 Test'] },
	{ code: 'SOC4510', name: 'AP Psychology', teacher: 'Castellano, Jo', room: '126', skill: 97, minor: ['Memory Quiz', 'Chapter Notes', 'Case Study', 'Vocab Check'], major: ['Unit 2 Exam', 'Research Project', 'Unit 3 Exam'] },
	{ code: 'LAN3110', name: 'Spanish 3 H', teacher: 'Herrera, Luz', room: '405', skill: 96, minor: ['Preterite Test', 'Vocab Quiz', 'Listening Check', 'Workbook Pages'], major: ['Oral Exam', 'Unit 4 Test', 'Writing Project'] },
	{ code: 'CTE3310', name: 'Computer Science 2 H', teacher: 'Nakamura, Eli', room: '230', skill: 96, minor: ['Lab 4', 'Array Quiz', 'Code Review', 'Debug Challenge'], major: ['Project 2', 'Unit Test', 'Project 3'] },
	{ code: 'FIA2210', name: 'Orchestra', teacher: 'Bell, Morgan', room: 'Band Hall', skill: 99, minor: ['Playing Quiz', 'Practice Log', 'Scale Check'], major: ['Concert', 'Chair Audition'] }
];

// small seeded rng so the demo looks the same every time
function rng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);
const isWeekday = (t: number): boolean => ![0, 6].includes(new Date(t).getUTCDay());

function assignments(spec: Spec, ci: number, from: number, to: number, tag: string): SnapshotAssignment[] {
	const r = rng(ci * 977 + tag.charCodeAt(2));
	const out: SnapshotAssignment[] = [];
	let n = 0;
	for (let t = from; t <= to; t += DAY) {
		if (!isWeekday(t) || r() > 0.42) continue;
		const major = r() < 0.28;
		const possible = major ? 100 : [10, 20, 25, 50][Math.floor(r() * 4)]!;
		const pct = Math.min(100, Math.max(55, spec.skill + (r() - 0.5) * (major ? 8 : 6) + (major ? -1 : 1)));
		const names = major ? spec.major : spec.minor;
		out.push({
			id: `${spec.code}-${tag}-${++n}`,
			name: names[Math.floor(r() * names.length)]!,
			category: major ? 'Major' : 'Minor',
			earned: Math.round((pct / 100) * possible * 2) / 2,
			possible,
			dueDate: iso(t)
		});
	}
	return out;
}

function pctOf(items: readonly SnapshotAssignment[]): number | null {
	let tot = 0;
	let w = 0;
	for (const { category, weight } of WEIGHTS) {
		const mine = items.filter((a) => a.category === category && a.earned != null && a.possible);
		const poss = mine.reduce((s, a) => s + a.possible!, 0);
		if (!poss) continue;
		tot += (mine.reduce((s, a) => s + a.earned!, 0) / poss) * weight;
		w += weight;
	}
	return w ? Math.round((tot / w) * 10_000) / 100 : null;
}

function course(spec: Spec, ci: number, now: number): SnapshotCourse {
	const nw1 = assignments(spec, ci, now - 63 * DAY, now - 15 * DAY, 'a');
	const nw2 = assignments(spec, ci, now - 14 * DAY, now - 1 * DAY, 'b');
	const mk = (period: string, items: SnapshotAssignment[]) => ({
		period,
		term: period,
		termStart: null,
		termEnd: null,
		skywardPercent: pctOf(items),
		assignments: items,
		weights: WEIGHTS,
		parseRev: 99
	});
	const p1 = mk('NW1', nw1);
	const p2 = mk('NW2', nw2);
	return {
		id: spec.code,
		code: spec.code,
		name: spec.name,
		teacher: spec.teacher,
		schedule: String(ci + 1),
		missingAssignments: 0,
		grid: {
			NW1: { raw: String(p1.skywardPercent ?? ''), percent: p1.skywardPercent },
			NW2: { raw: String(p2.skywardPercent ?? ''), percent: p2.skywardPercent }
		},
		periods: { NW1: p1, NW2: p2 }
	};
}

// last year's finals so the gpa has something to build on
const HISTORY_GRADES = [97, 95, 98, 96, 96, 94, 99, 97];

export function demoSnapshot(now = Date.now()): Snapshot {
	const year = schoolYearOf(iso(now)) ?? '2026-2027';
	const prev = `${Number(year.slice(0, 4)) - 1}-${year.slice(0, 4)}`;
	const days = ['M', 'T', 'W', 'R', 'F'];
	const periods = SPECS.map((_, i) => String(i + 1));
	const marks = (d: number, code: string, type: string, reason: string | null) => ({
		id: `d${d}`,
		date: iso(now - d * DAY),
		weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(now - d * DAY).getUTCDay()]!,
		marks: [{ period: '3', code, type, reason }]
	});
	return {
		version: 3,
		fetchedAt: new Date(now).toISOString(),
		districtId: 'plano',
		gridPeriods: ['NW1', 'NW2', 'NW3', 'NW4'],
		courses: SPECS.map((s, i) => course(s, i, now)),
		attendance: {
			days: [marks(22, 'TDY', 'Tardy', 'Traffic'), marks(9, 'ADN', 'Absent', 'Doctor visit')],
			totals: { daysAbsent: 1, daysExcused: 1, daysUnexcused: 0, daysOther: 0, tardies: 1 },
			legend: { types: { TDY: 'Tardy', ADN: 'Absent' }, reasons: { Traffic: 'Traffic', 'Doctor visit': 'Doctor visit' } }
		},
		schedule: {
			days,
			periods,
			entries: days.flatMap((day) =>
				SPECS.map((s, i) => ({
					day,
					period: String(i + 1),
					course: s.name.toUpperCase(),
					section: `${s.code}.${i + 1}`,
					teacher: s.teacher,
					room: s.room,
					term: 'Full year',
					startDate: null,
					endDate: null,
					adjusted: false
				}))
			)
		},
		academicHistory: {
			terms: [
				{
					schoolYear: prev,
					school: 'Plano West Senior High',
					periods: ['S1', 'S2', 'FIN'],
					courses: ['AP Human Geography', 'Algebra 2 H', 'English 1 H', 'Biology H'].map((name, i) => ({
						name,
						length: 'Full year',
						studentSectionId: `h${i}`,
						grades: { S1: HISTORY_GRADES[i]!, S2: HISTORY_GRADES[i + 4]!, FIN: HISTORY_GRADES[i]! }
					}))
				}
			]
		},
		gradeLevel: 10,
		profile: { firstName: 'Chad', lastName: '', photo: '/demo/chad.jpg' }
	};
}

// a few past syncs for the activity page, each one built by diffing the demo against a trimmed copy of itself
export function demoActivity(snap: Snapshot): ChangeSet[] {
	const out: ChangeSet[] = [];
	const now = Date.parse(snap.fetchedAt);
	const picks = [
		[0, 2, 0],
		[1, 5, 0],
		[3, 8, 0],
		[0, 14, 1],
		[2, 20, 0],
		[4, 27, 0]
	] as const;
	for (const [ci, ago, skip] of picks) {
		const c = snap.courses[ci]!;
		const p = c.periods.NW2 ?? c.periods.NW1!;
		const latest = [...p.assignments].reverse().filter((a) => a.earned != null)[skip];
		if (!latest) continue;
		const trimmed: Snapshot = {
			...snap,
			courses: snap.courses.map((x) =>
				x.id !== c.id ? x : { ...x, periods: { ...x.periods, [p.period]: { ...p, assignments: p.assignments.filter((a) => a.id !== latest.id) } } }
			)
		};
		const set = diffSnapshots(trimmed, snap);
		if (set) out.push({ ...set, at: new Date(now - ago * DAY - ci * 3_600_000).toISOString() });
	}
	return out;
}
