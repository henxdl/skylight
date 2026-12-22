<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	let seq = 0;
</script>

<script lang="ts">
	// custom dropdown so the list can be themed and animated, a native select's popup can't be
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { haptic } from '$lib/haptics';
	import { ms } from '$lib/motion';

	interface Option {
		value: string;
		label: string;
	}

	let {
		value = $bindable(''),
		options,
		onchange,
		disabled = false,
		label,
		auto = false
	}: {
		value?: string;
		options: readonly (string | Option)[];
		onchange?: (next: string) => void;
		disabled?: boolean;
		label?: string;
		auto?: boolean;
	} = $props();

	const opts = $derived<Option[]>(options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)));
	const idx = $derived(opts.findIndex((o) => o.value === value));
	const id = `sel-${++seq}`;

	let open = $state(false);
	let active = $state(0);
	let btn = $state<HTMLButtonElement | null>(null);
	let list = $state<HTMLDivElement | null>(null);
	let pos = $state({ left: 0, width: 0, top: 0, bottom: 0, up: false, maxH: 280 });
	let typed = '';
	let typedTimer: ReturnType<typeof setTimeout> | undefined;

	// lifted to the body so a popup's overflow or transform can't clip or offset it
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	// scales out of the trigger edge it hangs from
	function drop(_node: Element, { up, out = false }: { up: boolean; out?: boolean }) {
		return {
			duration: ms(out ? 110 : 200),
			easing: cubicOut,
			css: (t: number, u: number) =>
				`opacity: ${t}; transform: translateY(${((up ? 1 : -1) * u * 8).toFixed(2)}px) scale(${(0.94 + 0.06 * t).toFixed(4)})`
		};
	}

	async function show() {
		if (disabled || !btn) return;
		const r = btn.getBoundingClientRect();
		const below = window.innerHeight - r.bottom - 12;
		const above = r.top - 12;
		const row = matchMedia('(pointer: coarse)').matches ? 44 : 38;
		const want = Math.min(280, opts.length * row + 8);
		const up = below < want && above > below;
		pos = {
			left: r.left,
			width: r.width,
			top: r.bottom + 6,
			bottom: window.innerHeight - r.top + 6,
			up,
			maxH: Math.max(120, Math.min(280, up ? above : below))
		};
		active = Math.max(idx, 0);
		open = true;
		await tick();
		// auto-width triggers can be narrower than the list, keep its right edge on screen
		if (list) {
			const over = list.getBoundingClientRect().right - (window.innerWidth - 8);
			if (over > 0) pos.left = Math.max(8, pos.left - over);
		}
		list?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
	}
	function hide(refocus = false) {
		open = false;
		if (refocus) btn?.focus();
	}
	function pick(o: Option) {
		haptic('tap');
		if (o.value !== value) {
			value = o.value;
			onchange?.(o.value);
		}
		hide(true);
	}
	function move(to: number) {
		active = (to + opts.length) % opts.length;
		void tick().then(() => list?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }));
	}

	function onKeydown(e: KeyboardEvent) {
		if (disabled) return;
		if (!open) {
			if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
				e.preventDefault();
				void show();
			}
			return;
		}
		// the popups behind this one close on Escape too, only this list should
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			hide(true);
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			move(active + 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			move(active - 1);
		} else if (e.key === 'Home') {
			e.preventDefault();
			move(0);
		} else if (e.key === 'End') {
			e.preventDefault();
			move(opts.length - 1);
		} else if (e.key === 'Enter' || (e.key === ' ' && !typed)) {
			e.preventDefault();
			const o = opts[active];
			if (o) pick(o);
		} else if (e.key === 'Tab') {
			hide();
		} else if (e.key.length === 1) {
			// type-ahead, jumps to the first label starting with what was typed
			typed += e.key.toLowerCase();
			clearTimeout(typedTimer);
			typedTimer = setTimeout(() => (typed = ''), 600);
			const hit = opts.findIndex((o) => o.label.toLowerCase().startsWith(typed));
			if (hit >= 0) move(hit);
		}
	}

	$effect(() => {
		if (!open) return;
		const outside = (e: PointerEvent) => {
			const t = e.target as Node;
			// the wrapping label forwards its click to the trigger, so that click does the toggling
			if (!list?.contains(t) && !btn?.contains(t) && !btn?.closest('label')?.contains(t)) hide();
		};
		// the trigger moves with its page, so a scroll or resize would leave the list floating, scrolling inside it is fine
		const away = (e: Event) => {
			if (!list?.contains(e.target as Node)) hide();
		};
		window.addEventListener('pointerdown', outside, true);
		window.addEventListener('scroll', away, true);
		window.addEventListener('resize', away);
		return () => {
			window.removeEventListener('pointerdown', outside, true);
			window.removeEventListener('scroll', away, true);
			window.removeEventListener('resize', away);
		};
	});
