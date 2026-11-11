// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { ClassLinkAdfsProvider } from '../skyward/auth/classlink-adfs.js';
import { DEFAULT_DISTRICT } from '../skyward/districts/plano.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import { SkywardError } from '../skyward/errors.js';
import { CookieJar } from '../skyward/http/cookie-jar.js';
import { HttpClient } from '../skyward/http/client.js';
import type { SkywardCredentials } from '../skyward/session.js';
import { AuthError } from './errors.js';

export type VerifySkyward = (creds: SkywardCredentials, onRequest?: () => void) => Promise<void>;

export function createSkywardVerifier(district: DistrictConfig = DEFAULT_DISTRICT): VerifySkyward {
	return async (creds, onRequest) => {
		try {
			await new ClassLinkAdfsProvider(district).authenticate(
				{ from: 'credentials', credentials: creds },
				new HttpClient({ jar: new CookieJar(), ...(onRequest ? { onTrace: () => onRequest() } : {}) })
			);
		} catch (err) {
			if (err instanceof SkywardError && err.kind === 'credentials') throw new AuthError('skyward-rejected', { cause: err });
			throw new AuthError('skyward-unreachable', { cause: err });
		}
	};
}
