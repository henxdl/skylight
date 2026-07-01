export type Link = { href: string; label: string };

export const SITE_URL = 'https://skylight-app.pages.dev';

export const PRIMARY: Link[] = [
	{ href: '/features', label: 'Features' },
	{ href: '/faq', label: 'FAQ' },
	{ href: '/about', label: 'About' }
];

export const FOOTER_PRODUCT: Link[] = [
	{ href: '/features', label: 'Features' },
	{ href: '/faq', label: 'FAQ' },
	{ href: '/about', label: 'About' }
];

export const FOOTER_TRUST: Link[] = [
	{ href: '/privacy', label: 'Privacy' }
];

export const FOOTER_APP: Link[] = [
	{ href: '/app/login', label: 'Sign in' },
	{ href: '/app/signup', label: 'Create account' },
	{ href: '/app/guest', label: 'Continue as guest' },
	{ href: '/app/reset', label: 'Forgot password' }
];
