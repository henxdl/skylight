<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// one-time note on the grades page that a class's popup now takes semester exam scores
	import { backOut, cubicIn } from 'svelte/easing';
	import { openCourseSheet } from '$lib/components/ClassDetailSheet.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { courseGrade, currentSemester, visibleCourses } from '$lib/derive';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	// fall exams are over by then, local midnight
	const EXAM_WI_UNTIL = new Date(2026, 11, 20).getTime();

	let done = $state(false);
	const cur = $derived(!done && app.popup === 'exam-wi');

	$effect(() => {
		if (done || !app.account || Date.now() >= EXAM_WI_UNTIL || app.examWiSeen) return;
		if (app.popup !== 'exam-wi') app.claimPopup('exam-wi');
	});

	// leaving the grades page mid-popup would otherwise hold the slot for the session
	$effect(() => () => app.releasePopup('exam-wi'));

	function pop(_node: Element) {
		return {
			duration: ms(380),
			easing: backOut,
			css: (t: number, u: number) =>
				`opacity: ${Math.min(1, t * 2)}; transform: translateY(${u * 22}px) scale(${0.88 + 0.12 * t})`
		};
	}
	function away(_node: Element) {
		return {
			duration: ms(200),
			easing: cubicIn,
			css: (t: number, u: number) =>
				`opacity: ${t}; transform: translateY(${u * 10}px) scale(${0.96 + 0.04 * t})`
		};
	}

	function close() {
		if (!cur) return;
		done = true;
		app.markExamWiSeen();
		app.releasePopup('exam-wi');
	}
	function tryIt() {
		close();
		const snap = app.snapshot;
		if (!snap) return;
		const sem = currentSemester(snap);
		const c = visibleCourses(snap).find((c) => courseGrade(c, sem) != null);
		if (c) openCourseSheet(c.id, { period: sem, assignmentIds: [] });
	}
</script>

{#if cur}
	<Sheet
		onclose={close}
		labelledby="exwi-title"
		describedby="exwi-body"
		z={41}
		backMs={240}
		gap="14px"
		enter={pop}
		leave={away}
	>
		<div class="head">
			<span class="badge" aria-hidden="true"><Icon name="list" size={18} /></span>
			<div class="ttl"><h2 id="exwi-title">Semester exam what-if</h2></div>
			<button class="close" type="button" onclick={close} aria-label="Close"
				><Icon name="x" size={18} /></button
			>
		</div>
		<p class="body" id="exwi-body">
			You can now try a semester exam score in a class's popup and see what it does to your semester
			grade. Open a class, pick its semester, and type a score in the exam row. It also tells you
			what you need on the exam for the grade you want.
		</p>
		<div class="actions">
			<button class="btn primary" type="button" onclick={tryIt}>Try it</button>
		</div>
	</Sheet>
{/if}

<style>
	.head {
		display: flex;
		align-items: flex-start;
		gap: 12px;
	}
	.badge {
		display: grid;
		place-items: center;
		flex: none;
		width: 36px;
		height: 36px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--text-2);
	}
	.ttl {
		flex: 1;
		min-width: 0;
		align-self: center;
	}
	h2 {
		margin: 0;
		font-size: var(--fs-md);
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.close {
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-2);
		cursor: pointer;
		transition: color 0.2s ease;
	}
	.close:hover {
		color: var(--text);
	}
	.body {
		margin: 0;
		overflow-wrap: anywhere;
		line-height: 1.55;
	}
	.actions {
		margin-top: auto;
		display: flex;
		justify-content: flex-end;
	}
	@media (max-width: 760px) {
		.close {
			display: none;
		}
	}
</style>
