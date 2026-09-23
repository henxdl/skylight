<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// persistent top-right toggle mounted in app/+layout.svelte, blurs grade figures until hovered
	import Icon from '$lib/components/Icon.svelte';
	import { reducedMotion } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	// same squash-and-stretch pulse as Toggle.svelte
	let bump = $state(false);
	let timer: ReturnType<typeof setTimeout> | null = null;
	function fire() {
		app.setIncognito(!app.incognito);
		if (reducedMotion()) return;
		bump = true;
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => (bump = false), 340);
	}
</script>

<button
	class="trigger"
	data-keep-sheet
	class:on={app.incognito}
	class:bump
	type="button"
	onclick={fire}
	aria-pressed={app.incognito}
	aria-label={app.incognito ? 'Turn off incognito' : 'Turn on incognito'}
	title={app.incognito ? 'Turn off incognito' : 'Turn on incognito'}
>
	<!-- keyed so the eye/eye-off swap pops in instead of snapping -->
	{#key app.incognito}
		<i class="iconpop"><Icon name={app.incognito ? 'eyeoff' : 'eye'} size={16} /></i>
	{/key}
	<span>Incognito</span>
</button>

<style>
	.trigger {
		position: fixed;
		top: 60px;
		right: 14px;
		/* above every popup (39-41) so it works over any of them, under the tour (44+) */
		z-index: 42;
		display: inline-flex;
		align-items: center;
		height: 34px;
		padding: 0 9px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-2);
		font-size: 0.8rem;
		font-weight: 500;
		box-shadow: var(--shadow);
		cursor: pointer;
		overflow: hidden;
		transition:
			color 0.2s ease,
			background-color 0.2s ease,
			border-color 0.2s ease,
			transform 0.55s cubic-bezier(0.34, 1.7, 0.5, 1);
	}
	.trigger:hover,
	.trigger:focus-visible {
		color: var(--text);
		border-color: var(--text-3);
		/* same squash-and-stretch as the feedback trigger right above it */
		transform: scale(1.05, 0.94);
	}
	.trigger.on {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.iconpop {
		display: inline-flex;
		animation: icon-pop 0.32s cubic-bezier(0.3, 1.4, 0.5, 1);
	}
	@keyframes icon-pop {
		0% { transform: scale(0.5) rotate(-8deg); opacity: 0; }
		60% { transform: scale(1.15) rotate(2deg); opacity: 1; }
		100% { transform: scale(1) rotate(0deg); }
	}
	/* separate property from transform so it layers on the hover scale, same as Toggle's knob */
	@keyframes trigger-bump {
		0% { scale: 1 1; }
		40% { scale: 0.88 1.1; }
		70% { scale: 1.06 0.96; }
		100% { scale: 1 1; }
	}
	.trigger.bump { animation: trigger-bump 0.34s cubic-bezier(0.3, 1.3, 0.5, 1); }
	@media (prefers-reduced-motion: reduce) {
		.trigger.bump, .iconpop { animation: none; }
	}
	/* collapsed to the icon by default, same expand-on-hover language as the feedback trigger */
	.trigger span {
		max-width: 0;
		margin-left: 0;
		opacity: 0;
		white-space: nowrap;
		overflow: hidden;
		transition:
			max-width 0.6s cubic-bezier(0.34, 1.7, 0.5, 1),
			margin-left 0.6s cubic-bezier(0.34, 1.7, 0.5, 1),
			opacity 0.25s ease;
	}
	.trigger:hover span,
	.trigger:focus-visible span {
		max-width: 70px;
		margin-left: 6px;
		opacity: 1;
	}
	@media (max-width: 700px) {
		.trigger {
			top: 104px;
			right: 10px;
		}
	}
</style>
