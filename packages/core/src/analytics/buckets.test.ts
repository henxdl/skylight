// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { ChangeSet } from '../changes/diff.js';
import { bucketLabel, clockAt, countBucket, msBucket, msBuckets, newGradeCount } from './buckets.js';

describe('msBucket', () => {
	it('labels each edge as an upper bound and the rest as open-ended', () => {
		expect(msBuckets('first')).toEqual(['<10s', '<30s', '<1m', '<3m', '3m+']);
		expect(msBucket('first', 9999)).toBe('<10s');
		expect(msBucket('first', 10_000)).toBe('<30s');
		expect(msBucket('first', 3_600_000)).toBe('3m+');
	});

	it('names hours and days for push open latency', () => {
		expect(msBuckets('open')).toEqual(['<1m', '<10m', '<1h', '<6h', '<1d', '1d+']);
		expect(msBucket('open', 7_200_000)).toBe('<6h');
	});
});

describe('countBucket', () => {
	it('folds grade counts into a few fixed ranges', () => {
		expect([0, 1, 2, 5, 6, 20, 21, 400].map(countBucket)).toEqual(['0', '1', '2-5', '2-5', '6-20', '6-20', '21+', '21+']);
	});
});

describe('clockAt', () => {
	it("uses plano's clock, so a 2am utc post is the evening before", () => {
		expect(clockAt(Date.parse('2026-12-15T02:30:00Z'))).toEqual({ dow: 'mon', hour: '20' });
		expect(clockAt(Date.parse('2026-12-14T06:05:00Z'))).toEqual({ dow: 'mon', hour: '00' });
	});
});

describe('newGradeCount', () => {
	it('counts graded items across grade events only', () => {
		const item = { id: 'a', name: 'Quiz', category: 'Minor', dueDate: null, earned: 9, possible: 10 };
		const set = {
			at: '2026-12-14',
			gpaBefore: null,
			gpaAfter: null,
			events: [
				{ type: 'grade', items: [item, item] },
				{ type: 'missing', courseId: 'c', course: 'Math', before: 0, after: 1 },
				{ type: 'grade', items: [item] }
			]
		} as unknown as ChangeSet;
		expect(newGradeCount(set)).toBe(3);
		expect(newGradeCount(null)).toBe(0);
	});
});

describe('bucketLabel', () => {
	it('shows a fractional minute edge in whole seconds', () => {
		expect(msBuckets('login').map(bucketLabel)).toEqual(['<5s', '<10s', '<20s', '<40s', '<80s', '80s+']);
	});
	it('keeps labels that are already whole units', () => {
		expect(msBuckets('open').map(bucketLabel)).toEqual(['<1m', '<10m', '<1h', '<6h', '<1d', '1d+']);
		expect(bucketLabel('account:<5s')).toBe('account:<5s');
	});
});
