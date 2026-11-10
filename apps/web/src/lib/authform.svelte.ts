// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { SyncProgress } from '@skylight/core';
import { SyncTally } from './sync';
import { showToast } from './toast.svelte';

export class AuthForm {
	busy = $state(false);
	message = $state('');
	progress = $state(0);
	done = $state(false);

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

	async run(fn: () => Promise<void>): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		this.message = '';
		this.progress = 0;
		this.tally = new SyncTally();
		try {
			await fn();
		} catch (err) {
			showToast(err instanceof Error ? err.message : 'Something went wrong.', 'error');
			this.done = false;
		} finally {
			this.busy = false;
		}
	}
}
