<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// why skylight needs the skyward password, shared by signup and the security refresher
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import { REPO_URL } from '$lib/marketing/nav';
	import { ms } from '$lib/motion';

	let more = $state(false);
</script>

<p>Skyward has no way for other apps to read your grades, so Skylight signs in to Skyward for you, the same way you do.</p>
<p>Your Skyward login is locked with military-grade encryption, using a key made from your Skylight password. Nobody can open your login or your grades without that password, including me. It would take billions of years for someone to retrieve it.</p>
<p>Don't believe me? <a class="linkbtn" href={REPO_URL} target="_blank" rel="noopener noreferrer">Read the code yourself on GitHub</a>.</p>
<button type="button" class="linkbtn more" aria-expanded={more} aria-controls="why-more" onclick={() => (more = !more)}>Learn more<span class="mchev" class:open={more}><Icon name="back" size={12} /></span></button>
{#if more}
	<div class="gmore" id="why-more" transition:slide={{ duration: ms(260), easing: cubicOut }}>
		<p>Your password goes through 600,000 rounds of PBKDF2 (SHA-256) to make a 256-bit key. That key unlocks a second key, which encrypts your Skyward login and grades with AES-256-GCM. Each encrypted value is bound to your account, so it can't be moved onto someone else's.</p>
		<p>The key from your password is never stored. It rides in your encrypted session cookie and is gone when you sign out.</p>
		<p><a class="linkbtn" href="/security" target="_blank" rel="noopener noreferrer">Read the full security write-up</a></p>
	</div>
{/if}

<style>
	p { margin: 0; font-size: var(--fs-base); line-height: 1.55; color: var(--text-2); }
	.more { display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; }
	.mchev { display: grid; transform: rotate(-90deg); transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
	.mchev.open { transform: rotate(90deg); }
	:global(:root[data-motion='reduce']) .mchev { transition: none; }
	.gmore { display: flex; flex-direction: column; gap: 10px; padding-left: 12px; border-left: 2px solid var(--border); }
	.gmore p { font-size: var(--fs-sm); }
</style>
