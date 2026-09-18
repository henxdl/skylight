// the home page phone in three.js: real materials under studio lights, the html lock screen rides along
// in css3d behind a depth-only cutout so it shows through the screen opening
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CSS3DObject, CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';
import type { PhonePose } from './phonePose';

export interface PhoneView {
	pose(p: PhonePose): void;
	theme(light: boolean): void;
	destroy(): void;
	readonly slow: boolean;
}

// sizes in units of the bezel png's width (1350px = 1), measured off apple's bezel
const PX = 1 / 1350;
const BODY = { w: 1302 * PX, h: 2717 * PX, r: 240 * PX, d: 0.118 };
const SCREEN = { w: 1206 * PX, h: 2622 * PX, r: 190 * PX };
const BEZEL_H = 2760 * PX;
// css width the html screen is laid out at before css3d scales it into place
const SCREEN_PX = 600;
const FOV = 22;

// back layout as fractions of the body seen from behind (u from left, v from top)
// camera plateau, an anodised block inset from the rails (fractions of the back seen from behind)
const PLATE = {
	u0: 0.045,
	u1: 0.955,
	v0: 0.018,
	v1: 0.296,
	r: 0.13,
	d: 0.036,
	fillet: 0.014,
	edge: 0.012
};
const PANEL = { u0: 0.047, u1: 0.953, v0: 0.326, v1: 0.975, r: 0.1 };
const LENSES = [
	{ u: 0.192, v: 0.094 },
	{ u: 0.192, v: 0.223 },
	{ u: 0.464, v: 0.16 }
];
// barrel outer radius, dark inner bezel, glass, how far it stands proud, radius of the rolled lip
const LENS = { ro: 0.124, rb: 0.084, ri: 0.07, h: 0.072, lipR: 0.018 };
// percent of the bezel png's height, from its top
const BUTTONS: ReadonlyArray<{ side: -1 | 1; top: number; bot: number }> = [
	{ side: -1, top: 17, bot: 22 },
	{ side: -1, top: 25.5, bot: 34.5 },
	{ side: -1, top: 36, bot: 45 },
	{ side: 1, top: 27, bot: 40 },
	{ side: 1, top: 58, bot: 66 }
];

const FINISH = {
	dark: {
		blast: 0x3a3a3f,
		rail: 0x34343a,
		panel: 0x2c2c30,
		barrel: 0x37373c,
		lip: 0x5a5a62,
		bezel: '/marketing/iphone-18-pro-black.webp'
	},
	light: {
		blast: 0xd3d3d7,
		rail: 0xdcdce0,
		panel: 0xe2e2e4,
		barrel: 0xcfcfd4,
		lip: 0xf2f2f5,
		bezel: '/marketing/iphone-18-pro-silver.webp'
	}
};

// rounded rectangle, the top corners can take a different radius from the bottom ones
function rrect(w: number, h: number, r: number, cx = 0, cy = 0, rt = r): THREE.Shape {
	const s = new THREE.Shape();
	const x = cx - w / 2;
	const y = cy - h / 2;
	s.moveTo(x + r, y);
	s.lineTo(x + w - r, y);
	s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
	s.lineTo(x + w, y + h - rt);
	s.absarc(x + w - rt, y + h - rt, rt, 0, Math.PI / 2, false);
	s.lineTo(x + rt, y + h);
	s.absarc(x + rt, y + h - rt, rt, Math.PI / 2, Math.PI, false);
	s.lineTo(x, y + r);
	s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
	return s;
}

// a slab whose outline stays at the shape's size, with rounded edges, centred on z = 0
function slab(shape: THREE.Shape, depth: number, bevel: number): THREE.ExtrudeGeometry {
	const g = new THREE.ExtrudeGeometry(shape, {
		depth: depth - 2 * bevel,
		bevelEnabled: true,
		bevelThickness: bevel,
		bevelSize: bevel,
		bevelOffset: -bevel,
		bevelSegments: 8,
		curveSegments: 48
	});
	g.translate(0, 0, -(depth - 2 * bevel) / 2);
	return g;
}

// back-view coordinates -> model space; seen from behind, x runs the other way
const backX = (u: number) => (0.5 - u) * BODY.w;
const backY = (v: number) => BODY.h / 2 - v * BODY.h;

