// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// module memory so only the sign-in that just happened changes the dashboard's entrance, not a reload
let pending = false;

export function markArrival(): void {
	pending = true;
}

export function takeArrival(): boolean {
	const was = pending;
	pending = false;
	return was;
}
