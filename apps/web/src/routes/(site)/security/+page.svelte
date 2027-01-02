<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import { REPO_URL } from '$lib/marketing/nav';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import SecKeys from '$lib/marketing/SecKeys.svelte';
	import SecStory from '$lib/marketing/SecStory.svelte';
	import SecTiers from '$lib/marketing/SecTiers.svelte';
	import SecVault from '$lib/marketing/SecVault.svelte';

	let sel = $state(1);

	const DETAILS = [
		{
			term: 'Military-grade encryption',
			body: 'AES-256-GCM, the cipher approved for top secret US government data. Every account has its own key.'
		},
		{ term: 'Password stretching', body: 'PBKDF2-SHA256, 600,000 iterations.' },
		{ term: 'Sessions', body: 'Encrypted, HttpOnly, SameSite cookies.' },
		{ term: 'Rate limits', body: 'Sign-in, sign-up, account changes and syncs.' },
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
	lede="Skylight needs your Skyward login to get your grades. It's stored with military-grade AES-256 encryption."
/>

<SecStory />

<section class="band tint">
	<div class="wrap">
		<div class="head" use:rise>
			<h2>What gets stored</h2>
			<p class="lede">It depends on which of these you use. Pick one to see the keys.</p>
		</div>
		<div use:rise={{ y: 22 }}><SecTiers bind:sel /></div>
		<div class="keysbox" use:rise={{ y: 22 }}><SecKeys bind:sel /></div>
	</div>
</section>

<SecVault bind:sel />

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
				Anyone with your Skyward login can already see your grades in Skyward. They can also use it
				to reset your Skylight password.
			</p>
			<p>
				If your Skylight and Skyward passwords are the same and push is off, you can keep your
				Skyward login in your browser instead. The server then has no copy, though it still sees
				your password when you sign in and on each refresh. A malicious extension, or anyone using
				your device, could read the login from your browser.
			</p>
			<p>
				You can keep grades and activity only in the browser too. It adds almost no protection,
				since the server's copy is already locked with your password. You lose push notifications,
				and nothing carries over to a new device or a cleared browser.
			</p>
		</div>
	</div>
</section>

<section class="band">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>Signing in on your phone</h2>
			<p>
				If you're signed in on a computer, you can scan a QR code to sign in on your phone. It works
				once and expires after 2 minutes. Signing out on the computer cancels it.
			</p>
			<p>
				The server holds your sign-in encrypted until you scan, and only the code has the key. Anyone
				who can see your screen could scan it before you do.
			</p>
		</div>
	</div>
</section>

<section class="band tint">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>The code is public</h2>
			<p>
				You can check all of this yourself, including what the server logs.
			</p>
			<p><a class="btn" href={REPO_URL} target="_blank" rel="noopener noreferrer">Read the code <Icon name="arrow" size={15} /></a></p>
		</div>
	</div>
</section>

<CtaBand />

<style>
	.sub { margin-bottom: 20px; }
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
