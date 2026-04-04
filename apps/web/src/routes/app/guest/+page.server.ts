import { fail } from '@sveltejs/kit';
import { ClassLinkAdfsProvider, CookieJar, HttpClient, PLANO_ISD, SkywardError } from '@skylight/core';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request }) => {
		const f = await request.formData();
		const username = String(f.get('username') ?? '');
		const password = String(f.get('password') ?? '');
		const http = new HttpClient({ jar: new CookieJar() });
		try {
			await new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username, password } }, http);
		} catch (err) {
			// a wrong password is a different error type from the transport failures, so say so
			if (err instanceof SkywardError && err.kind === 'credentials') return fail(401, { error: 'Wrong username or password.' });
			return fail(400, { error: 'Sign in failed.' });
		}
		return { ok: true, username };
	}
};
