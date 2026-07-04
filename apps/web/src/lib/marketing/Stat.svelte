<script lang="ts">
	import { counter } from '$lib/marketing/anim';

	// display is the server-rendered fallback for js-off; use:counter just animates value over it
	let {
		value,
		display,
		suffix = '',
		label,
		note
	}: { value: number; display: string; suffix?: string; label: string; note: string } = $props();
</script>

<div class="stat card">
	<strong class="num"><span use:counter={{ value }}>{display}</span>{suffix}</strong>
	<span class="lab">{label}</span>
	<span class="cap">{note}</span>
</div>

<style>
	.stat {
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 20px;
	}
	.num {
		font-size: clamp(1.7rem, 3.4vw, 2.3rem);
		font-weight: 700;
		letter-spacing: -0.035em;
		line-height: 1.05;
		font-variant-numeric: tabular-nums;
	}
	.lab {
		font-weight: 600;
		font-size: 0.92rem;
	}
	.cap {
		color: var(--text-2);
		font-size: 0.86rem;
		line-height: 1.5;
	}
</style>
