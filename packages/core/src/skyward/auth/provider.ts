// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { DistrictConfig } from '../districts/types.js';
import type { HttpClient } from '../http/client.js';
import type { AuthStart, SkywardSession } from '../session.js';

// different districts use different sso brokers, this is the shared shape they all implement
export interface AuthProvider {
	readonly district: DistrictConfig;

	authenticate(start: AuthStart, http: HttpClient): Promise<SkywardSession>;

	validate(session: SkywardSession, http: HttpClient): Promise<boolean>;
}