</script>

<button
	class="dd"
	class:auto
	class:open
	type="button"
	role="combobox"
	aria-haspopup="listbox"
	aria-expanded={open}
	aria-controls="{id}-list"
	aria-label={label}
	aria-activedescendant={open ? `${id}-${active}` : undefined}
	{disabled}
	bind:this={btn}
	onclick={() => (open ? hide() : void show())}
	onkeydown={onKeydown}
	onkeyup={(e) => e.key === ' ' && e.preventDefault()}
>
	<span class="cur">{opts[idx]?.label ?? ''}</span>
	<svg class="chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
</button>

{#if open}
	<div
		class="menu"
		id="{id}-list"
		role="listbox"
		aria-label={label}
		bind:this={list}
		use:portal
		style:left="{pos.left}px"
		style:min-width="{pos.width}px"
		style:top={pos.up ? null : `${pos.top}px`}
		style:bottom={pos.up ? `${pos.bottom}px` : null}
		style:max-height="{pos.maxH}px"
		style:transform-origin={pos.up ? 'bottom left' : 'top left'}
		in:drop={{ up: pos.up }}
		out:drop={{ up: pos.up, out: true }}
	>
		{#each opts as o, i (o.value)}
			<div
				class="opt"
				class:act={i === active}
				class:on={i === idx}
				id="{id}-{i}"
				role="option"
				aria-selected={i === idx}
				data-active={i === active}
				style:--i={Math.min(i, 8)}
				tabindex="-1"
				onpointerenter={() => (active = i)}
				onclick={() => pick(o)}
				onkeydown={onKeydown}
			>
				<span>{o.label}</span>
				{#if i === idx}<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7" /></svg>{/if}
			</div>
		{/each}
	</div>
{/if}

<style>
	.dd {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		width: 100%;
		padding: 9px 12px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text);
		text-align: left;
		cursor: pointer;
		transition:
			border-color 0.2s ease,
			background-color 0.2s ease,
			transform 0.18s cubic-bezier(0.34, 1.7, 0.5, 1);
	}
	.dd.auto { width: auto; }
	.dd:hover:not(:disabled), .dd.open { border-color: var(--text-3); }
	.dd:active:not(:disabled) { transform: scale(0.98); }
	.dd:disabled { opacity: 0.55; cursor: default; }
	.dd:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }
	.cur { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.chev { flex: none; color: var(--text-3); transition: transform 0.25s cubic-bezier(0.34, 1.4, 0.5, 1), color 0.2s ease; }
	.dd.open .chev { transform: rotate(180deg); color: var(--text-2); }

	/* lifted to the body, so nothing here leans on a parent, the tokens come off :root */
	.menu {
		position: fixed;
		z-index: 80;
		overflow-y: auto;
		padding: 4px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		box-shadow: 0 16px 40px rgb(0 0 0 / 0.3);
	}
	.opt {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 10px;
		border-radius: var(--radius-sm);
		color: var(--text-2);
		white-space: nowrap;
		cursor: pointer;
		/* rows ease in one after another, capped so a long list doesn't crawl */
		animation: optin 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
		animation-delay: calc(var(--i) * 18ms);
		transition:
			background-color 0.15s ease,
			color 0.15s ease;
	}
	/* a hair of delay coming in so sweeping the pointer across rows doesn't strobe */
	.opt.act { background: var(--surface-2); color: var(--text); transition-delay: 35ms; }
	.opt.on { color: var(--text); font-weight: 600; }
	@media (pointer: coarse) {
		.opt { min-height: 44px; }
	}
	@keyframes optin {
		from { opacity: 0; transform: translateY(-4px); }
	}
	:global(:root[data-motion='reduce']) .opt, :global(:root[data-motion='reduce']) .dd, :global(:root[data-motion='reduce']) .chev { animation: none; transition: none; }
</style>
