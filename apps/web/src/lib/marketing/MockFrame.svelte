<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { crumb, children }: { crumb: string; children: Snippet } = $props();
</script>

<div class="card frame" data-nosnippet role="img" aria-label="Sample screen: {crumb}">
	<div class="top">
		<span class="lamp"></span><span class="lamp"></span><span class="lamp"></span>
		<span class="crumb">{crumb}</span>
	</div>
	<div class="inner">{@render children()}</div>
</div>

<style>
	.frame {
		padding: 0;
		overflow: hidden;
		box-shadow: var(--m-lift-3, 0 24px 60px rgb(0 0 0 / 0.14));
	}
	.top {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 10px 14px;
		border-bottom: 1px solid var(--border);
		background: var(--surface-2);
	}
	.lamp {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--m-lamp, var(--border));
	}
	.crumb {
		margin-left: 10px;
		font-size: 0.72rem;
		color: var(--text-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.inner {
		padding: 16px 18px 18px;
	}
</style>