// camera module: ribbed retaining ring, stepped lens edges, coating arcs, dark pupil
function lensTexture(): THREE.CanvasTexture {
	const c = document.createElement('canvas');
	c.width = c.height = 512;
	const g = c.getContext('2d')!;
	const o = 256;
	g.fillStyle = '#030304';
	g.fillRect(0, 0, 512, 512);
	for (let a = 0; a < 180; a++) {
		const th = (a / 180) * Math.PI * 2;
		g.strokeStyle = a % 2 ? '#0c0c0e' : '#161619';
		g.lineWidth = 3;
		g.beginPath();
		g.moveTo(o + Math.cos(th) * 214, o + Math.sin(th) * 214);
		g.lineTo(o + Math.cos(th) * 252, o + Math.sin(th) * 252);
		g.stroke();
	}
	const rings: ReadonlyArray<[number, string, number]> = [
		[212, '#1a1a1e', 3],
		[178, '#1c1d24', 2],
		[150, '#1f2028', 2],
		[118, '#15161c', 6],
		[92, '#181a24', 2]
	];
	for (const [r, col, w] of rings) {
		g.strokeStyle = col;
		g.lineWidth = w;
		g.beginPath();
		g.arc(o, o, r, 0, Math.PI * 2);
		g.stroke();
	}
	const pupil = g.createRadialGradient(o, o, 0, o, o, 90);
	pupil.addColorStop(0, '#000000');
	pupil.addColorStop(0.7, '#04050a');
	pupil.addColorStop(1, '#0b0c14');
	g.fillStyle = pupil;
	g.beginPath();
	g.arc(o, o, 90, 0, Math.PI * 2);
	g.fill();
	const arc = (r: number, a0: number, a1: number, col: string, w: number) => {
		g.strokeStyle = col;
		g.lineWidth = w;
		g.beginPath();
		g.arc(o, o, r, a0, a1);
		g.stroke();
	};
	arc(130, 3.6, 4.6, 'rgba(150, 110, 255, 0.45)', 10);
	arc(100, 0.4, 1.3, 'rgba(90, 220, 170, 0.3)', 8);
	arc(60, 3.9, 4.4, 'rgba(120, 140, 255, 0.35)', 6);
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 8;
	return t;
}

// fine grey noise, tiled: bead-blasted aluminium and frosted glass both get their matte grain from it
function grain(): THREE.CanvasTexture {
	const c = document.createElement('canvas');
	c.width = c.height = 256;
	const g = c.getContext('2d')!;
	const img = g.createImageData(256, 256);
	for (let i = 0; i < img.data.length; i += 4) {
		const v = 200 + Math.random() * 55;
		img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
		img.data[i + 3] = 255;
	}
	g.putImageData(img, 0, 0);
	const t = new THREE.CanvasTexture(c);
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.repeat.set(14, 14);
	return t;
}

// sweeps a side profile (outward offset, height) around a closed outline, so walls follow the corners
function sweep(
	outline: THREE.Vector2[],
	profile: ReadonlyArray<[number, number]>
): THREE.BufferGeometry {
	const pts = outline.filter((p, i) => i === 0 || p.distanceTo(outline[i - 1]!) > 1e-6);
	if (pts[0]!.distanceTo(pts.at(-1)!) < 1e-6) pts.pop();
	const n = pts.length;
	const pos: number[] = [];
	for (let i = 0; i < n; i++) {
		const a = pts[(i - 1 + n) % n]!;
		const b = pts[(i + 1) % n]!;
		// the outline runs counter-clockwise, so outward is the tangent turned clockwise
		const t = new THREE.Vector2(b.x - a.x, b.y - a.y).normalize();
		const nx = t.y;
		const ny = -t.x;
		const p = pts[i]!;
		for (const [o, h] of profile) pos.push(p.x + nx * o, p.y + ny * o, -h);
	}
	const m = profile.length;
	const idx: number[] = [];
	for (let i = 0; i < n; i++)
		for (let j = 0; j < m - 1; j++) {
			const a = i * m + j;
			const b = ((i + 1) % n) * m + j;
			idx.push(a, a + 1, b, b, a + 1, b + 1);
		}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setIndex(idx);
	g.computeVertexNormals();
	return g;
}

