// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
export type Link = { href: string; label: string };

export const SITE_URL = 'https://getskylight.one';
export const REPO_URL = 'https://github.com/henxdl/skylight';

export const PRIMARY: Link[] = [
	{ href: '/features', label: 'Features' },
	{ href: '/security', label: 'Security' },
	{ href: '/faq', label: 'FAQ' },
	{ href: '/about', label: 'About' }
];

export const FOOTER_PRODUCT: Link[] = [
	{ href: '/features', label: 'Features' },
	{ href: '/security', label: 'Security' },
	{ href: '/faq', label: 'FAQ' }
];

export const FOOTER_PROJECT: Link[] = [
	{ href: '/about', label: 'About' },
	{ href: '/privacy', label: 'Privacy' },
	{ href: '/terms', label: 'Terms' }
];

export const FOOTER_APP: Link[] = [
	{ href: '/app/login', label: 'Sign in' },
	{ href: '/app/signup', label: 'Create account' },
	{ href: '/app/guest', label: 'Try as guest' },
	{ href: '/app/reset', label: 'Forgot password' }
];
