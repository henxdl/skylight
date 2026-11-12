import { describe, expect, it } from 'vitest';
import { hasWhatIfState, readWhatIfState } from './whatif-state.js';

const SAVED = {
	whatIf: {
		c1: { NW1: { edits: { a1: { earned: 90 } }, deleted: ['a2'], added: [{ id: 'wi-1', name: 'Quiz', category: 'Minor', dueDate: null, earned: 8, possible: 10, evil: 1 }] } },
		gone: { NW1: { edits: { a1: { earned: 1 } }, deleted: [], added: [] } }
	},
	overall: { c1: { NW2: 88 }, 'extra-1': { NW1: 95 } },
	extra: [{ id: 'extra-1', label: 'Art', level: 'ap' }],
	order: ['extra-1', 'c1', 'gone']
};

describe('readWhatIfState', () => {
	it('keeps known fields and drops courses that are no longer in the snapshot', () => {
		const r = readWhatIfState(SAVED, new Set(['c1']));
		expect(Object.keys(r.whatIf)).toEqual(['c1']);
		expect(r.whatIf.c1!.NW1!.added[0]).toEqual({ id: 'wi-1', name: 'Quiz', category: 'Minor', dueDate: null, earned: 8, possible: 10 });
		expect(r.overall['extra-1']).toEqual({ NW1: 95 });
		expect(r.order).toEqual(['extra-1', 'c1']);
	});

	it('keeps every course when no id list is given', () => {
		expect(Object.keys(readWhatIfState(SAVED).whatIf)).toEqual(['c1', 'gone']);
	});

	it('returns an empty state for junk', () => {
		for (const v of [null, 'x', 5, [], { whatIf: 3, overall: [], extra: 'no' }]) expect(hasWhatIfState(readWhatIfState(v))).toBe(false);
	});

	it('rejects non-finite numbers, bad levels and prototype keys', () => {
		const r = readWhatIfState({
			overall: { c1: { NW1: 'x', NW2: Infinity, NW3: 70 }, ['__proto__']: { NW1: 1 } },
			extra: [{ id: 'extra-2', label: 5, level: 'gold' }]
		});
		expect(r.overall).toEqual({ c1: { NW3: 70 } });
		expect(r.extra).toEqual([{ id: 'extra-2', label: '', level: 'regular' }]);
	});

	it('caps courses, items and string length', () => {
		const many = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`c${i}`, { NW1: { edits: {}, deleted: ['a'], added: [] } }]));
		expect(Object.keys(readWhatIfState({ whatIf: many }).whatIf)).toHaveLength(40);
		const r = readWhatIfState({ extra: [{ id: 'extra-1', label: 'x'.repeat(500), level: 'ap' }] });
		expect(r.extra[0]!.label).toHaveLength(200);
	});
});
