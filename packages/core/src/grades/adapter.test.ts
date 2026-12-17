// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { GradeBucketDetail } from '../skyward/grade-bucket-detail.js';
import { parseBucketAssignments } from '../skyward/parse/grade-bucket.js';
import { bucketIds, bucketToEngine } from './adapter.js';
import { computeTermGrade } from './calc.js';
import { gradeHistory } from './history.js';
import { applyWhatIf, neededScore } from './whatif.js';

const G = 'detailsPanel_SegmentedGradeBucketAssignments';
const tr = (n: number, cls: string, cells: string[], link = '') =>
	`<tr id="${G}_unlockedRow${n}" class="${cls}"><td><div></div></td><td>${link}${cells[0]}</td>` +
	cells
		.slice(1)
		.map((c) => `<td>${c}</td>`)
		.join('') +
	'</tr>';
const cat = (n: number, name: string) => tr(n, 'segmentedBrowseParentRow0', [name, '', '', '', '']);
// unlinked rows have no data-assignment-id, so they fall back to category:name:due
const row = (n: number, name: string, due: string, earned: number, id?: string) =>
	tr(
		n,
		'browseRow',
		[name, due, `${earned}.00%`, `${earned}.00 / 100.00`, '1'],
		id ? `<a data-assignment-id="${id}"></a>` : ''
	);

const detail = (rows: string): GradeBucketDetail => ({
	header: {} as GradeBucketDetail['header'],
	categories: parseBucketAssignments(`<table>${rows}</table>`),
	weights: null,
	detailsComplete: true
});

describe('bucketToEngine', () => {
	it('numbers repeated unlinked rows so a what-if delete only takes one', () => {
		const { items } = bucketToEngine(
			detail(
				cat(0, 'Minor Grades') +
					row(1, 'Warmup', '10/14/2026', 100) +
					row(2, 'Warmup', '10/14/2026', 0)
			)
		);
		expect(items.map((i) => i.id)).toEqual([
			'Minor Grades:Warmup:2026-10-14',
			'Minor Grades:Warmup:2026-10-14:2'
		]);
		expect(
			applyWhatIf(items, { deleted: ['Minor Grades:Warmup:2026-10-14'] }).map((i) => i.earned)
		).toEqual([0]);
	});

	it('keeps linked ids as they are and leaves a lone unlinked row unnumbered', () => {
		const { items } = bucketToEngine(
			detail(
				cat(0, 'Minor Grades') +
					row(1, 'Quiz', '10/14/2026', 90, '41') +
					row(2, 'Notebook check', '', 100)
			)
		);
		expect(items.map((i) => i.id)).toEqual(['41', 'Minor Grades:Notebook check:']);
	});

	it('drops assignment rows that come before the first category row', () => {
		const { items } = bucketToEngine(
			detail(row(0, 'Orphan', '10/01/2026', 90) + cat(1, 'Major Grades'))
		);
		expect(items).toEqual([]);
	});
});

describe('a dropped score', () => {
	const d = detail(cat(0, 'Minor Grades') + row(1, 'Quiz 1', '10/01/2026', 90, '1') + row(2, 'Quiz 2', '10/02/2026', 40, '2'));
	const q2 = d.categories[0]!.assignments[1]!;
	q2.noCount = q2.dropped = true;
	const { items } = bucketToEngine(d);

	it('stays apart from a plain No Count in the data', () => {
		expect(items[1]).toMatchObject({ noCount: true, dropped: true, earned: 40 });
		expect(items[0]!.dropped).toBeUndefined();
	});

	it('counts nowhere: grade, history, what-if and what you need', () => {
		expect(computeTermGrade(items, null).percent).toBe(90);
		expect(gradeHistory(items, null).map((p) => p.percent)).toEqual([90]);
		expect(computeTermGrade(applyWhatIf(items, { edits: { '1': { earned: 80 } } }), null).percent).toBe(80);
		expect(neededScore(items, null, { category: 'Minor Grades', possible: 100, target: 90 })).toMatchObject({ status: 'reachable', earned: 90 });
	});
});

describe('bucketIds', () => {
	it('lines up one id per row in display order across categories', () => {
		const d = detail(
			cat(0, 'Major Grades') +
				row(1, 'Test', '10/01/2026', 90) +
				cat(2, 'Minor Grades') +
				row(3, 'Test', '10/01/2026', 80)
		);
		// same name and date in two categories is not a repeat
		expect(bucketIds(d.categories)).toEqual([
			'Major Grades:Test:2026-10-01',
			'Minor Grades:Test:2026-10-01'
		]);
	});
});
