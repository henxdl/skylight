<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import { REPO_URL } from '$lib/marketing/nav';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import SecKeys from '$lib/marketing/SecKeys.svelte';
	import SecTiers from '$lib/marketing/SecTiers.svelte';

	let sel = $state(1);

	const DETAILS = [
		{
			term: 'Military-grade encryption',
			body: 'AES-256-GCM, the cipher approved for top secret US government data, with a data key made just for you and wrapped by a key from your Skylight password.'
		},
		{ term: 'Password stretching', body: 'PBKDF2-SHA256, 600,000 iterations.' },
		{ term: 'Sessions', body: 'Encrypted, HttpOnly, SameSite cookies.' },
		{ term: 'Rate limits', body: 'On sign-in, sign-up, account changes and syncs.' },
		{ term: 'Browser', body: 'A strict CSP with a fresh nonce on every page load, and HSTS.' },
		{
			term: 'Notifications',
			body: "Encrypted to your device, so the service relaying them can't read them."
		}
	];
</script>

<Seo
	title="Security · Skylight"
	description="What happens to your Skyward login in Skylight: three storage levels, AES-256-GCM envelope encryption, PBKDF2 at 600,000 iterations, and the limits."
	path="/security"
/>

<PageHero
	title="How your login is protected"
	lede="Skylight needs your Skyward login to sign in for you. Here's what happens to it, under military-grade AES-256 encryption."
/>

<section class="band plain">
	<div class="wrap narrow">
		<h2 class="sub" use:rise>When you sign in</h2>
		<ol class="flow" use:rise={{ children: true, y: 16, stagger: 0.08 }}>
			<li>
				Skylight signs in to Skyward with your login, the same way your browser does. No extension,
				no automated browser.
			</li>
			<li>It reads your grades, attendance, schedule and history.</li>
			<li>Depending on the level you pick, it either forgets your login or stores it encrypted.</li>
		</ol>
	</div>
</section>

<section class="band tint">
	<div class="wrap">
		<div class="head" use:rise>
			<h2>What gets stored</h2>
			<p class="lede">An account encrypts your saved grades with a key only your password makes. Turning on push notifications adds a server key, and Turn off push everywhere near the bottom of Settings removes it.</p>
		</div>
		<div use:rise={{ y: 22 }}><SecTiers bind:sel /></div>
		<p class="hint" use:rise={{ y: 10 }}>Select a level to see how it's locked.</p>
		<div class="keysbox" use:rise={{ y: 22 }}><SecKeys bind:sel /></div>

		<div class="note warn" use:rise={{ y: 16 }}>
			<span class="mark"><Icon name="bell" size={18} /></span>
			<p>
				With push on, the server can open your data without you, so it keeps a second copy of your
				key locked with a server secret. If someone got both the database and that secret,
				they could read your Skyward login.
			</p>
		</div>
	</div>
</section>

<section class="band">
	<div class="wrap narrow">
		<h2 class="sub" use:rise>The details</h2>
		<dl class="details" use:rise={{ children: true, y: 14, stagger: 0.06 }}>
			{#each DETAILS as d (d.term)}
				<div>
					<dt>{d.term}</dt>
					<dd>{d.body}</dd>
				</div>
			{/each}
		</dl>
	</div>
</section>

<section class="band tint">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>Limits</h2>
			<p>
				Anyone who knows your Skyward login can already see your grades in Skyward, and can use it
				to reset your Skylight password. Keep that login safe first.
			</p>
			<p>
				If you don't want your login stored on the server, use browser-only login. Without push, an
				account can keep the Skyward login in your browser instead of on the
				server, if your Skylight and Skyward passwords are the same. The server then keeps only a
				hash, with no copy of your login, even encrypted. In exchange, anything that can read your
				browser's storage, like a malicious extension or someone using your device, can read your
				Skyward password. The server still sees your password while you sign in and during each
				refresh.
			</p>
			<p>
				They can also keep their grades and activity only in the browser. This adds almost no
				protection, because the stored copy is already encrypted with a key only your password
				makes. A new device or a cleared browser starts empty, activity no longer follows you
				between devices, and push notifications can't be used.
			</p>
		</div>
	</div>
</section>

<section class="band">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>Don't trust it, check it</h2>
			<p>
				You shouldn't have to take any of this on faith. The code is public, including the
				encryption, the Skyward sign-in and what the server logs, so you can check every claim on
				this page yourself.
			</p>
			<p><a class="btn" href={REPO_URL} target="_blank" rel="noopener noreferrer">Read the code <Icon name="arrow" size={15} /></a></p>
		</div>
	</div>
</section>

<CtaBand />

<style>
	.sub { margin-bottom: 20px; }
	.flow {
		margin: 0;
		padding-left: 22px;
		display: grid;
		gap: 12px;
		color: var(--text-2);
		line-height: 1.6;
	}
	.flow li::marker { color: var(--text-3); font-variant-numeric: tabular-nums; }
	.note { margin-top: 18px; }
	.hint { margin-top: 10px; font-size: 0.85rem; color: var(--text-3); }
	.keysbox { margin-top: 18px; }
	.details > div { transition: background 0.2s ease; }
	@media (hover: hover) {
		.details > div:hover { background: color-mix(in srgb, var(--text) 3%, transparent); }
	}
	.details { margin: 0; }
	.details > div {
		display: grid;
		gap: 4px;
		padding: 14px 0;
		border-top: 1px solid var(--border);
	}
	.details > div:last-child { border-bottom: 1px solid var(--border); }
	.details dt { font-weight: 600; }
	.details dd { margin: 0; color: var(--text-2); line-height: 1.55; }
	@media (min-width: 640px) {
		.details > div { grid-template-columns: 12rem 1fr; gap: 16px; }
	}
</style>
