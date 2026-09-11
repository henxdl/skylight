<script lang="ts">
	// persistent top-right toggle mounted in app/+layout.svelte, blurs grade figures until hovered
	import Icon from '$lib/components/Icon.svelte';
	import { app } from '$lib/state.svelte';
</script>

<button
	class="trigger"
	class:on={app.incognito}
	type="button"
	onclick={() => app.setIncognito(!app.incognito)}
	aria-pressed={app.incognito}
	aria-label={app.incognito ? 'Turn off incognito' : 'Turn on incognito'}
	title={app.incognito ? 'Turn off incognito' : 'Turn on incognito'}
>
	<Icon name={app.incognito ? 'eyeoff' : 'eye'} size={16} />
	<span>Incognito</span>
</button>

<style>
	.trigger {
		position: fixed;
		top: 60px;
		right: 14px;
		z-index: 10;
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
