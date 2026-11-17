<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// real pbkdf2 + aes-gcm on a made-up student: lock it, then fail to break in, then open it
	import { onMount } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import { ms, reducedMotion } from '$lib/motion';
	import {
		CARD,
		ROUNDS_PER_CALL,
		TOTAL_ROUNDS,
		attempt,
		bitsDiff,
		hex,
		lock,
		unlock,
		unlockSrv,
		type Vault
	} from '$lib/marketing/vault';

	interface Guess {
		pw: string;
		note: string;
		key: string;
		bits: number;
		state: 'run' | 'fail';
		err: string;
		ms: number;
	}

	const DEFAULT_PW = 'blue-kettle-72';
	const GLYPHS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_.';
	const WRONG = ['password1', 'skylight', '123456'];
	const CIRC = 2 * Math.PI * 30;

	const fmtCard = (c: typeof CARD): string =>
		[
			`Skyward login  ${c.login}`,
			...c.courses.map(([n, g]) => `${String(n).padEnd(15)}${Number(g).toFixed(1)}`),
			`GPA            ${c.gpa.toFixed(2)}`
		].join('\n');
	const READ = fmtCard(CARD);
	const fmtN = (n: number): string => Math.round(n).toLocaleString('en-US');
	const fmtMs = (n: number): string => `${Math.round(n)} ms`;
	const sleep = (n: number): Promise<void> => new Promise((r) => setTimeout(r, ms(n)));

	let { sel = $bindable(1) }: { sel?: number } = $props();

	const push = $derived(sel === 2);

	let root = $state<HTMLElement>();
	let pwIn = $state(DEFAULT_PW);
	let phase = $state<
		'idle' | 'still' | 'card' | 'type' | 'stretch' | 'lock' | 'break' | 'open' | 'done'
	>('idle');
	let cells = $state<string[]>([...READ]);
	let hot = $state<boolean[]>([]);
	let typed = $state('');
	let shown = $state(0);
	let deriveMs = $state(0);
	let key = $state('');
	let after = $state('');
	let locked = $state(false);
	let busy = $state(false);
	let guesses = $state<Guess[]>([]);
	let srv = $state<{ ok: boolean; ms: number } | null>(null);
	let openMs = $state(0);

	let gen = 0;
	let visible = false;
	let played = $state(false);
	let raf = 0;
	let deriving = false;
	let dv = { base: 0, t: 0, per: 0, t0: 0 };
	let sc: {
		to: string[];
		from: string[];
		st: number[];
		en: number[];
		t0: number;
		res: () => void;
	} | null = null;

	const spent = $derived(guesses.reduce((s, g) => s + g.ms, 0));
	const nFail = $derived(guesses.filter((g) => g.state === 'fail').length);

	const status = $derived(
		phase === 'card'
			? 'This is a made-up student, readable.'
			: phase === 'type'
				? 'A made-up password is typed in. Nothing you type leaves this page.'
				: phase === 'stretch'
					? `Stretching the password: ${fmtN(shown)} of ${fmtN(TOTAL_ROUNDS)} rounds of PBKDF2-SHA256${deriveMs ? `, ${fmtMs(deriveMs)} on this device` : ''}.`
					: phase === 'lock'
						? 'AES-256-GCM seals the data. What you see is the stored form.'
						: phase === 'break'
							? `${nFail} wrong ${nFail === 1 ? 'guess' : 'guesses'} so far, ${(spent / 1000).toFixed(2)} s spent, nothing returned.`
							: phase === 'open'
								? 'The right password opens it.'
								: phase === 'done'
									? `The right password gave the data back in ${fmtMs(openMs)}. The wrong ones gave nothing.`
									: phase === 'still'
										? 'Before and after. Press the button to watch it lock.'
										: ''
	);

	const summary = $derived(
		`A made-up student's grades are readable at first. A password is stretched into a key with 600,000 rounds of PBKDF2, which took ${deriveMs ? fmtMs(deriveMs) : 'a fraction of a second'} on this device. AES-256-GCM then turns the data into unreadable text. Wrong guesses each pay the same 600,000 rounds, produce a completely different key and get no data back. The right password unlocks the grades again.`
	);

	function pad(t: string, n: number): string[] {
		const a = [...t];
		while (a.length < n) a.push(' ');
		return a;
	}

	function scramble(text: string): Promise<void> {
		const n = Math.max([...text].length, cells.length);
		const to = pad(text, n);
		const from = pad(cells.join(''), n);
		if (reducedMotion()) {
			cells = to;
			hot = [];
			return Promise.resolve();
		}
		const dur = 1500;
		const st = to.map(() => Math.random() * dur * 0.4);
		const en = st.map((s) => s + dur * 0.4 + Math.random() * dur * 0.2);
		return new Promise((res) => {
			sc = { to, from, st, en, t0: performance.now(), res };
		});
	}

	function onround(done: number) {
		const t = performance.now();
		dv = { ...dv, base: done, t, per: (t - dv.t0) / (done / ROUNDS_PER_CALL) };
	}

	function ring(on: boolean) {
		deriving = on;
		const t = performance.now();
		dv = { base: 0, t, per: 0, t0: t };
		if (!on) shown = TOTAL_ROUNDS;
	}

	function frame() {
		raf = requestAnimationFrame(frame);
		const t = performance.now();
		if (!visible) return;
		if (deriving) {
			// the browser reports once per 100,000 rounds, so the ring eases between reports
			const f = dv.per ? Math.min(0.95, (t - dv.t) / dv.per) : Math.min(0.5, (t - dv.t0) / 800);
			shown = Math.min(TOTAL_ROUNDS - 1, dv.base + f * ROUNDS_PER_CALL);
		}
		if (!sc) return;
		const e = t - sc.t0;
		const next: string[] = [];
		const h: boolean[] = [];
		let done = true;
		for (let i = 0; i < sc.to.length; i++) {
			if (e < sc.st[i]!) {
				next.push(sc.from[i]!);
				h.push(false);
				done = false;
			} else if (e < sc.en[i]!) {
				next.push(GLYPHS[(Math.random() * GLYPHS.length) | 0]!);
				h.push(true);
				done = false;
			} else {
				next.push(sc.to[i]!);
				h.push(false);
			}
		}
		cells = next;
		hot = h;
		if (done) {
			const r = sc.res;
			sc = null;
			r();
		}
	}

	function tweak(w: string): string {
		return w.slice(0, -1) + (w.endsWith('x') ? 'y' : 'x');
	}

	async function run() {
		const tok = ++gen;
		const live = () => tok === gen;
		const word = pwIn.trim() || DEFAULT_PW;
		played = true;
		busy = true;
		sc = null;
		ring(false);
		shown = 0;
		guesses = [];
		srv = null;
		typed = '';
		key = '';
		after = '';
		deriveMs = 0;
		locked = false;
		cells = [...READ];
		hot = [];
		phase = 'card';
		await sleep(1000);
		if (!live()) return;

		phase = 'type';
		if (reducedMotion()) typed = word;
		else
			for (const ch of word) {
				typed += ch;
				await sleep(70);
				if (!live()) return;
			}
		await sleep(350);

		phase = 'stretch';
		ring(true);
		const v = await lock(word, onround);
		ring(false);
		if (!live()) return;
		deriveMs = v.deriveMs;
		key = hex(v.kek);
		await sleep(1300);
		if (!live()) return;

		phase = 'lock';
		await scramble(v.data);
		if (!live()) return;
		locked = true;
		await sleep(1100);
		if (!live()) return;

		phase = 'break';
		const list = [...WRONG, tweak(word)].filter((g, i, a) => g !== word && a.indexOf(g) === i);
		for (const g of list) {
			const i = guesses.push({
				pw: g,
				note: g === tweak(word) ? 'your password, one letter changed' : '',
				key: '',
				bits: 0,
				state: 'run',
				err: '',
				ms: 0
			});
			ring(true);
			const r = await attempt(v, g, onround);
			ring(false);
			if (!live()) return;
			const row = guesses[i - 1]!;
			row.key = hex(r.kek);
			row.bits = bitsDiff(r.kek, v.kek);
			row.state = 'fail';
			row.err = r.error ?? 'none';
			row.ms = r.deriveMs + r.tryMs;
			await sleep(700);
			if (!live()) return;
		}
		if (push) {
			const t0 = performance.now();
			const ok = await unlockSrv(v);
			if (!live()) return;
			srv = { ok, ms: performance.now() - t0 };
			await sleep(1200);
			if (!live()) return;
		}

		phase = 'open';
		ring(true);
		const t0 = performance.now();
		const r = await attempt(v, word, onround);
		ring(false);
		if (!live()) return;
		const card = JSON.parse(await unlock(v, r.kek)) as typeof CARD;
		openMs = performance.now() - t0;
		await scramble(fmtCard(card));
		if (!live()) return;
		locked = false;
		phase = 'done';
		busy = false;
	}

	async function still() {
		const v: Vault = await lock(DEFAULT_PW);
		if (phase !== 'idle') return;
		deriveMs = v.deriveMs;
		key = hex(v.kek);
		after = v.data;
		phase = 'still';
	}

	function setSel(n: number) {
		if (sel === n) return;
		sel = n;
		if (played && !reducedMotion()) run();
	}

	onMount(() => {
		raf = requestAnimationFrame(frame);
		if (reducedMotion()) still();
		const io = new IntersectionObserver(
			(es) => {
				visible = es.some((e) => e.isIntersecting);
				if (visible && !played && !reducedMotion()) run();
			},
			{ threshold: 0.35 }
		);
		if (root) io.observe(root);
		return () => {
			gen++;
			cancelAnimationFrame(raf);
			io.disconnect();
		};
	});
