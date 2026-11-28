// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { trackActive, trackGradesShown, trackSample } from './analytics';
import { app } from './state.svelte';

let started = false;

export function watchUsage(): void {
	if (started) return;
	started = true;
	$effect.root(() => {
		$effect(() => {
			if (!app.ready) return;
			if (app.demo) trackSample();
			if (app.account || app.demo) trackActive(app.demo ? 'sample' : 'account');
			if (app.account && app.snapshot) trackGradesShown();
		});
	});
}
