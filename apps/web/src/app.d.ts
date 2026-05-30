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
		}
	}
}
export {};
