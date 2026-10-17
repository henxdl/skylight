// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// which of a user's push subscriptions is the asking device, without handing the other endpoints back

export interface PushDeviceStatus {
	thisDevice: boolean;
	others: number;
}

export function pushDeviceStatus(
	subs: readonly { endpoint: string }[],
	endpoint: string | null
): PushDeviceStatus {
	const thisDevice = !!endpoint && subs.some((s) => s.endpoint === endpoint);
	// endpoints are the table's primary key, so this device can only appear once
	return { thisDevice, others: subs.length - (thisDevice ? 1 : 0) };
}
