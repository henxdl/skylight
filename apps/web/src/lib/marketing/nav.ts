export type Link = { href: string; label: string };

export const SITE_URL = 'https://skylight-app.pages.dev';

export const PRIMARY: Link[] = [
	{ href: '/features', label: 'Features' },
	{ href: '/how-it-works', label: 'How it works' },
	{ href: '/security', label: 'Security' },
	{ href: '/faq', label: 'FAQ' },
	{ href: '/about', label: 'About' }
];

export const FOOTER_PRODUCT: Link[] = [
	{ href: '/features', label: 'Features' },
	{ href: '/how-it-works', label: 'How it works' },
	{ href: '/faq', label: 'FAQ' },
	{ href: '/about', label: 'About' }
];

export const FOOTER_TRUST: Link[] = [
	{ href: '/security', label: 'Security' },
	{ href: '/privacy', label: 'Privacy' },
	{ href: '/terms', label: 'Terms' }
];

export const FOOTER_APP: Link[] = [
	{ href: '/app/login', label: 'Sign in' },
	{ href: '/app/signup', label: 'Create account' },
	{ href: '/app/guest', label: 'Continue as guest' },
	{ href: '/app/reset', label: 'Forgot password' }
];
