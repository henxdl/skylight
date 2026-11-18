// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { HandleClientError } from '@sveltejs/kit';
import { reportError } from '$lib/reportError';

addEventListener('error', (e) => reportError(e.error ?? new Error(e.message)));
addEventListener('unhandledrejection', (e) => reportError(e.reason));

export const handleError: HandleClientError = ({ error, event }) => {
	reportError(error, event.url.pathname);
};
