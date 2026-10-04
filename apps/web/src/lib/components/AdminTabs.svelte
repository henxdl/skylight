<script lang="ts">
	let { current }: { current: 'usage' | 'feedback' | 'releases' } = $props();

	const tabs = [
		{ id: 'usage', label: 'Usage', href: '/app/admin' },
		{ id: 'feedback', label: 'Feedback', href: '/app/admin/feedback' },
		{ id: 'releases', label: 'Releases', href: '/app/admin/releases' }
	] as const;
</script>

<nav class="tabs" aria-label="Admin sections">
	{#each tabs as t (t.id)}
		<a href={t.href} class="tab" class:on={current === t.id} aria-current={current === t.id ? 'page' : undefined}>{t.label}</a>
	{/each}
</nav>

<style>
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--border);
		overflow-x: auto;
	}
	.tab {
		padding: 8px 14px;
		color: var(--text-2);
		text-decoration: none;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		white-space: nowrap;
	}
	.tab:hover { color: var(--text); }
	.tab.on { color: var(--text); border-bottom-color: var(--accent); }
</style>
