<script lang="ts">
	import { page } from '$app/state';
</script>

<h1>Something went wrong</h1>
<p>{page.error?.message ?? 'An unexpected error occurred.'} Try again in a moment.</p>
<a href="/app">Back to the app</a>
