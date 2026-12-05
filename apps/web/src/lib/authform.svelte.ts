// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { SyncProgress } from '@skylight/core';
import { ApiError } from './state.svelte';
import { SyncTally } from './sync';
import { showToast } from './toast.svelte';

export const codeOf = (err: unknown): string | undefined => (err instanceof ApiError ? err.code : undefined);

export class AuthForm {
	busy = $state(false);
	message = $state('');
	progress = $state(0);
	done = $state(false);
	err = $state<{ on: string; msg: string } | null>(null);

	tally = new SyncTally();

	show = () => {
		this.message = this.tally.text;
		this.progress = this.tally.fraction;
	};

	onProgress = (p: SyncProgress) => {
		this.tally.update(p);
		this.show();
	};

	get sync(): { tally: SyncTally; onProgress: () => void } {
		return { tally: this.tally, onProgress: this.show };
	}

	errOn = (on: string): string => (this.err?.on === on ? this.err.msg : '');

	clear = (on: string): void => {
		if (this.err?.on === on) this.err = null;
	};

	fail = (on: string, msg: string): void => {
		this.err = { on, msg };
	};

	async run(fn: () => Promise<void>, where?: (err: unknown) => string | null | undefined): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		this.message = '';
		this.progress = 0;
		this.err = null;
		this.tally = new SyncTally();
		try {
			await fn();
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Something went wrong.';
			const on = where?.(err);
			if (on) this.err = { on, msg };
			else showToast(msg, 'error');
			this.done = false;
		} finally {
			this.busy = false;
		}
	}
}

// typed credentials carried between signup and sign in; module memory only, never the url or storage
let carried: { username: string; password: string } | null = null;
export const carryLogin = (username: string, password: string): void => {
	carried = username || password ? { username, password } : null;
};
export function takeLogin(): { username: string; password: string } | null {
	const c = carried;
	carried = null;
	return c;
}
