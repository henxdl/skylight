// the security story in three.js, scroll position t (one unit per step) poses every object
import * as THREE from 'three';
import { CALCULUS, ENGLISH, PHYSICS } from './sample';

export interface StoryView {
	set(t: number): void;
	active(on: boolean): void;
	theme(): void;
	destroy(): void;
}

interface Palette {
	surf: string;
	text: string;
	text2: string;
	text3: string;
	edge: string;
	accent: string;
	good: string;
	warn: string;
	bad: string;
	font: string;
}

type Draw = (g: CanvasRenderingContext2D, w: number, h: number, p: Palette) => void;

const FOV = 30;
// scene extent that must stay in frame, narrow stages pull the camera back
const HALF_W = 2.9;
const HALF_H = 2.2;
// motion runs ahead of scroll so a step's change has landed once its text is centred
const LEAD = 0.85;
const FOCUS: ReadonlyArray<readonly [number, number]> = [
	[0, 0.1],
	[0.3, 0.1],
	[0.2, 0.1],
	[-0.15, 0],
	[0.1, 0],
	[0, -0.5],
	[0.2, -0.5],
	[0.5, -0.4]
];
const CARD = { w: 1.9, h: 1 };
const TILE = { w: 1.9, h: 0.5 };
const COURSES = [CALCULUS, PHYSICS, ENGLISH].map((c): readonly [string, string] => [c.name, c.nw2.toFixed(1)]);
const TILE_Y = [0.1, -0.5, -1.1];
const VAULT = { w: 2.4, h: 3.4, d: 0.7, y: 0.08 };
const ENV = { w: 1.4, h: 0.7, d: 0.5 };
const RING = { x: 1.6, y: 0.1, r: 0.55 };
const SKY = { x: 2.2, y: 0.2 };
// keys have the tip at the origin, so one placed at a box's right face reaches into it
const KEY_LEN = 1.18;
const DOTS = 24;
const FLOW = 8;
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const ease = (x: number): number => x * x * (3 - 2 * x);
const seg = (u: number, a: number, b: number): number => ease(clamp01((u - a) / (b - a)));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const junk = (n: number): string =>
	Array.from({ length: n }, () => GLYPHS[(Math.random() * GLYPHS.length) | 0]).join('');

function palette(): Palette {
	const cs = getComputedStyle(document.documentElement);
	const v = (n: string, f: string): string => cs.getPropertyValue(n).trim() || f;
	return {
		surf: v('--surface-2', '#1a1a1e'),
		text: v('--text', '#ececee'),
		text2: v('--text-2', '#a2a2aa'),
		text3: v('--text-3', '#85858e'),
		edge: v('--border-strong', '#62626c'),
		accent: v('--accent', '#ececee'),
		good: v('--good', '#4cc274'),
		warn: v('--warn', '#e0a23a'),
		bad: v('--bad', '#ef6a5b'),
		font: v('--font', 'system-ui, sans-serif')
	};
}

function color(css: string): THREE.Color {
	const c = new THREE.Color();
	try {
		c.setStyle(css);
	} catch {
		/* unparseable token, white still reads on every theme's canvas */
	}
	return c;
}

function plate(g: CanvasRenderingContext2D, w: number, h: number, p: Palette, r: number) {
	g.fillStyle = p.surf;
	g.strokeStyle = p.edge;
	g.lineWidth = 3;
	g.beginPath();
	g.roundRect(3, 3, w - 6, h - 6, r);
	g.fill();
	g.stroke();
}

function text(
	g: CanvasRenderingContext2D,
	s: string,
	x: number,
	y: number,
	size: number,
	fill: string,
	font: string,
	weight = 500,
	align: CanvasTextAlign = 'left'
) {
	g.fillStyle = fill;
	g.font = `${weight} ${size}px ${font}`;
	g.textAlign = align;
	g.textBaseline = 'alphabetic';
	g.fillText(s, x, y);
}

