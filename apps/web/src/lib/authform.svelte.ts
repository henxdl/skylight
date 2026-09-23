// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { SyncProgress } from '@skylight/core';
import { describeProgress, progressFraction } from './sync';

export class AuthForm {
	busy = $state(false);
	error = $state('');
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
		this.error = '';
		this.message = '';
		this.progress = 0;
		try {
			await fn();
		} catch (err) {
			this.error = err instanceof Error ? err.message : 'Something went wrong.';
			this.done = false;
		} finally {
			this.busy = false;
		}
	}
}
