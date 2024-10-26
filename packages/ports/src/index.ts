
export interface RateLimitResult {
	allowed: boolean;
	retryAfterSeconds: number;
}

export interface RateLimiter {
	hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
}