// a product studio for metal and glass to reflect: a big soft panel behind the camera (what flat faces
// pointing at you see), a bright overhead box, a warm strip on the left and a cool one on the right
function studio(renderer: THREE.WebGLRenderer): THREE.Texture {
	const env = new THREE.Scene();
	env.background = new THREE.Color(0x050506);
	const box = (
		w: number,
		h: number,
		color: number,
		pos: [number, number, number],
		look: [number, number, number]
	) => {
		const m = new THREE.Mesh(
			new THREE.PlaneGeometry(w, h),
			new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
		);
		m.position.set(...pos);
		m.lookAt(...look);
		env.add(m);
	};
	box(12, 7, 0x8a8a8e, [0, 1.5, 7], [0, 0, 0]);
	box(7, 3, 0xffffff, [0, 6, 1.5], [0, 0, 0]);
	box(1.2, 6, 0xffc89a, [-5, 0.5, 2], [0, 0, 0]);
	box(1.2, 6, 0xa8ccff, [5, 0.5, -1], [0, 0, 0]);
	box(4, 1, 0x666666, [0, -4, 3], [0, 0, 0]);
	const pmrem = new THREE.PMREMGenerator(renderer);
	const tex = pmrem.fromScene(env, 0.02).texture;
	pmrem.dispose();
	return tex;
}

