<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import { magnetic, rise } from '$lib/marketing/anim';
	import { appHref } from '$lib/site';

	let {
		title = 'See your own grades',
		body = 'Make an account with your Skyward login, or try it as a guest.'
	}: { title?: string; body?: string } = $props();

	const appLink = (path: string) => appHref(page.url.host, path);
</script>

<section class="band">
	<div class="wrap" use:rise={{ y: 22 }}>
		<div class="ctacard card">
			<h2>{title}</h2>
			<p class="lede">{body}</p>
			<div class="actions">
				<a class="btn primary lg" href={appLink('/app/signup')} use:magnetic={{ strength: 0.22 }}>
					Open Skylight <Icon name="arrow" size={18} />
				</a>
				<a class="btn lg ghost" href={appLink('/app/guest')}>Try as guest</a>
			</div>
		</div>
	</div>
</section>

<style>
	.ctacard {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 14px;
		padding: clamp(28px, 5vw, 48px) clamp(20px, 5vw, 48px);
	}
	.lede {
		margin-inline: auto;
	}
	.actions {
		justify-content: center;
	}
</style>