</script>

<section class="band tint" aria-labelledby="vault-h">
	<div class="wrap">
		<div class="head" use:rise>
			<h2 id="vault-h">Watch your data get locked</h2>
			<p class="lede">
				A made-up student and the same encryption Skylight uses, running in your browser. Nothing
				here is sent anywhere.
			</p>
		</div>

		<div class="scene" bind:this={root} use:rise={{ y: 22 }}>
			<p class="sr">{summary}</p>

			<div class="ctl">
				<div class="tog" role="group" aria-label="Storage level">
					<button type="button" class:on={!push} aria-pressed={!push} onclick={() => setSel(1)}
						>Account</button
					>
					<button type="button" class:on={push} aria-pressed={push} onclick={() => setSel(2)}
						>With push on</button
					>
				</div>
				<label class="pwf">
					<span>Made-up password</span>
					<input
						type="text"
						bind:value={pwIn}
						maxlength="40"
						autocomplete="off"
						autocapitalize="off"
						spellcheck="false"
						aria-describedby="vault-pw-note"
					/>
				</label>
				<button type="button" class="btn" disabled={busy} onclick={run}>
					{phase === 'still' ? 'Show it locking' : played ? 'Replay' : 'Play'}
				</button>
			</div>
			<p class="faint pnote" id="vault-pw-note">
				Nothing you type here leaves this page. Make one up, don't use a real password.
			</p>

			<div class="grid">
				<div class="col">
					<div class="derive">
						<svg class="ring" viewBox="0 0 72 72" aria-hidden="true">
							<circle class="trk" cx="36" cy="36" r="30" />
							<circle
								class="arc"
								cx="36"
								cy="36"
								r="30"
								stroke-dasharray={CIRC}
								stroke-dashoffset={CIRC * (1 - shown / TOTAL_ROUNDS)}
							/>
						</svg>
						<div class="dtxt">
							<span class="lab">Password typed</span>
							<span class="pwv num" aria-hidden="true"
								>{typed || '–'}<i class="caret" class:on={phase === 'type'}></i></span
							>
							<span class="lab">PBKDF2-SHA256 rounds</span>
							<span class="num cnt"
								>{fmtN(shown)} / {fmtN(TOTAL_ROUNDS)}{deriveMs ? ` · ${fmtMs(deriveMs)}` : ''}</span
							>
						</div>
					</div>

					<div class="lab">Key made from the password</div>
					<div class="keyb num" class:lit={key !== ''} aria-hidden="true">
						{key || '·'.repeat(64)}
					</div>

					<div class="stored">
						<div class="shead">
							<span class="lab">{locked ? 'Stored form (locked)' : 'Student data'}</span>
							<span class="lk" class:shut={locked}><Icon name="lock" size={16} /></span>
							{#if push}
								<span class="lk srvk" class:shut={locked} title="Server key copy"
									><Icon name="shield" size={16} /></span
								>
							{/if}
						</div>
						<div class="blk" class:ct={locked} aria-hidden="true">
							{#each cells as c, i (i)}<span class:h={hot[i]}>{c}</span>{/each}
						</div>
						{#if phase === 'still'}
							<div class="lab">After locking</div>
							<div class="blk ct" aria-hidden="true">{after}</div>
						{/if}
					</div>
				</div>

				<div class="col">
					<div class="shead">
						<span class="lab">Break-in attempts</span>
						<span class="num cnt"
							>{guesses.length}
							{guesses.length === 1 ? 'guess' : 'guesses'} · {(spent / 1000).toFixed(2)} s</span
						>
					</div>
					{#if !guesses.length}
						<p class="faint empty">Wrong guesses show up here once the data is locked.</p>
					{/if}
					<ol class="gl">
						{#each guesses as g, i (i)}
							<li class="g" class:run={g.state === 'run'}>
								<div class="gh">
									<span class="num gp">{g.pw}</span>
									{#if g.note}<span class="faint">{g.note}</span>{/if}
								</div>
								{#if g.state === 'run'}
									<p class="muted">Stretching: {fmtN(shown)} of {fmtN(TOTAL_ROUNDS)} rounds</p>
								{:else}
									<div class="num gk">{g.key}</div>
									<p class="muted">
										{g.bits} of 256 key bits differ from the real key. Trying it: failed, {g.err},
										no data returned. Cost {fmtMs(g.ms)}.
									</p>
								{/if}
							</li>
						{/each}
					</ol>
					{#if srv}
						<p class="srvn">
							The other way in: the server secret opened the second key copy in {fmtMs(srv.ms)}, no
							password needed. That takes the database and the server secret together.
						</p>
					{/if}
					{#if phase === 'done'}
						<p class="ok">
							The right password: opened in {fmtMs(openMs)}, and the data came back whole.
						</p>
					{/if}
				</div>
			</div>

			<p class="stat" aria-live="polite">{status}</p>
		</div>

		<div class="cap" use:rise={{ y: 12 }}>
			<p>
				A wrong password doesn't get you something close, it gets you nothing. The only way in is
				guessing, and each guess costs the full 600,000 rounds. A long, unusual password makes that
				hopeless. A short common one is still a risk.
			</p>
			<p>
				With push on, I keep a second copy of your key locked with a server secret. Someone with
				both the database and that secret wouldn't need your password.
			</p>
		</div>
	</div>
</section>

<style>
	.scene {
		display: grid;
		gap: 14px;
		padding: 16px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		min-width: 0;
	}
	.ctl {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 12px;
	}
	.tog {
		display: inline-flex;
		padding: 3px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface-2);
	}
	.tog button {
		padding: 7px 14px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--text-2);
		font: inherit;
		font-size: 0.85rem;
		font-weight: 500;
		cursor: pointer;
		transition:
			background 0.2s ease,
			color 0.2s ease;
	}
	.tog button.on {
		background: var(--text);
		color: var(--bg);
	}
	.tog button:focus-visible,
	.pwf input:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}
	.pwf {
		display: grid;
		gap: 4px;
		flex: 1 1 200px;
		min-width: 0;
		font-size: 0.8rem;
		color: var(--text-3);
	}
	.pwf input {
		width: 100%;
		min-width: 0;
		padding: 9px 12px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
	}
	.pnote {
		font-size: 0.8rem;
	}
	.grid {
		display: grid;
		gap: 20px;
		min-width: 0;
	}
	.col {
		display: grid;
		gap: 10px;
		align-content: start;
		min-width: 0;
	}
	.lab {
		font-size: 0.75rem;
		color: var(--text-3);
		letter-spacing: 0.02em;
	}
	.num {
		font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
		font-variant-numeric: tabular-nums;
	}
	.derive {
		display: flex;
		align-items: center;
		gap: 16px;
	}
	.ring {
		flex: none;
		width: 72px;
		height: 72px;
		rotate: -90deg;
	}
	.ring circle {
		fill: none;
		stroke-width: 5;
	}
	.trk {
		stroke: var(--border);
	}
	.arc {
		stroke: var(--accent);
		stroke-linecap: round;
		filter: drop-shadow(0 0 4px color-mix(in srgb, var(--accent) 60%, transparent));
	}
	.dtxt {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.pwv {
		font-size: 1rem;
		min-height: 1.4em;
		overflow-wrap: anywhere;
	}
	.cnt {
		font-size: 0.85rem;
		color: var(--text-2);
	}
	.caret {
		display: inline-block;
		width: 2px;
		height: 1em;
		margin-left: 2px;
		vertical-align: -0.12em;
		background: transparent;
	}
	.caret.on {
		background: var(--text);
	}
	.keyb {
		padding: 10px 12px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--text-3);
		font-size: 0.78rem;
		line-height: 1.5;
		overflow-wrap: anywhere;
		transition:
			color 0.4s ease,
			box-shadow 0.4s ease,
			border-color 0.4s ease;
	}
	.keyb.lit {
		color: var(--accent);
		border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
		box-shadow: 0 0 18px color-mix(in srgb, var(--accent) 30%, transparent);
	}
	.stored {
		display: grid;
		gap: 8px;
	}
	.shead {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.shead .cnt {
		margin-left: auto;
	}
	.lk {
		display: inline-grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 8px;
		border: 1px solid var(--border);
		color: var(--text-3);
		transition:
			color 0.4s ease,
			border-color 0.4s ease,
			box-shadow 0.4s ease;
	}
	.lk.shut {
		color: var(--good);
		border-color: color-mix(in srgb, var(--good) 55%, var(--border));
		box-shadow: 0 0 12px color-mix(in srgb, var(--good) 28%, transparent);
	}
	.srvk.shut {
		color: var(--warn);
		border-color: color-mix(in srgb, var(--warn) 55%, var(--border));
		box-shadow: 0 0 12px color-mix(in srgb, var(--warn) 28%, transparent);
	}
	.blk {
		min-height: 9.5rem;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
		font-size: 0.8rem;
		line-height: 1.55;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.blk.ct {
		color: var(--text-2);
	}
	.blk .h {
		color: var(--text-3);
	}
	.gl {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 10px;
	}
	.g {
		display: grid;
		gap: 6px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		font-size: 0.82rem;
		line-height: 1.5;
	}
	.g.run {
		border-color: var(--text-3);
	}
	.g p {
		margin: 0;
	}
	.gh {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 10px;
	}
	.gp {
		color: var(--bad);
		font-size: 0.9rem;
	}
	.gk {
		font-size: 0.72rem;
		color: var(--text-3);
		overflow-wrap: anywhere;
	}
	.empty {
		font-size: 0.85rem;
	}
	.srvn {
		padding: 12px;
		border: 1px solid color-mix(in srgb, var(--warn) 55%, var(--border));
		border-radius: 10px;
		font-size: 0.85rem;
		line-height: 1.5;
		color: var(--text-2);
	}
	.ok {
		padding: 12px;
		border: 1px solid color-mix(in srgb, var(--good) 55%, var(--border));
		border-radius: 10px;
		font-size: 0.85rem;
		line-height: 1.5;
		color: var(--text);
	}
	.stat {
		min-height: 1.5em;
		font-size: 0.88rem;
		color: var(--text-2);
	}
	.cap {
		display: grid;
		gap: 10px;
		margin-top: 18px;
		max-width: 70ch;
		color: var(--text-2);
		line-height: 1.6;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@media (min-width: 860px) {
		.scene {
			padding: 22px;
		}
		.grid {
			grid-template-columns: 1fr 1fr;
			gap: 28px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tog button,
		.keyb,
		.lk {
			transition: none;
		}
	}
</style>
