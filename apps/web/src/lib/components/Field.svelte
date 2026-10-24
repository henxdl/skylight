<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Icon from '$lib/components/Icon.svelte';

	let {
		label,
		value = $bindable(''),
		type = 'text',
		autocomplete = 'off',
		hint = '',
		placeholder,
		required = true,
		disabled = false,
		minlength,
		inputmode,
		oninput
	}: {
		label: string;
		value?: string;
		type?: 'text' | 'password';
		autocomplete?: HTMLInputAttributes['autocomplete'];
		hint?: string;
		placeholder?: string;
		required?: boolean;
		disabled?: boolean;
		minlength?: number;
		inputmode?: 'email' | 'text';
		oninput?: () => void;
	} = $props();

	let shown = $state(false);
	let focused = $state(false);
</script>

<label class="field" class:focused>
	<span class="l">{label}{#if hint}<em>{hint}</em>{/if}</span>
	<span class="box">
		<input
			bind:value
			type={type === 'password' && shown ? 'text' : type}
			{autocomplete}
			{placeholder}
			{required}
			{disabled}
			{minlength}
			{inputmode}
			{oninput}
			autocapitalize="none"
			spellcheck="false"
			onfocus={() => (focused = true)}
			onblur={() => (focused = false)}
		/>
		{#if type === 'password'}
			<button type="button" class="eye" tabindex="-1" aria-label={shown ? 'Hide password' : 'Show password'} onclick={() => (shown = !shown)}>
				<Icon name={shown ? 'eyeoff' : 'eye'} size={18} />
			</button>
		{/if}
	</span>
</label>

<style>
	input::placeholder { color: var(--text-3); }
	.field { display: flex; flex-direction: column; gap: 6px; }
	.l { font-size: 0.82rem; color: var(--text-2); transition: color 0.2s ease; }
	.l em { font-style: normal; color: var(--text-3); margin-left: 6px; }
	.focused .l { color: var(--text); }
	.box { position: relative; display: block; }
	input { width: 100%; padding: 12px 14px; border-radius: 12px; font-size: 1rem; }
	input[type='password'], input[type='text'] { padding-right: 44px; }
	.eye { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); background: none; border: 0; color: var(--text-3); cursor: pointer; padding: 6px; border-radius: 8px; display: grid; }
	.eye:hover { color: var(--text); background: var(--surface-2); }
</style>
