import { describe, expect, it } from 'vitest';
import { SkywardError } from '../skyward/errors.js';
import { panelSkippable } from './build.js';

describe('panelSkippable', () => {
	it('skips a panel that came back wrong (real case: protocol failure on one grade bucket)', () => {
		expect(panelSkippable(new SkywardError('protocol', 'x', { status: 500 }))).toBe(true);
		expect(panelSkippable(new SkywardError('parse', 'x'))).toBe(true);
	});

	it('leaves a lost session to the checkpoint retry', () => {
		expect(panelSkippable(new SkywardError('expired', 'x'))).toBe(false);
		expect(panelSkippable(new SkywardError('protocol', 'x', { status: 401 }))).toBe(false);
	});

	it('leaves everything else to fail the run', () => {
		expect(panelSkippable(new SkywardError('transport', 'x'))).toBe(false);
		expect(panelSkippable(new Error('x'))).toBe(false);
	});
});
