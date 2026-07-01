<script lang="ts">
	import Logo from '$lib/marketing/Logo.svelte';
	import { FOOTER_APP, FOOTER_PRODUCT, FOOTER_TRUST } from '$lib/marketing/nav';

	const SITE_LINKS = [...FOOTER_PRODUCT, ...FOOTER_TRUST];
</script>

<footer class="bottom">
	<div class="wrap">
		<div class="ftop">
			<a class="brand" href="/" aria-label="Skylight home">
				<Logo size={22} />
				<span>Skylight</span>
			</a>

			<nav class="flinks" aria-label="Footer">
				{#each SITE_LINKS as l (l.href)}
					<a href={l.href}>{l.label}</a>
				{/each}
			</nav>

			<nav class="flinks app" aria-label="Open Skylight">
				{#each FOOTER_APP as l (l.href)}
					<a href={l.href}>{l.label}</a>
				{/each}
			</nav>
		</div>

		<p class="fine">
			<strong>Independent and unofficial.</strong> Not affiliated with, endorsed by or supported by Skyward,
			Inc., Qmlativ or Plano ISD, whose trademarks are their own. Grades, GPA and rank here are estimates,
			so check Skyward for anything that counts. Licensed <a href="/LICENSE.md">PolyForm Noncommercial 1.0.0</a>.
		</p>
	</div>
</footer>

<style>
	.fine strong {
		color: var(--text-2);
	}
</style>
