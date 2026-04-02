<script lang="ts">
	let { children } = $props();
</script>

<nav>
	<a href="/app">Dashboard</a>
	<a href="/app/guest">Sign in</a>
</nav>

{@render children()}