export async function mountPhone(
	host: HTMLElement,
	box: HTMLElement,
	screen: HTMLElement,
	light: boolean
): Promise<PhoneView> {
	const renderer = new THREE.WebGLRenderer({
		antialias: true,
		alpha: true,
		powerPreference: 'high-performance'
	});
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.setClearColor(0x000000, 0);
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.2;
	renderer.outputColorSpace = THREE.SRGBColorSpace;

	const css = new CSS3DRenderer();
	css.domElement.className = 'css3d';
	host.append(css.domElement, renderer.domElement);

	const scene = new THREE.Scene();
	scene.environment = studio(renderer);
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);

	const key = new THREE.DirectionalLight(0xfff0e0, 3);
	key.position.set(-3, 4, 4);
	const rim = new THREE.DirectionalLight(0x9cc8ff, 1.5);
	rim.position.set(4, 1, -3);
	scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.15));

	const loader = new THREE.TextureLoader();
	const bezels = await Promise.all(
		[FINISH.dark.bezel, FINISH.light.bezel].map(async (u) => {
			const t = await loader.loadAsync(u);
			t.colorSpace = THREE.SRGBColorSpace;
			t.anisotropy = renderer.capabilities.getMaxAnisotropy();
			return t;
		})
	);

	// each finish is its own material, the way the real one is built.
	// bead-blasted aluminium back surround: very matte, grainy, no coat
	const noise = grain();
	const blast = new THREE.MeshPhysicalMaterial({
		metalness: 0.45,
		roughness: 0.82,
		roughnessMap: noise,
		bumpMap: noise,
		bumpScale: 0.35
	});
	// the camera plateau is anodised: smoother than the back, a soft satin sheen in the body colour
	const anodised = new THREE.MeshPhysicalMaterial({
		metalness: 0.8,
		roughness: 0.3,
		clearcoat: 0.35,
		clearcoatRoughness: 0.28,
		bumpMap: noise,
		bumpScale: 0.06
	});
	// the rails are smoother anodised aluminium, so the rounded edges carry a soft highlight
	const rail = new THREE.MeshPhysicalMaterial({ metalness: 0.9, roughness: 0.38 });
	// frosted back glass: no reflection to speak of, a velvety sheen at grazing angles
	const frosted = new THREE.MeshPhysicalMaterial({
		metalness: 0,
		roughness: 0.95,
		bumpMap: noise,
		bumpScale: 0.15,
		sheen: 0.7,
		sheenRoughness: 0.55,
		sheenColor: new THREE.Color(0x6a6a72)
	});
	// lens barrels: matte outer wall, polished chamfered lip, light-swallowing recess
	const barrelMat = new THREE.MeshPhysicalMaterial({ metalness: 0.85, roughness: 0.32 });
	const lip = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.12 });
	const recess = new THREE.MeshStandardMaterial({
		color: 0x050506,
		roughness: 0.6,
		metalness: 0.4
	});
	const antenna = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.7 });
	const optics = new THREE.MeshStandardMaterial({
		map: lensTexture(),
		roughness: 0.5,
		metalness: 0
	});
	// the lens cover: thin coated sapphire, mostly reflection with a blue-violet coating shift
	const sapphire = new THREE.MeshPhysicalMaterial({
		color: 0x000000,
		roughness: 0.03,
		metalness: 0,
		clearcoat: 1,
		clearcoatRoughness: 0.02,
		envMapIntensity: 0.55,
		iridescence: 0.6,
		iridescenceIOR: 1.6,
		iridescenceThicknessRange: [180, 420],
		// reflections only, added on top like real coated glass, so the lens below stays black
		blending: THREE.CustomBlending,
		blendSrc: THREE.OneFactor,
		blendDst: THREE.OneFactor,
		blendSrcAlpha: THREE.ZeroFactor,
		blendDstAlpha: THREE.OneFactor,
		depthWrite: false
	});
	// the flash is a frosted diffuser under clear glass
	const flash = new THREE.MeshPhysicalMaterial({
		color: 0xf1ede4,
		roughness: 0.7,
		clearcoat: 1,
		clearcoatRoughness: 0.03
	});
	const dark = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.1, clearcoat: 1 });
	const front = new THREE.MeshBasicMaterial({
		transparent: true,
		alphaTest: 0.5,
		toneMapped: false
	});
	// cover glass over the html screen: black, so only its reflections are added on top of the page
	const cover = new THREE.MeshPhysicalMaterial({
		color: 0x000000,
		roughness: 0.04,
		metalness: 0,
		clearcoat: 1,
		clearcoatRoughness: 0.02,
		blending: THREE.CustomBlending,
		blendSrc: THREE.OneFactor,
		blendDst: THREE.OneFactor,
		blendSrcAlpha: THREE.ZeroFactor,
		blendDstAlpha: THREE.OneFactor,
		depthWrite: false
	});

	const phone = new THREE.Group();
	scene.add(phone);

	// the body: one rounded slab, its sides are the visible rails
	phone.add(new THREE.Mesh(slab(rrect(BODY.w, BODY.h, BODY.r), BODY.d, 0.03), [blast, rail]));

	// antenna breaks across the rails near each corner
	for (const sx of [-1, 1])
		for (const sy of [-1, 1]) {
			const side = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, BODY.d * 0.62), antenna);
			side.position.set((sx * BODY.w) / 2, sy * (BODY.h / 2 - 0.2), 0);
			const end = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, BODY.d * 0.62), antenna);
			end.position.set(sx * (BODY.w / 2 - 0.22), (sy * BODY.h) / 2, 0);
			phone.add(side, end);
		}

	for (const b of BUTTONS) {
		const top = BEZEL_H / 2 - (b.top / 100) * BEZEL_H;
		const bot = BEZEL_H / 2 - (b.bot / 100) * BEZEL_H;
		const m = new THREE.Mesh(new RoundedBoxGeometry(0.03, top - bot, 0.05, 4, 0.012), rail);
		m.position.set((b.side * BODY.w) / 2 + b.side * 0.004, (top + bot) / 2, 0);
		phone.add(m);
	}

	// front: apple's bezel png, a depth-only cutout where the html screen shows, cover glass on top
	const bezel = new THREE.Mesh(new THREE.PlaneGeometry(1, BEZEL_H), front);
	bezel.position.z = BODY.d / 2 + 0.0015;
	const cut = new THREE.Mesh(
		new THREE.ShapeGeometry(rrect(SCREEN.w, SCREEN.h, SCREEN.r), 32),
		new THREE.MeshBasicMaterial({ colorWrite: false })
	);
	cut.position.z = BODY.d / 2 + 0.001;
	cut.renderOrder = -1;
	const glass = new THREE.Mesh(
		new THREE.ShapeGeometry(rrect(SCREEN.w, SCREEN.h, SCREEN.r), 32),
		cover
	);
	glass.position.z = BODY.d / 2 + 0.002;
	glass.renderOrder = 2;
	phone.add(bezel, cut, glass);

	const html = new CSS3DObject(screen);
	html.scale.setScalar(SCREEN.w / SCREEN_PX);
	html.position.z = BODY.d / 2 + 0.001;
	phone.add(html);
	const was = {
		w: screen.style.width,
		h: screen.style.height,
		l: screen.style.left,
		t: screen.style.top,
		parent: screen.parentElement,
		next: screen.nextSibling
	};
	screen.style.width = `${SCREEN_PX}px`;
	screen.style.height = `${(SCREEN_PX * SCREEN.h) / SCREEN.w}px`;
	screen.style.left = '0';
	screen.style.top = '0';
	screen.style.backfaceVisibility = 'hidden';

	// back: frosted panel, raised plateau with lenses, flash, mic and lidar
	const zb = -BODY.d / 2;
	const facing = (g: THREE.BufferGeometry) => g.rotateY(Math.PI);
	// the plateau: a top cap inset by the rolled edge, and a swept skirt for the fillet, wall and edge
	const pw = (PLATE.u1 - PLATE.u0) * BODY.w;
	const ph = (PLATE.v1 - PLATE.v0) * BODY.h;
	const pcx = backX((PLATE.u0 + PLATE.u1) / 2);
	const pcy = backY((PLATE.v0 + PLATE.v1) / 2);
	const pr = PLATE.r * BODY.w;
	const profile: [number, number][] = [];
	// concave fillet from the back up into the wall
	for (let k = 0; k <= 8; k++) {
		const a = (k / 8) * (Math.PI / 2);
		profile.push([PLATE.fillet * (1 - Math.sin(a)), PLATE.fillet * (1 - Math.cos(a))]);
	}
	// convex roll over the top edge, ending on the cap
	for (let k = 0; k <= 8; k++) {
		const a = (k / 8) * (Math.PI / 2);
		profile.push([
			-PLATE.edge * (1 - Math.cos(a)),
			PLATE.d - PLATE.edge + PLATE.edge * Math.sin(a)
		]);
	}
	const outline = rrect(pw, ph, pr, pcx, pcy).getPoints(24);
	const skirt = new THREE.Mesh(sweep(outline, profile), anodised);
	skirt.position.z = zb;
	const cap = new THREE.Mesh(
		facing(
			new THREE.ShapeGeometry(
				rrect(pw - PLATE.edge * 2, ph - PLATE.edge * 2, pr - PLATE.edge, -pcx, pcy),
				24
			)
		),
		anodised
	);
	cap.position.z = zb - PLATE.d;
	const plate = new THREE.Group();
	plate.add(skirt, cap);
	const panel = new THREE.Mesh(
		facing(
			new THREE.ShapeGeometry(
				rrect((PANEL.u1 - PANEL.u0) * BODY.w, (PANEL.v1 - PANEL.v0) * BODY.h, PANEL.r * BODY.w),
				24
			)
		),
		frosted
	);
	panel.position.set(
		backX((PANEL.u0 + PANEL.u1) / 2),
		backY((PANEL.v0 + PANEL.v1) / 2),
		zb - 0.0012
	);
	phone.add(plate, panel);

	const zp = zb - PLATE.d;
	// lens barrel profile (radius, height out): anodised barrel with rolled lip, polished chamfer, dark
	// inner bezel stepping down to deep-set glass, turned in parts so each has its own finish
	const turned = (pts: ReadonlyArray<[number, number]>) =>
		new THREE.LatheGeometry(
			pts.map(([r, h]) => new THREE.Vector2(r, h)),
			96
		).rotateX(-Math.PI / 2);
	const lipArc: [number, number][] = [];
	for (let k = 0; k <= 8; k++) {
		const a = (k / 8) * (Math.PI / 2);
		lipArc.push([
			LENS.ro - LENS.lipR + Math.cos(a) * LENS.lipR,
			LENS.h - LENS.lipR + Math.sin(a) * LENS.lipR
		]);
	}
	const wall = turned([[LENS.ro, 0], ...lipArc, [LENS.rb + 0.008, LENS.h]]);
	const chamfer = turned([
		[LENS.rb + 0.008, LENS.h],
		[LENS.rb, LENS.h - 0.006]
	]);
	const well = turned([
		[LENS.rb, LENS.h - 0.006],
		[LENS.rb, LENS.h * 0.5],
		[LENS.ri, LENS.h * 0.46]
	]);
	const disc = (r: number) => facing(new THREE.CircleGeometry(r, 64));
	for (const l of LENSES) {
		const x = backX(l.u);
		const y = backY(l.v);
		for (const [geo, mat] of [
			[wall, barrelMat],
			[chamfer, lip],
			[well, recess]
		] as const) {
			const part = new THREE.Mesh(geo, mat);
			part.position.set(x, y, zp);
			phone.add(part);
		}
		const inner = new THREE.Mesh(disc(LENS.ri), optics);
		inner.position.set(x, y, zp - LENS.h * 0.4);
		const cap = new THREE.Mesh(disc(LENS.rb), sapphire);
		cap.position.set(x, y, zp - LENS.h * 0.5);
		cap.renderOrder = 1;
		phone.add(inner, cap);
	}
	const dot = (u: number, v: number, r: number, mat: THREE.Material, out = 0.0015) => {
		const m = new THREE.Mesh(disc(r), mat);
		m.position.set(backX(u), backY(v), zp - out);
		phone.add(m);
	};
	dot(0.815, 0.089, 0.04, barrelMat, 0.002);
	dot(0.815, 0.089, 0.03, flash, 0.003);
	dot(0.815, 0.158, 0.006, dark);
	dot(0.81, 0.225, 0.047, dark, 0.003);

	function theme(isLight: boolean) {
		const f = isLight ? FINISH.light : FINISH.dark;
		blast.color.set(f.blast);
		anodised.color.set(f.rail);
		rail.color.set(f.rail);
		frosted.color.set(f.panel);
		barrelMat.color.set(f.barrel);
		lip.color.set(f.lip);
		front.map = bezels[isLight ? 1 : 0]!;
		front.needsUpdate = true;
	}
	theme(light);

	function layout() {
		const w = host.clientWidth;
		const h = host.clientHeight;
		renderer.setSize(w, h);
		css.setSize(w, h);
		camera.aspect = w / h;
		// distance that makes the bezel's height match the css box the static phone occupies
		camera.position.set(
			0,
			0,
			(BEZEL_H * h) / (box.clientHeight * 2 * Math.tan((FOV * Math.PI) / 360))
		);
		camera.updateProjectionMatrix();
	}

	let last: PhonePose = { ry: 0, rx: 0, rz: 0, y: 0, s: 1 };
	function draw() {
		const d = Math.PI / 180;
		phone.rotation.set(last.rx * d, last.ry * d, last.rz * d, 'YXZ');
		phone.position.y = -last.y * BEZEL_H;
		phone.scale.setScalar(last.s);
		renderer.render(scene, camera);
		css.render(scene, camera);
	}

	layout();
	// time a few full gpu round trips; weak gpus get handed to the pre-rendered frames instead
	const gl = renderer.getContext();
	// the first frame compiles every shader, keep it out of the timing
	renderer.compile(scene, camera);
	draw();
	gl.finish();
	const t0 = performance.now();
	for (let i = 0; i < 4; i++) {
		last = { ry: -180 + i * 45, rx: 8, rz: 6, y: 0.1, s: 0.9 };
		draw();
		gl.finish();
	}
	const slow = (performance.now() - t0) / 4 > 14;

	const ro = new ResizeObserver(() => {
		layout();
		draw();
	});
	ro.observe(host);

	return {
		slow,
		pose(p) {
			last = p;
			draw();
		},
		theme(isLight) {
			theme(isLight);
			draw();
		},
		destroy() {
			ro.disconnect();
			phone.remove(html);
			screen.style.width = was.w;
			screen.style.height = was.h;
			screen.style.left = was.l;
			screen.style.top = was.t;
			screen.style.backfaceVisibility = '';
			screen.style.transform = '';
			screen.style.position = '';
			screen.style.pointerEvents = '';
			screen.style.userSelect = '';
			was.parent?.insertBefore(screen, was.next);
			scene.traverse((o) => {
				if (o instanceof THREE.Mesh) o.geometry.dispose();
			});
			for (const m of [
				blast,
				anodised,
				rail,
				frosted,
				barrelMat,
				lip,
				recess,
				antenna,
				optics,
				sapphire,
				flash,
				dark,
				front,
				cover
			])
				m.dispose();
			noise.dispose();
			for (const t of bezels) t.dispose();
			scene.environment?.dispose();
			renderer.dispose();
			renderer.domElement.remove();
			css.domElement.remove();
		}
	};
}
