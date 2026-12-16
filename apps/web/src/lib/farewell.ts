// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// restore token from a delete, page memory only so it dies with the tab
export interface Farewell {
	token: string;
	until: number;
}

let held: Farewell | null = null;
export const holdFarewell = (f: Farewell): void => {
	held = f;
};
export const heldFarewell = (): Farewell | null => held;
export const dropFarewell = (): void => {
	held = null;
};
