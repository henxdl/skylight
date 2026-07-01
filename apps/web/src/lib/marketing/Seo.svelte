<script lang="ts">
	import { SITE_URL } from '$lib/marketing/nav';

	let {
		title,
		description,
		path
	}: { title: string; description: string; path: string } = $props();

	const url = $derived(SITE_URL + (path === '/' ? '' : path));
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Skylight" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	<meta property="og:image" content="{SITE_URL}/og.svg" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:description" content={description} />
</svelte:head>
