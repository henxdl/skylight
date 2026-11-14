<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script module lang="ts">
	// pushState so opening a class doesn't leave the dashboard unmounted underneath; replaceState
	// when swapping between classes so hopping around doesn't take two backs to close
	import { pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { gotoApp } from '$lib/navigate';
	import { appHref } from '$lib/site';

	export interface CourseHighlight {
		period: string;
		assignmentIds: readonly string[];
	}

	let opener: { el: Element | null; id: string } | null = null;

	// from an activity entry: open on that period and highlight the changed rows, plain opens always land on the latest
	export function openCourseSheet(id: string, highlight?: CourseHighlight): void {
		if (!page.state?.courseId) opener = { el: document.activeElement, id };
		const href = appHref(location.hostname, `/app/courses/${id}`);
		const state = {
			courseId: id,
			highlightPeriod: highlight?.period,
			highlightIds: highlight ? [...highlight.assignmentIds] : undefined
		};
		if (page.state?.courseId) replaceState(href, state);
		else pushState(href, state);
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import ClassDetail from '$lib/components/ClassDetail.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { prettyCourse } from '$lib/derive';
	import { haptic } from '$lib/haptics';
	import { layer } from '$lib/layers';
	import { incogWave } from '$lib/sheetGesture.svelte';
	import { app } from '$lib/state.svelte';

	const courseId = $derived(page.state?.courseId ?? null);
	const highlightIds = $derived(page.state?.highlightIds ?? null);
	const highlightPeriod = $derived(page.state?.highlightPeriod ?? null);
	const course = $derived(courseId ? app.snapshot?.courses.find((c) => c.id === courseId) : null);

	let panel = $state<HTMLDivElement | null>(null);
	let openedAt = $state<string | null>(null);
	// a fast double-click can land on the backdrop right after opening and flash-close the sheet
	let openedTime = 0;

	let closing = false;
	function close() {
		if (closing) return;
		closing = true;
		if (typeof history !== 'undefined' && history.length > 1) history.back();
		else void gotoApp(location.hostname, '/app');
	}

	$effect(() => {
		if (courseId) return layer(close);
	});

	// safari doesn't focus a clicked link, so fall back to the row for the class that was open
	function restoreFocus() {
		const o = opener;
		opener = null;
		if (!o) return;
		const el = o.el instanceof HTMLElement && o.el !== document.body && o.el.isConnected ? o.el : document.querySelector<HTMLElement>(`[data-sheet-link][href$="/courses/${CSS.escape(o.id)}"]`);
		el?.focus({ preventScroll: true });
	}

	$effect(() => {
		if (!courseId) return;
		const outside = (e: PointerEvent) => {
			if (performance.now() - openedTime < 400 || incogWave()) return;
			// incognito button floats above the sheet so it works without leaving it
			// select menus are portaled to body, so picking a period there reads as a click outside the panel
			if ((e.target as Element | null)?.closest?.('[data-keep-sheet], [role="listbox"]')) return;
			if (!panel?.contains(e.target as Node)) close();
		};
		document.addEventListener('pointerdown', outside, true);
		return () => document.removeEventListener('pointerdown', outside, true);
	});

	$effect(() => {
		closing = false;
		if (!courseId) {
			if (openedAt) void tick().then(restoreFocus);
			openedAt = null;
			return;
		}
		const isNew = openedAt !== courseId;
		openedAt = courseId;
		if (isNew) {
			haptic('tap');
			openedTime = performance.now();
		}
		const prevOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		if (isNew) tick().then(() => panel?.focus());
		return () => {
			document.documentElement.style.overflow = prevOverflow;
		};
	});
</script>

{#if courseId}
	<Sheet
		bind:panel
		desktop
		fill
		outside={false}
		onclose={close}
		label={course ? prettyCourse(course.name) || 'Class' : 'Class'}
		z={41}
		width="1040px"
		height="min(88vh, 900px)"
		phoneh="94dvh"
		frame="20px 22px 0"
		pad="4px 28px 50px"
		phonePad="4px 16px calc(38px + env(safe-area-inset-bottom, 0px))"
	>
		{#key courseId}
			<ClassDetail {courseId} {highlightIds} {highlightPeriod} embedded />
		{/key}
	</Sheet>
{/if}
