// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { SyncProgress } from '@skylight/core';
import { describeProgress, progressFraction } from './sync';
import { showToast } from './toast.svelte';

export class AuthForm {
	busy = $state(false);
	message = $state('');
	progress = $state(0);
	done = $state(false);

	onProgress = (p: SyncProgress) => {
		this.message = describeProgress(p);
		this.progress = p.stage === 'more' ? progressFraction(p) : Math.max(this.progress, progressFraction(p));
	};

	async run(fn: () => Promise<void>): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		this.message = '';
		this.progress = 0;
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
