<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import AuthShell from '$lib/components/AuthShell.svelte';
</script>

<svelte:head><title>Guest mode is finally gone · Skylight</title></svelte:head>

<AuthShell>
	<div class="auth-form stagger">
		<div>
			<h1 class="auth-title">Guest mode is finally gone</h1>
			<p class="auth-sub">Everything it did still works with an account.</p>
		</div>

		<p class="txt">
			An account with browser-only login does the same thing. Your Skyward login stays in this browser,
			and with device-only grades the server keeps no grades either. Both are in Settings. Background
			grade alerts are off in that mode.
		</p>
		<p class="txt">
			Making an account is super easy. There is no email and nothing to verify, just your Skyward login
			and a password.
		</p>

		<div class="alt-links">
			<a class="btn primary" href="/app/signup">Create an account</a>
			<a class="btn" href="/app/login">Sign in</a>
		</div>
	</div>
</AuthShell>

<style>
	.txt {
		margin: 0;
		color: var(--text-2);
		font-size: var(--fs-sm);
		line-height: 1.55;
	}
</style>
