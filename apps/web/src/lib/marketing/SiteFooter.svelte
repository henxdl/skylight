<script lang="ts">
	import { page } from '$app/state';
	import Logo from '$lib/marketing/Logo.svelte';
	import {
		FOOTER_APP,
		FOOTER_LEGAL,
		FOOTER_PRODUCT,
		FOOTER_PROJECT,
		REPO_URL
	} from '$lib/marketing/nav';
	import { appHref } from '$lib/site';

	const PRODUCT = [...FOOTER_PRODUCT, ...FOOTER_APP];
	const link = (href: string) => appHref(page.url.host, href);
</script>

<footer class="bottom">
	<div class="wrap">
		<div class="fgrid">
			<div class="intro">
				<a class="brand" href="/" aria-label="Skylight home">
					<Logo size={26} />
					<span>Skylight</span>
				</a>
				<p class="tagline">A better window for Skyward. Free, open source and independent.</p>
			</div>

			<nav class="col product" aria-labelledby="foot-product">
				<h2 id="foot-product">Product</h2>
				<ul>
					{#each PRODUCT as l (l.href)}
						<li><a href={link(l.href)}>{l.label}</a></li>
					{/each}
				</ul>
			</nav>

			<nav class="col" aria-labelledby="foot-legal">
				<h2 id="foot-legal">Legal</h2>
				<ul>
					{#each FOOTER_LEGAL as l (l.href)}
						<li><a href={link(l.href)}>{l.label}</a></li>
					{/each}
				</ul>
			</nav>

			<nav class="col" aria-labelledby="foot-project">
				<h2 id="foot-project">Project</h2>
				<ul>
					{#each FOOTER_PROJECT as l (l.href)}
						<li><a href={link(l.href)}>{l.label}</a></li>
					{/each}
					<li>
						<a href={REPO_URL} target="_blank" rel="noopener noreferrer"
							>GitHub<span class="sr"> (opens in a new tab)</span></a
						>
					</li>
				</ul>
			</nav>
		</div>

		<p class="fine">
			<strong>Independent and unofficial.</strong> Not affiliated with, endorsed by or supported by Skyward,
			Inc., Qmlativ or Plano ISD, whose trademarks are their own. Grades, GPA and rank here are estimates,
			so check Skyward for anything that counts. Licensed PolyForm Noncommercial 1.0.0.
		</p>
	</div>
</footer>

<style>
	.bottom {
		position: relative;
		margin-top: auto;
		padding: clamp(40px, 6vw, 60px) 0 24px;
		background:
			radial-gradient(
				60% 120% at 0% 0%,
				color-mix(in srgb, var(--good) 8%, transparent),
				transparent 70%
			),
			linear-gradient(180deg, transparent, color-mix(in srgb, var(--surface) 70%, transparent));
	}
	.bottom::before {
		content: '';
		position: absolute;
		inset: 0 0 auto;
		height: 1px;
		background: linear-gradient(
			90deg,
			transparent,
			var(--border) 18%,
			color-mix(in srgb, var(--good) 45%, var(--border)) 50%,
			var(--border) 82%,
			transparent
		);
	}

	.fgrid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 30px 20px;
	}
	.intro {
		grid-column: 1 / -1;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.brand {
		font-size: 1rem;
		gap: 9px;
		color: var(--text);
	}
	.tagline {
		margin: 0;
		max-width: 38ch;
		color: var(--text-2);
		font-size: 0.92rem;
		line-height: 1.55;
	}

	.col {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	.col h2 {
		margin: 0;
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-3);
	}
	.col ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 9px;
	}
	.col a {
		color: var(--text-2);
		font-size: 0.9rem;
		line-height: 1.4;
		text-decoration: none;
		transition: color 0.2s ease;
	}
	.col a:hover {
		color: var(--text);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.col a:focus-visible {
		outline: 2px solid var(--text-2);
		outline-offset: 3px;
		border-radius: 4px;
	}

	.product {
		grid-row: span 2;
	}

	.fine {
		margin: 30px 0 0;
		padding-top: 16px;
		border-top: 1px solid var(--border);
		color: var(--text-3);
		font-size: 0.78rem;
		line-height: 1.55;
		max-width: 100ch;
	}
	.fine strong {
		color: var(--text-2);
	}

	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	@media (min-width: 640px) {
		.fgrid { grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr)); gap: 24px; }
		.intro { grid-column: auto; }
		.product {
			grid-row: auto;
		}
	}
</style>
