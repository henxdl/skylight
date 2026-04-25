import { MemoryRateLimiter } from '@skylight/adapter-node';
import type { RateLimiter } from '@skylight/ports';

// only file that knows which platform is underneath; new host = new branch here + adapter package
export interface Services {
	limiter: RateLimiter;
}

let cached: Promise<Services> | null = null;

export function getServices(): Promise<Services> {
	return (cached ??= Promise.resolve({ limiter: new MemoryRateLimiter() }));
}
