// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { pushDeviceStatus } from './devices.js';

const sub = (n: number) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/dev${n}` });

describe('pushDeviceStatus', () => {
	it('finds this device and counts only the rest', () => {
		expect(pushDeviceStatus([sub(1), sub(2), sub(3)], sub(2).endpoint)).toEqual({
			thisDevice: true,
			others: 2
		});
	});

	it('counts every subscription as another device when this one is not registered', () => {
		expect(pushDeviceStatus([sub(1), sub(2)], sub(9).endpoint)).toEqual({
			thisDevice: false,
			others: 2
		});
	});

	it('handles a device with no browser subscription at all', () => {
		expect(pushDeviceStatus([sub(1)], null)).toEqual({ thisDevice: false, others: 1 });
		expect(pushDeviceStatus([sub(1)], '')).toEqual({ thisDevice: false, others: 1 });
	});

	it('is just this device when it is the only one', () => {
		expect(pushDeviceStatus([sub(1)], sub(1).endpoint)).toEqual({ thisDevice: true, others: 0 });
	});

	it('is nothing anywhere for a user with no subscriptions', () => {
		expect(pushDeviceStatus([], sub(1).endpoint)).toEqual({ thisDevice: false, others: 0 });
	});
});
