// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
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
			// the entry the site redirect landed on, going back to it returns to the site
			site?: boolean;
			// set when a course is opened from an activity entry, to land on the changed rows
			highlightPeriod?: string;
			highlightIds?: string[];
		}
	}
}
export {};
