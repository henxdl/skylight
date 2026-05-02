<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { briefEvent } from '@skylight/core';
	import DashboardSkeleton from '$lib/components/DashboardSkeleton.svelte';
	import { app } from '$lib/state.svelte';

	let { children } = $props();

	const AUTH = ['/app/login', '/app/signup', '/app/guest', '/app/reset'];
	const onAuth = $derived(AUTH.some((p) => page.url.pathname.startsWith(p)));
	const onSettings = $derived(page.url.pathname.startsWith('/app/settings'));

	const banner = $derived.by(() => {
		const first = app.toast?.events[0];
		return first ? briefEvent(first) : null;
	});

	onMount(() => app.load());
	$effect(() => {
		if (app.ready && !app.snapshot && !onAuth) goto('/app/login', { replaceState: true });
	});
</script>

{#if onAuth}
	{@render children()}
{:else}
	<div class="shell">
		<nav>
			<a href="/app">Dashboard</a>
			<a href="/app/activity">Activity{#if app.unread > 0} ({app.unread}){/if}</a>
			<a href="/app/attendance">Attendance</a>
			<a href="/app/schedule">Schedule</a>
			<a href="/app/gpa">History</a>
			<a href="/app/settings">Settings</a>
		</nav>
		<main>
			{#if banner}
				<div class="banner" role="status">
					<strong>{banner.title}</strong> <span class="muted">{banner.line}</span>
					<a href="/app/activity" onclick={() => app.dismissToast()}>View</a>
					<button class="x" aria-label="Dismiss" onclick={() => app.dismissToast()}>×</button>
				</div>
			{/if}
			{#if app.snapshot || onSettings}
				{@render children()}
			{:else if app.syncing}
				<DashboardSkeleton />
			{/if}
		</main>
	</div>
{/if}

<style>
	.shell { display: grid; grid-template-columns: 200px 1fr; min-height: 100vh; gap: 16px; padding: 16px; }
	nav { display: flex; flex-direction: column; gap: 6px; padding: 14px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); align-self: start; }
	nav a { padding: 8px 10px; border-radius: 10px; color: var(--text-2); }
	nav a:hover { background: var(--surface-2); color: var(--text); }
	main { min-width: 0; }

	@media (max-width: 760px) {
		.shell { grid-template-columns: 1fr; padding: 12px; }
		nav { flex-direction: row; overflow-x: auto; }
	}
	.banner { display: flex; gap: 10px; align-items: center; padding: 10px 14px; margin-bottom: 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
	.x { margin-left: auto; background: none; border: 0; color: var(--text-3); cursor: pointer; }
</style>
