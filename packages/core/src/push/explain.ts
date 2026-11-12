// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// failed test push to a truthful status and message, never upstream text

export interface PushOutcome {
	tried: number;
	delivered: number;
	removed: number;
	rejected: readonly number[];
}

export interface PushFailure {
	status: number;
	message: string;
}

export function explainPushFailure(r: PushOutcome): PushFailure | null {
	if (r.delivered > 0) return null;
	if (!r.tried) {
		return { status: 409, message: 'No device on this account is subscribed to notifications. Turn them on for this device first.' };
	}
	const first = r.rejected[0];
	if (first === undefined) {
		return { status: 409, message: "The push service said this device's subscription had expired, so it was removed. Turn notifications on again." };
	}
	if (first === 0) return { status: 502, message: 'Could not reach the push service. Try again in a few minutes.' };
	if (first >= 500) return { status: 502, message: `The push service is having trouble (HTTP ${first}). Try again in a few minutes.` };
	return {
		status: 502,
		message: `The push service refused the notification (HTTP ${first}). The saved subscription may be out of date, so turn notifications off and on again.`
	};
}
