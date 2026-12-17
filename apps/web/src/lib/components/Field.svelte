<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	let seq = 0;
</script>

<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Icon from '$lib/components/Icon.svelte';

	let {
		label,
		value = $bindable(''),
		type = 'text',
		autocomplete = 'off',
		hint = '',
		error = '',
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
		error?: string;
		placeholder?: string;
		required?: boolean;
		disabled?: boolean;
		minlength?: number;
		inputmode?: 'email' | 'text';
		oninput?: () => void;
	} = $props();

	const id = `fld-${++seq}`;
	let input = $state<HTMLInputElement>();
	let shown = $state(false);
	let focused = $state(false);

	$effect(() => {
		if (error) input?.focus();
	});
</script>

<div class="field" class:focused class:bad={!!error}>
	<label class="l" for={id}>{label}{#if hint}<em>{hint}</em>{/if}</label>
	<span class="box">
		<input
			{id}
			bind:this={input}
			bind:value
			type={type === 'password' && shown ? 'text' : type}
			{autocomplete}
			{placeholder}
			{required}
			{disabled}
			{minlength}
			{inputmode}
			{oninput}
			aria-invalid={error ? true : undefined}
			aria-describedby={error ? `${id}-e` : undefined}
			autocapitalize="none"
			spellcheck="false"
			onfocus={() => (focused = true)}
			onblur={() => (focused = false)}
		/>
		{#if type === 'password'}
			<button type="button" class="eye" aria-label="Show password" aria-pressed={shown} aria-controls={id} {disabled} onclick={() => (shown = !shown)}>
				<Icon name={shown ? 'eyeoff' : 'eye'} size={18} />
			</button>
		{/if}
	</span>
	{#if error}<span class="err" id="{id}-e">{error}</span>{/if}
</div>

<style>
	input::placeholder { color: var(--text-3); }
	.field { display: flex; flex-direction: column; gap: 6px; }
	.l { font-size: 0.82rem; color: var(--text-2); transition: color 0.2s ease; }
	.l em { font-style: normal; color: var(--text-3); margin-left: 6px; }
	.focused .l { color: var(--text); }
	.box { position: relative; display: block; }
	input { width: 100%; padding: 12px 14px; border-radius: 12px; font-size: max(1rem, 16px); }
	input[type='password'], input[type='text'] { padding-right: 48px; }
	.bad input, .bad input:focus { border-color: var(--bad); }
	.bad input:focus { box-shadow: 0 0 0 3px color-mix(in srgb, var(--bad) 16%, transparent); }
	.err { font-size: 0.82rem; line-height: 1.4; color: var(--bad); }
	.eye { position: absolute; right: 2px; top: 50%; transform: translateY(-50%); width: 44px; height: 44px; background: none; border: 0; color: var(--text-3); cursor: pointer; padding: 0; border-radius: 10px; display: grid; place-items: center; }
	.eye:hover:not(:disabled) { color: var(--text); background: var(--surface-2); }
	.eye:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }
	.eye:disabled { cursor: default; }
</style>
