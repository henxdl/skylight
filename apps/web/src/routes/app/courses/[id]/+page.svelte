<script lang="ts">
	// standalone fallback for refreshes/links/back-forward - in-app clicks open ClassDetailSheet as an overlay instead
	import { page } from '$app/state';
	import ClassDetail from '$lib/components/ClassDetail.svelte';
</script>

<ClassDetail courseId={page.params.id ?? ''} />
