<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { REPO_URL, SITE_URL } from '$lib/marketing/nav';

	let { title, description, path }: { title: string; description: string; path: string } = $props();

	const SITE_DESCRIPTION =
		'Skylight is a free, source-available grade app for Plano ISD Skyward: every class on one screen, what-if scores, GPA, attendance and grade alerts.';
	// ?v busts scrapers that cached the old image with the pages.dev link on it
	const IMAGE = `${SITE_URL}/og.png?v=2`;
	const IMAGE_ALT = 'Skylight: the better window for Skyward, with a sample course grade chart';

	const url = $derived(path === '/' ? `${SITE_URL}/` : SITE_URL + path);

	const HOME_GRAPH = [
		{
			'@type': 'WebSite',
			'@id': `${SITE_URL}/#website`,
			url: `${SITE_URL}/`,
			name: 'Skylight',
			description: SITE_DESCRIPTION,
			inLanguage: 'en-US',
			publisher: { '@id': `${SITE_URL}/#organization` }
		},
		{
			'@type': 'Organization',
			'@id': `${SITE_URL}/#organization`,
			name: 'Skylight',
			url: `${SITE_URL}/`,
			logo: {
				'@type': 'ImageObject',
				url: `${SITE_URL}/app/icons/icon-512.png`,
				width: 512,
				height: 512
			},
			sameAs: [REPO_URL]
		},
		{
			'@type': 'SoftwareApplication',
			'@id': `${SITE_URL}/#software`,
			name: 'Skylight',
			url: `${SITE_URL}/`,
			description: SITE_DESCRIPTION,
			applicationCategory: 'EducationalApplication',
			operatingSystem: 'Any with a modern web browser',
			offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
			isAccessibleForFree: true,
			license: 'https://polyformproject.org/licenses/noncommercial/1.0.0/',
			codeRepository: REPO_URL,
			publisher: { '@id': `${SITE_URL}/#organization` }
		}
	];

	const jsonld = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@graph': [
				...(path === '/' ? HOME_GRAPH : []),
				{
					'@type': 'WebPage',
					'@id': `${url}#webpage`,
					url,
					name: title,
					description,
					inLanguage: 'en-US',
					isPartOf: { '@id': `${SITE_URL}/#website` },
					about: { '@id': `${SITE_URL}/#software` }
				}
			]
		}).replace(/</g, '\\u003c')
	);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<meta name="robots" content="index, follow, max-image-preview:large" />
	<link rel="canonical" href={url} />

	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Skylight" />
	<meta property="og:locale" content="en_US" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	<meta property="og:image" content={IMAGE} />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={IMAGE_ALT} />

	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={IMAGE} />
	<meta name="twitter:image:alt" content={IMAGE_ALT} />

	{@html `<script type="application/ld+json">${jsonld}</script>`}
</svelte:head>
