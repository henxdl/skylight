// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { rollupDue, runBackgroundSync } from './sync.js';
import { SkywardError } from '../skyward/errors.js';
import type { AccountService } from './service.js';

const at = (iso: string) => Date.parse(iso);

describe('rollupDue', () => {
	it('runs on one of the four slot 0 ticks in an hour', () => {
		const ticks = ['00', '15', '30', '45'].map((m) => rollupDue([0], 15, at(`2026-10-31T14:${m}:00Z`)));
		expect(ticks).toEqual([true, false, false, false]);
	});

	it('still runs when the top of the hour tick arrives late or merged with skipped slots', () => {
		expect(rollupDue([0], 15, at('2026-10-31T14:14:59Z'))).toBe(true);
		expect(rollupDue([3, 0, 4], 15, at('2026-10-31T14:04:00Z'))).toBe(true);
	});

	it('ignores ticks without slot 0', () => {
		expect(rollupDue([1, 2], 15, at('2026-10-31T14:01:00Z'))).toBe(false);
	});

	it('leaves it to the next hour when a tick is a whole window late', () => {
		expect(rollupDue([0], 15, at('2026-10-31T14:15:00Z'))).toBe(false);
		expect(rollupDue([0], 15, at('2026-10-31T15:00:00Z'))).toBe(true);
	});
});

describe('runBackgroundSync', () => {
	const rig = (n: number) => {
		const audits: string[] = [];
		const accounts = {
			listBackgroundUsers: async () => Array.from({ length: n }, (_, i) => ({ id: `u${i}` })),
			serverVault: async () => ({}),
			pushChanges: async () => 0,
			audit: async (_id: string, ev: string) => void audits.push(ev)
		} as unknown as AccountService;
		return { accounts, audits };
	};
	const adfsDown = () => new SkywardError('transport', 'x', { step: 'adfs:get-login-form', note: 'timeout' });
	const ok = async () => ({ snapshot: {} as never, changes: null });

	it('stops after three adfs transport failures in a row and counts the rest as skipped', async () => {
		const { accounts, audits } = rig(8);
		let runs = 0;
		const summary = await runBackgroundSync(accounts, {
			sync: async () => {
				runs++;
				throw adfsDown();
			}
		});
		expect(runs).toBe(3);
		expect(summary).toMatchObject({ users: 8, synced: 0, failed: 0, upstream: 3, skipped: 5 });
		expect(audits).toEqual([]);
	});

	it('resets the count on a success', async () => {
		const { accounts } = rig(7);
		const plan = [adfsDown, adfsDown, ok, adfsDown, adfsDown, ok, ok];
		let i = 0;
		const summary = await runBackgroundSync(accounts, {
			sync: async () => {
				const f = plan[i++]!;
				if (f === ok) return ok();
				throw f();
			}
		});
		expect(i).toBe(7);
		expect(summary.skipped).toBeUndefined();
		expect(summary).toMatchObject({ synced: 3, upstream: 4 });
	});

	it('still audits credential failures and does not trip on them', async () => {
		const { accounts, audits } = rig(4);
		const summary = await runBackgroundSync(accounts, {
			sync: async () => {
				throw new SkywardError('credentials', 'x', { step: 'adfs:submit-credentials' });
			}
		});
		expect(summary).toMatchObject({ failed: 4 });
		expect(summary.skipped).toBeUndefined();
		expect(audits).toEqual(Array(4).fill('bg-sync-failed:credentials'));
	});

	it('does not audit a non-adfs transport failure or trip on it', async () => {
		const { accounts, audits } = rig(4);
		const summary = await runBackgroundSync(accounts, {
			sync: async () => {
				throw new SkywardError('transport', 'x', { step: 'browse:grid', status: 502 });
			}
		});
		expect(summary).toMatchObject({ failed: 0, upstream: 4 });
		expect(summary.skipped).toBeUndefined();
		expect(audits).toEqual([]);
	});
});
