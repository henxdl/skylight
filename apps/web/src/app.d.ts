// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { SessionContext } from '@skylight/core';
import type { Services } from '$lib/server/container';

declare global {
	namespace App {
		interface Locals {
			services: Services; // only set on /app/api/* requests
			session: SessionContext | null;
		}
		interface PageState {
			courseId?: string;
			// set when a course is opened from an activity entry, to land on the changed rows
			highlightPeriod?: string;
			highlightIds?: string[];
		}
	}
}
export {};