export function mountStory(host: HTMLElement, still: boolean): StoryView | null {
	let renderer: THREE.WebGLRenderer;
	try {
		renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
	} catch {
		return null;
	}
	renderer.setClearColor(0x000000, 0);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	host.appendChild(renderer.domElement);

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
	const root = new THREE.Group();
	scene.add(root);
	scene.add(new THREE.AmbientLight(0xffffff, 1.2));
	const sun = new THREE.DirectionalLight(0xffffff, 1.8);
	sun.position.set(3, 4, 6);
	scene.add(sun);

	const painters: Array<(p: Palette) => void> = [];
	const themed: Array<(p: Palette) => void> = [];

	function face(w: number, h: number, draw: Draw, order = 1) {
		const W = 640;
		const H = Math.round((W * h) / w);
		const cv = document.createElement('canvas');
		cv.width = W;
		cv.height = H;
		const g = cv.getContext('2d');
		if (!g) throw new Error('no 2d canvas');
		const t = new THREE.CanvasTexture(cv);
		t.colorSpace = THREE.SRGBColorSpace;
		t.anisotropy = 4;
		const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
		mesh.renderOrder = order;
		painters.push((p) => {
			g.clearRect(0, 0, W, H);
			draw(g, W, H, p);
			t.needsUpdate = true;
		});
		return { mesh, mat };
	}

	function label(s: string, w: number) {
		return face(
			w,
			w * 0.18,
			(g, W, H, p) => text(g, s, W / 2, H * 0.7, H * 0.55, p.text3, p.font, 500, 'center'),
			3
		);
	}

	function cage(w: number, h: number, d: number) {
		const geo = new THREE.BoxGeometry(w, h, d);
		const fill = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
		const line = new THREE.LineBasicMaterial({ transparent: true });
		const g = new THREE.Group();
		const m = new THREE.Mesh(geo, fill);
		const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo), line);
		m.renderOrder = 2;
		l.renderOrder = 2;
		g.add(m, l);
		themed.push((p) => fill.color.copy(color(p.surf)));
		return { g, fill, line };
	}

	const shaft = new THREE.CylinderGeometry(0.045, 0.045, 0.78, 20)
		.rotateZ(Math.PI / 2)
		.translate(0.39, 0, 0);
	const tooth1 = new THREE.BoxGeometry(0.07, 0.16, 0.06).translate(0.1, -0.09, 0);
	const tooth2 = new THREE.BoxGeometry(0.07, 0.11, 0.06).translate(0.24, -0.065, 0);
	const bow = new THREE.TorusGeometry(0.2, 0.06, 16, 48).translate(0.98, 0, 0);

	function key(tone: keyof Palette) {
		const mat = new THREE.MeshStandardMaterial({
			metalness: 0.35,
			roughness: 0.35,
			transparent: true
		});
		const g = new THREE.Group();
		for (const geo of [shaft, tooth1, tooth2, bow]) g.add(new THREE.Mesh(geo, mat));
		g.renderOrder = 4;
		root.add(g);
		themed.push((p) => {
			const c = color(p[tone]);
			mat.color.copy(c);
			mat.emissive.copy(c).multiplyScalar(0.35);
		});
		return { g, mat };
	}

	const vault = new THREE.Group();
	root.add(vault);
	const card = face(CARD.w, CARD.h, (g, W, H, p) => {
		plate(g, W, H, p, 34);
		text(g, 'Skyward login', 44, H * 0.24, 30, p.text3, p.font);
		text(g, 's.rivera4821', 44, H * 0.52, 58, p.text, p.font, 600);
		text(g, '••••••••••', 44, H * 0.8, 46, p.text2, MONO);
	});
	const cardJunk = [junk(24), junk(24), junk(24), junk(24)];
	const cardX = face(
		CARD.w,
		CARD.h,
		(g, W, H, p) => {
			plate(g, W, H, p, 34);
			cardJunk.forEach((s, i) => text(g, s, 44, H * (0.24 + i * 0.19), 34, p.text3, MONO));
		},
		1.5
	);
	card.mesh.position.set(0, 1, 0);
	cardX.mesh.position.set(0, 1, 0.002);
	vault.add(card.mesh, cardX.mesh);

	const tiles = COURSES.map(([n, v], i) => {
		const r = face(TILE.w, TILE.h, (g, W, H, p) => {
			plate(g, W, H, p, 30);
			text(g, n, 40, H * 0.62, 40, p.text, p.font);
			text(g, v, W - 40, H * 0.64, 46, p.text, MONO, 500, 'right');
		});
		const s = junk(22);
		const x = face(
			TILE.w,
			TILE.h,
			(g, W, H, p) => {
				plate(g, W, H, p, 30);
				text(g, s, 40, H * 0.62, 36, p.text3, MONO);
			},
			1.5
		);
		vault.add(r.mesh, x.mesh);
		return { r, x, y: TILE_Y[i]! };
	});

	const box = cage(VAULT.w, VAULT.h, VAULT.d);
	box.g.position.y = VAULT.y;
	vault.add(box.g);

	const pill = face(1.5, 0.42, (g, W, H, p) => {
		plate(g, W, H, p, H / 2);
		text(g, 'Skylight password', 54, H * 0.4, 30, p.text3, p.font);
		text(g, '•••••••••', 54, H * 0.78, 44, p.text, MONO);
	});
	root.add(pill.mesh);

	const sky = face(1.5, 1.9, (g, W, H, p) => {
		plate(g, W, H, p, 40);
		text(g, 'Skyward', 50, 110, 62, p.text, p.font, 600);
		g.fillStyle = p.edge;
		for (let i = 0; i < 5; i++) {
			g.globalAlpha = 0.55;
			g.beginPath();
			g.roundRect(50, 190 + i * 112, 300 - (i % 2) * 70, 34, 17);
			g.roundRect(W - 150, 190 + i * 112, 100, 34, 17);
			g.fill();
		}
		g.globalAlpha = 1;
	});
	sky.mesh.position.set(SKY.x, SKY.y, 0);
	root.add(sky.mesh);

	const dotGeo = new THREE.SphereGeometry(0.035, 12, 8);
	const flowMat = new THREE.MeshBasicMaterial({ transparent: true });
	const flow = new THREE.InstancedMesh(dotGeo, flowMat, FLOW);
	const ringMat = new THREE.MeshBasicMaterial({ transparent: true });
	const ring = new THREE.Mesh(new THREE.TorusGeometry(RING.r, 0.025, 12, 96), ringMat);
	ring.position.set(RING.x, RING.y, 0);
	const orbit = new THREE.InstancedMesh(dotGeo, ringMat, DOTS);
	const rounds = label('600,000 rounds', 1.4);
	rounds.mesh.position.set(RING.x, RING.y - RING.r - 0.25, 0);
	root.add(flow, ring, orbit, rounds.mesh);
	themed.push((p) => {
		flowMat.color.copy(color(p.text2));
		ringMat.color.copy(color(p.accent));
	});

	const pkey = key('accent');
	const dkey = key('good');
	const dkey2 = key('good');
	const skey = key('warn');
	const wrong = [key('bad'), key('bad'), key('bad')];

	const env = cage(ENV.w, ENV.h, ENV.d);
	const env2 = cage(ENV.w, ENV.h, ENV.d);
	root.add(env.g, env2.g);

	const db = new THREE.Group();
	const dbMat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.8 });
	const dbLine = new THREE.LineBasicMaterial({ transparent: true });
	const disc = new THREE.CylinderGeometry(2, 2, 0.16, 72);
	const rim = new THREE.EdgesGeometry(disc, 30);
	for (let i = 0; i < 3; i++) {
		const m = new THREE.Mesh(disc, dbMat);
		const l = new THREE.LineSegments(rim, dbLine);
		m.position.y = l.position.y = -1.75 - i * 0.25;
		db.add(m, l);
	}
	db.position.x = -0.2;
	root.add(db);
	themed.push((p) => {
		dbMat.color.copy(color(p.surf));
		dbLine.color.copy(color(p.edge));
	});
	const dbLab = label('Database', 1.3);
	const pkLab = label('Never stored', 1.3);
	const skLab = label('Server secret', 1.3);
	root.add(dbLab.mesh, pkLab.mesh, skLab.mesh);

	let pal = palette();
	const edge = new THREE.Color();
	const tone = {
		good: new THREE.Color(),
		accent: new THREE.Color(),
		warn: new THREE.Color(),
		bad: new THREE.Color()
	};
	function retheme() {
		pal = palette();
		for (const f of painters) f(pal);
		for (const f of themed) f(pal);
		edge.copy(color(pal.edge));
		for (const k of ['good', 'accent', 'warn', 'bad'] as const) tone[k].copy(color(pal[k]));
	}
	retheme();

	function fade(o: THREE.Object3D, mats: ReadonlyArray<THREE.Material>, a: number) {
		o.visible = a > 0.005;
		for (const m of mats) m.opacity = a;
	}

	function fadeCage(c: ReturnType<typeof cage>, a: number) {
		c.g.visible = a > 0.005;
		c.fill.opacity = 0.16 * a;
		c.line.opacity = a;
	}

	const dummy = new THREE.Object3D();

	function pose(u: number, k: number) {
		const toCol = seg(u, 0.9, 1.4);
		const sink = seg(u, 5, 5.7);
		vault.position.set(
			mix(mix(0, -1.5, toCol), -1.25, sink),
			mix(mix(-0.45, 0, toCol), -0.78, sink),
			0
		);
		vault.scale.setScalar(mix(1.1, 1, toCol) * mix(1, 0.5, sink));

		const skyA = seg(u, 0.85, 1.1) * (1 - seg(u, 1.95, 2.25));
		fade(sky.mesh, [sky.mat], skyA);
		sky.mesh.scale.setScalar(mix(0.9, 1, skyA));

		const flowA = seg(u, 0.95, 1.1) * (1 - seg(u, 1.3, 1.45));
		flow.visible = flowA > 0.005;
		for (let i = 0; i < FLOW; i++) {
			const f = (i / FLOW + k * 0.5) % 1;
			dummy.position.set(
				mix(-0.5, SKY.x - 0.75, f),
				mix(1, 0.6, f) + Math.sin(f * Math.PI) * 0.35,
				0.05
			);
			dummy.scale.setScalar(flowA);
			dummy.updateMatrix();
			flow.setMatrixAt(i, dummy.matrix);
		}
		flow.instanceMatrix.needsUpdate = true;

		const cs = seg(u, 3.3, 3.6);
		fade(card.mesh, [card.mat], 1 - cs);
		fade(cardX.mesh, [cardX.mat], cs);
		tiles.forEach((tl, i) => {
			const a = 1.2 + i * 0.12;
			const f = seg(u, a, a + 0.4);
			const show = seg(u, a, a + 0.1);
			const s = seg(u, 3.35 + i * 0.07, 3.65 + i * 0.07);
			for (const m of [tl.r.mesh, tl.x.mesh]) {
				m.position.set(mix(SKY.x + 1.5, 0, f), mix(SKY.y, tl.y, f), m === tl.x.mesh ? 0.002 : 0);
				m.scale.setScalar(mix(0.5, 1, f));
			}
			fade(tl.r.mesh, [tl.r.mat], show * (1 - s));
			fade(tl.x.mesh, [tl.x.mat], show * s);
		});

		const into = seg(u, 2, 2.5);
		pill.mesh.position.set(
			mix(mix(0, 0.6, toCol), RING.x, into),
			mix(mix(-0.3, -1.6, toCol), RING.y, into),
			0.05
		);
		pill.mesh.scale.setScalar(mix(mix(1.1, 0.8, toCol), 0.12, into));
		fade(pill.mesh, [pill.mat], 1 - seg(u, 2.3, 2.6));

		const ringA = seg(u, 1.9, 2.2) * (1 - seg(u, 2.7, 3));
		ring.visible = orbit.visible = ringA > 0.005;
		ringMat.opacity = ringA;
		ring.rotation.set(0.35, 0, k * 1.2 + u * 3);
		const spin = k * (1.5 + 4 * seg(u, 2, 2.6)) + u * 6;
		for (let i = 0; i < DOTS; i++) {
			const a = (i / DOTS) * Math.PI * 2 + spin;
			dummy.position.set(
				RING.x + Math.cos(a) * RING.r,
				RING.y + Math.sin(a) * RING.r * 0.94,
				Math.sin(a) * 0.2
			);
			dummy.scale.setScalar(ringA * (0.6 + 0.4 * ((i % 3) / 2)));
			dummy.updateMatrix();
			orbit.setMatrixAt(i, dummy.matrix);
		}
		orbit.instanceMatrix.needsUpdate = true;
		fade(rounds.mesh, [rounds.mat], ringA);

		const boxA = seg(u, 3, 3.4);
		fadeCage(box, boxA);
		box.g.scale.setScalar(mix(1.2, 1, boxA));
		box.line.color.copy(edge).lerp(tone.good, seg(u, 3.6, 3.85));

		const envA = seg(u, 4.3, 4.6);
		const ex = 0.9;
		const ey = mix(-0.2, -0.95, sink);
		const es = mix(1, 0.7, sink);
		env.g.position.set(ex, ey, 0);
		env.g.scale.setScalar(es * mix(1.15, 1, envA));
		fadeCage(env, envA);
		const face0 = ex + (ENV.w / 2) * es + 0.03;

		const dIn = seg(u, 3.3, 3.7);
		const dMove = seg(u, 4, 4.4);
		const vx = vault.position.x + (VAULT.w / 2) * vault.scale.x + 0.03;
		const vy = vault.position.y + 0.05 * vault.scale.x;
		dkey.g.position.set(
			mix(mix(0.4, vx, dIn), ex - 0.55 * es, dMove),
			mix(mix(0.75, vy, dIn), ey, dMove),
			0.1
		);
		dkey.g.scale.setScalar(seg(u, 3, 3.3) * mix(1, es, dMove));
		dkey.g.rotation.z = (1 - seg(u, 3, 3.4)) * 1.4;
		fade(dkey.g, [dkey.mat], seg(u, 3, 3.2));

		const born = seg(u, 2.4, 2.8);
		const aside = seg(u, 3, 3.4);
		const lockP = seg(u, 4.4, 4.8);
		const away = seg(u, 5, 5.5);
		let px = mix(RING.x - KEY_LEN / 2, 1.6, aside);
		let py = mix(RING.y, 1.35, aside);
		let ps = mix(1, 0.7, aside);
		let pa = mix(1, 0.55, aside);
		px = mix(px, face0, lockP);
		py = mix(py, ey, lockP);
		ps = mix(ps, 1, lockP);
		pa = mix(pa, 1, lockP);
		px = mix(px, 2.05, away);
		py = mix(py, 1.25, away);
		ps = mix(ps, 0.7, away);
		pa = mix(pa, 0.3, away);
		pkey.g.position.set(px, py, 0.1);
		pkey.g.scale.setScalar(ps * mix(0.2, 1, born));
		pkey.g.rotation.z = (1 - born) * 2.5 + 0.35 * aside * (1 - lockP) + 0.3 * away;
		fade(pkey.g, [pkey.mat], pa * seg(u, 2.4, 2.6));
		pkLab.mesh.position.set(2.05 + 0.4, 0.92, 0);
		fade(pkLab.mesh, [pkLab.mat], seg(u, 5.3, 5.6));

		const dbA = seg(u, 4.9, 5.3);
		db.visible = dbA > 0.005;
		db.position.y = mix(-0.4, 0, dbA);
		dbMat.opacity = 0.9 * dbA;
		dbLine.opacity = dbA;
		dbLab.mesh.position.set(-0.2, -2.8 + db.position.y, 0.6);
		fade(dbLab.mesh, [dbLab.mat], dbA);

		const gA = seg(u, 6, 6.3) * (1 - seg(u, 6.9, 7.1));
		let hit = 0;
		wrong.forEach((w, i) => {
			const p = (k * 0.45 + i / wrong.length) % 1;
			const near = ease(clamp01(p / 0.45));
			const out = clamp01((p - 0.55) / 0.45);
			const shake = p > 0.45 && p < 0.6 ? Math.sin(p * 120) * 0.05 : 0;
			w.g.position.set(face0 + 1.7 * (1 - near) + out * 0.7, ey - out * 0.3, 0.1);
			w.g.rotation.z = -out * 0.9 + shake;
			w.g.scale.setScalar(es);
			fade(w.g, [w.mat], gA * clamp01(p / 0.1) * (1 - out) ** 2);
			hit = Math.max(hit, 1 - Math.abs(p - 0.52) / 0.1);
		});
		env.line.color.copy(edge).lerp(tone.accent, seg(u, 4.65, 4.8));
		env.line.color.lerp(tone.bad, clamp01(hit) * gA);

		const e2A = seg(u, 7, 7.3);
		const e2y = -0.35;
		env2.g.position.set(ex, e2y, 0);
		env2.g.scale.setScalar(0.7 * mix(1.15, 1, e2A));
		fadeCage(env2, e2A);
		env2.line.color.copy(edge).lerp(tone.warn, seg(u, 7.5, 7.7));
		dkey2.g.position.set(ex - 0.55 * 0.7, e2y, 0.1);
		dkey2.g.scale.setScalar(0.7 * e2A);
		fade(dkey2.g, [dkey2.mat], e2A);
		const skIn = seg(u, 7.2, 7.6);
		skey.g.position.set(mix(2.7, ex + (ENV.w / 2) * 0.7 + 0.03, skIn), mix(0.45, e2y, skIn), 0.1);
		skey.g.scale.setScalar(0.7);
		skey.g.rotation.z = (1 - skIn) * 0.6;
		fade(skey.g, [skey.mat], seg(u, 7.2, 7.4));
		skLab.mesh.position.set(1.85, -0.75, 0);
		fade(skLab.mesh, [skLab.mat], seg(u, 7.4, 7.7));
	}

	let target = 0;
	let cur = 0;
	let on = false;
	let raf = 0;
	let k = 0;
	let last = performance.now();

	function layout() {
		const w = Math.max(1, host.clientWidth);
		const h = Math.max(1, host.clientHeight);
		renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
	}

	function draw() {
		const u = cur + LEAD;
		pose(u, k);
		const i = Math.min(FOCUS.length - 1, Math.max(0, Math.floor(cur)));
		const j = Math.min(FOCUS.length - 1, i + 1);
		const f = ease(clamp01(cur - i));
		const a = FOCUS[i]!;
		const b = FOCUS[j]!;
		const fx = mix(a[0], b[0], f);
		const fy = mix(a[1], b[1], f);
		const tan = Math.tan((FOV * Math.PI) / 360);
		// squarer stages show the box edges in perspective, so they need a little more room
		const hw = camera.aspect < 1.2 ? HALF_W * 1.1 : HALF_W;
		const dist = Math.max(HALF_H / tan, hw / (tan * camera.aspect));
		camera.position.set(fx, fy + 0.2, dist);
		camera.lookAt(fx, fy, 0);
		root.rotation.y = still ? 0 : Math.sin(k * 0.35) * 0.06;
		root.rotation.x = still ? 0 : Math.sin(k * 0.27) * 0.025;
		renderer.render(scene, camera);
	}

	function frame() {
		raf = 0;
		const n = performance.now();
		if (!still) k += Math.min(0.05, (n - last) / 1000);
		last = n;
		cur = still ? target : cur + (target - cur) * 0.12;
		if (Math.abs(target - cur) < 0.0005) cur = target;
		draw();
		if (on && !still) raf = requestAnimationFrame(frame);
	}

	function kick() {
		if (raf) return;
		last = performance.now();
		raf = requestAnimationFrame(frame);
	}

	const ro = new ResizeObserver(() => {
		layout();
		draw();
	});
	ro.observe(host);
	layout();

	return {
		set(t) {
			target = still ? Math.round(t) : t;
			kick();
		},
		active(next) {
			on = next;
			if (on) kick();
		},
		theme() {
			retheme();
			kick();
		},
		destroy() {
			cancelAnimationFrame(raf);
			ro.disconnect();
			scene.traverse((o) => {
				if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
					o.geometry.dispose();
					const ms: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
					for (const m of ms) {
						if (m instanceof THREE.MeshBasicMaterial) m.map?.dispose();
						m.dispose();
					}
				}
			});
			renderer.dispose();
			renderer.domElement.remove();
		}
	};
}
