// dopamine mode easter egg: typing the word anywhere toggles a gameplay video behind the page
import { trackFeature } from './analytics';

export type Clip = 'minecraft' | 'subway' | 'sand' | 'gta';

// served from static/dopamine/, short loops kept under the 25 MiB per-file limit of cloudflare pages
// 40s, 720p, no audio; cut from youtube 952ILTHDgC4, i0M4ARe9v0Y, ZtLrNBdXT7M
// sand is EYl9oe3gOKY from 2:22 to 7:01, 30fps to fit the whole run under the limit
// bump CLIP_V when a file changes, edge and browser caches kept 404s from before the files existed
const CLIP_V = 3;
// rate is playback speed, the sand clip drags at normal speed
// contain for the portrait sand clip, cover zooms it until most of it is off screen on a wide window
export const CLIPS: ReadonlyArray<{ id: Clip; label: string; src: string; rate?: number; contain?: boolean }> = [
	{ id: 'minecraft', label: 'Minecraft parkour', src: `/dopamine/minecraft.mp4?v=${CLIP_V}` },
	{ id: 'subway', label: 'Subway Surfers', src: `/dopamine/subway.mp4?v=${CLIP_V}` },
	{ id: 'sand', label: 'Sand cutting', src: `/dopamine/sand.mp4?v=${CLIP_V}`, rate: 1.75, contain: true },
	{ id: 'gta', label: 'GTA 5 ramp', src: `/dopamine/gta.mp4?v=${CLIP_V}` }
];

const WORD = 'dopamine';
// absent means locked, otherwise holds the chosen clip
const KEY = 'skylight:dopamine';
// a slower typist still makes it, a stray letter minutes later doesn't count
const PAUSE_MS = 1500;

const isClip = (v: string | null): v is Clip => CLIPS.some((c) => c.id === v);

// on doubles as unlocked: turning it off locks it again, so there is no unlocked-but-off state
export const dopamine = $state<{ on: boolean; clip: Clip; picking: boolean }>({
	on: false,
	clip: 'minecraft',
	picking: false
});

function save(): void {
	try {
		if (dopamine.on) localStorage.setItem(KEY, dopamine.clip);
		else localStorage.removeItem(KEY);
	} catch {
		/* blocked storage, it stays on for this page load only */
	}
}

// browser only, from the root layout's onMount so ssr and prerender never touch storage
export function loadDopamine(): void {
	let v: string | null = null;
	try {
		v = localStorage.getItem(KEY);
	} catch {
		/* blocked, stays locked */
	}
	dopamine.on = isClip(v);
	if (isClip(v)) dopamine.clip = v;
}

export function unlockDopamine(): void {
	dopamine.on = true;
	dopamine.picking = true;
	save();
	trackFeature('dopamine-on');
}

// wipes the setting entirely, the next unlock starts from the default clip
export function lockDopamine(): void {
	dopamine.on = false;
	dopamine.picking = false;
	dopamine.clip = 'minecraft';
	save();
	trackFeature('dopamine-off');
}

export function pickClip(c: Clip): void {
	dopamine.clip = c;
	save();
	trackFeature(`dopamine-${c}`);
}

export function closePicker(): void {
	dopamine.picking = false;
}

let buf = '';
let last = 0;

function typing(t: EventTarget | null): boolean {
	if (!(t instanceof HTMLElement)) return false;
	return t.isContentEditable || t.matches('input, textarea, select');
}

// window keydown from the root layout, keeps only the last few letters
export function dopamineKey(e: KeyboardEvent): void {
	if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || typing(e.target)) return;
	if (e.key.length !== 1 || !/[a-z]/i.test(e.key)) return;
	if (e.timeStamp - last > PAUSE_MS) buf = '';
	last = e.timeStamp;
	buf = (buf + e.key.toLowerCase()).slice(-WORD.length);
	if (buf !== WORD) return;
	buf = '';
	if (dopamine.on) lockDopamine();
	else unlockDopamine();
}
