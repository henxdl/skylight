// the home page phone in three.js, the html lock screen sits under the canvas and shows through a
// depth-only cutout, mapped onto the projected screen corners each frame
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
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
// css width the html screen is laid out at before mapping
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
	d: 0.027,
	fillet: 0.012,
	edge: 0.01
};
const PANEL = { u0: 0.047, u1: 0.953, v0: 0.326, v1: 0.975, r: 0.1 };
const LENSES = [
	{ u: 0.192, v: 0.094 },
	{ u: 0.192, v: 0.223 },
	{ u: 0.464, v: 0.16 }
];
// barrel outer radius, dark inner bezel, glass, how far it stands proud, radius of the rolled lip
const LENS = { ro: 0.124, rb: 0.086, ri: 0.072, h: 0.034, lipR: 0.011 };
// percent of the bezel png's height, from its top
// action, volume up and down on the left, side button and the flush camera control on the right
const BUTTONS: ReadonlyArray<{ side: -1 | 1; top: number; bot: number; flush?: boolean }> = [
	{ side: -1, top: 17, bot: 22 },
	{ side: -1, top: 25.5, bot: 34.5 },
	{ side: -1, top: 36, bot: 45 },
	{ side: 1, top: 27, bot: 40 },
	{ side: 1, top: 58, bot: 66, flush: true }
];
// buttons stand ~0.7mm proud of the rail and take about a third of its depth; 1mm = 0.0135 here
const BTN = { w: 0.016, d: 0.04, proud: 0.009, edge: 0.005 };

const FINISH = {
	dark: {
		blast: 0x4a4a50,
		rail: 0x55555c,
		plate: 0x3a3a40,
		panel: 0x2a2a2d,
		barrel: 0x4c4c53,
		lip: 0x8a8a92,
		// bezel minus the area outside the body, apple's painted side buttons turn into flat tabs when
		// the phone rotates, and the model has real ones
		bezel: '/marketing/iphone-18-pro-black-face.webp'
	},
	light: {
		blast: 0xb6b6bb,
		rail: 0xd2d2d6,
		plate: 0xc4c4c9,
		panel: 0xd4d4d7,
		barrel: 0xcfcfd4,
		lip: 0xf2f2f5,
		bezel: '/marketing/iphone-18-pro-silver-face.webp'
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
	arc(60, 3.9, 4.4, 'rgba(120, 140, 255, 0.35)', 6);
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 8;
	return t;
}

// the flash's fresnel lens: fine silver rings stepping in to a small warm led
function fresnel(): THREE.CanvasTexture {
	const c = document.createElement('canvas');
	c.width = c.height = 256;
	const g = c.getContext('2d')!;
	g.fillStyle = '#9a9aa0';
	g.fillRect(0, 0, 256, 256);
	for (let r = 128; r > 30; r -= 7) {
		const ring = g.createRadialGradient(128, 128, r - 7, 128, 128, r);
		ring.addColorStop(0, '#6e6e74');
		ring.addColorStop(0.7, '#e6e6ea');
		ring.addColorStop(1, '#8a8a90');
		g.fillStyle = ring;
		g.beginPath();
		g.arc(128, 128, r, 0, Math.PI * 2);
		g.fill();
	}
	const led = g.createRadialGradient(128, 128, 0, 128, 128, 30);
	led.addColorStop(0, '#fff4d8');
	led.addColorStop(0.6, '#d9c89c');
	led.addColorStop(1, '#7a7468');
	g.fillStyle = led;
	g.beginPath();
	g.arc(128, 128, 30, 0, Math.PI * 2);
	g.fill();
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
}

// bead-blast grain as a normal map: blurred noise turned into slopes so each grain catches light
// on one side. uvs here run in model units (~600 device px each), so 512 texels a tile at 4 tiles a
// unit keeps a grain about a device pixel across; much finer and it mipmaps away to flat grey
function grain(): THREE.CanvasTexture {
	const n = 512;
	const h = new Float32Array(n * n);
	for (let i = 0; i < h.length; i++) h[i] = Math.random();
	// two box blur passes each way, wrapping so the tile seams don't show
	const tmp = new Float32Array(n * n);
	for (let pass = 0; pass < 2; pass++) {
		for (let y = 0; y < n; y++)
			for (let x = 0; x < n; x++)
				tmp[y * n + x] =
					(h[y * n + ((x + n - 1) % n)]! + h[y * n + x]! + h[y * n + ((x + 1) % n)]!) / 3;
		for (let y = 0; y < n; y++)
			for (let x = 0; x < n; x++)
				h[y * n + x] =
					(tmp[((y + n - 1) % n) * n + x]! + tmp[y * n + x]! + tmp[((y + 1) % n) * n + x]!) / 3;
	}
	const c = document.createElement('canvas');
	c.width = c.height = n;
	const g = c.getContext('2d')!;
	const img = g.createImageData(n, n);
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) {
			const dx = h[y * n + ((x + 1) % n)]! - h[y * n + ((x + n - 1) % n)]!;
			const dy = h[((y + 1) % n) * n + x]! - h[((y + n - 1) % n) * n + x]!;
			const k = 6;
			const len = Math.hypot(dx * k, dy * k, 1);
			const i = (y * n + x) * 4;
			img.data[i] = ((-dx * k) / len) * 127.5 + 127.5;
			img.data[i + 1] = ((-dy * k) / len) * 127.5 + 127.5;
			img.data[i + 2] = (1 / len) * 127.5 + 127.5;
			img.data[i + 3] = 255;
		}
	g.putImageData(img, 0, 0);
	const t = new THREE.CanvasTexture(c);
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.repeat.set(4, 4);
	return t;
}

// faint anodised cloudiness: soft blobs a few cm across nudging roughness so highlights break up
function mottle(): THREE.CanvasTexture {
	const c = document.createElement('canvas');
	c.width = c.height = 256;
	const g = c.getContext('2d')!;
	g.fillStyle = 'rgb(232 232 232)';
	g.fillRect(0, 0, 256, 256);
	for (let i = 0; i < 70; i++) {
		const x = Math.random() * 256;
		const y = Math.random() * 256;
		const r = 20 + Math.random() * 50;
		const v = Math.random() < 0.5 ? 205 : 255;
		// drawn at the 9 wrapped positions so the tile repeats without a seam
		for (const ox of [-256, 0, 256])
			for (const oy of [-256, 0, 256]) {
				const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
				gr.addColorStop(0, `rgb(${v} ${v} ${v} / 0.35)`);
				gr.addColorStop(1, `rgb(${v} ${v} ${v} / 0)`);
				g.fillStyle = gr;
				g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
			}
	}
	const t = new THREE.CanvasTexture(c);
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.repeat.set(0.5, 0.5);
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

// css matrix3d taking a w x h element onto the quad p0..p3 (tl, tr, br, bl), a plain projective map:
// preserve-3d containers composite differently in webkit and drifted the screen off the phone
function quad(w: number, h: number, p: ReadonlyArray<THREE.Vector2>): string {
	const [p0, p1, p2, p3] = p as [THREE.Vector2, THREE.Vector2, THREE.Vector2, THREE.Vector2];
	const dx1 = p1.x - p2.x;
	const dx2 = p3.x - p2.x;
	const dx3 = p0.x - p1.x + p2.x - p3.x;
	const dy1 = p1.y - p2.y;
	const dy2 = p3.y - p2.y;
	const dy3 = p0.y - p1.y + p2.y - p3.y;
	const det = dx1 * dy2 - dx2 * dy1;
	const g = (dx3 * dy2 - dx2 * dy3) / det;
	const k = (dx1 * dy3 - dx3 * dy1) / det;
	const a = p1.x - p0.x + g * p1.x;
	const b = p3.x - p0.x + k * p3.x;
	const d = p1.y - p0.y + g * p1.y;
	const e = p3.y - p0.y + k * p3.y;
	const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, p0.x, p0.y, 0, 1];
	return `matrix3d(${m.map((v) => +v.toFixed(8)).join(',')})`;
}

// feathered softbox: bright core, edges falling to nothing, hard-edged rectangles read as cg
function softbox(): THREE.CanvasTexture {
	const c = document.createElement('canvas');
	c.width = c.height = 128;
	const g = c.getContext('2d')!;
	const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
	grad.addColorStop(0, '#ffffff');
	grad.addColorStop(0.55, '#d8d8d8');
	grad.addColorStop(1, '#000000');
	g.fillStyle = grad;
	g.fillRect(0, 0, 128, 128);
	return new THREE.CanvasTexture(c);
}

// softbox that's brightest along its top edge and falls away downward, feathered at the sides
function graded(): THREE.CanvasTexture {
	const c = document.createElement('canvas');
	c.width = c.height = 128;
	const g = c.getContext('2d')!;
	const v = g.createLinearGradient(0, 0, 0, 128);
	v.addColorStop(0, '#ffffff');
	v.addColorStop(0.45, '#5a5a5a');
	v.addColorStop(1, '#000000');
	g.fillStyle = v;
	g.fillRect(0, 0, 128, 128);
	const h = g.createLinearGradient(0, 0, 128, 0);
	h.addColorStop(0, 'rgba(0, 0, 0, 1)');
	h.addColorStop(0.25, 'rgba(0, 0, 0, 0)');
	h.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
	h.addColorStop(1, 'rgba(0, 0, 0, 1)');
	g.fillStyle = h;
	g.fillRect(0, 0, 128, 128);
	return new THREE.CanvasTexture(c);
}

// lit by a real photographed studio (poly haven's studio_small_09, cc0), downsampled and darkened
// offline so only the softboxes stay bright, synthetic boxes can't fake a real hdr's falloff
// one feathered strip overhead adds the top light apple's renders lean on
async function studio(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
	const hdr = await new HDRLoader().loadAsync('/marketing/studio.hdr');
	hdr.mapping = THREE.EquirectangularReflectionMapping;
	const env = new THREE.Scene();
	env.background = hdr;
	// turned so the two octaboxes sit front-left and back-right of the phone
	env.backgroundRotation.set(0, 2.2, 0);
	const feather = softbox();
	const top = new THREE.Mesh(
		new THREE.PlaneGeometry(9, 3.5),
		new THREE.MeshBasicMaterial({
			map: feather,
			color: new THREE.Color(0xffffff).multiplyScalar(6),
			side: THREE.DoubleSide,
			transparent: true,
			blending: THREE.AdditiveBlending,
			depthWrite: false
		})
	);
	top.position.set(0, 7, 1);
	top.lookAt(0, 0, 0);
	env.add(top);
	// big graded card behind the camera, reflected for the soft top-to-bottom sheen on the back
	const card = new THREE.Mesh(
		new THREE.PlaneGeometry(14, 9),
		new THREE.MeshBasicMaterial({
			map: graded(),
			color: new THREE.Color(0xffffff).multiplyScalar(1.6),
			side: THREE.DoubleSide,
			transparent: true,
			blending: THREE.AdditiveBlending,
			depthWrite: false
		})
	);
	card.position.set(0, 2.5, 8);
	card.lookAt(0, 0, 0);
	env.add(card);
	const pmrem = new THREE.PMREMGenerator(renderer);
	const tex = pmrem.fromScene(env, 0.02).texture;
	pmrem.dispose();
	feather.dispose();
	hdr.dispose();
	return tex;
}

// soft dark halo for where a raised part meets a surface: the occlusion a real photo always has there
function contact(w: number, h: number, r: number, spread: number): THREE.CanvasTexture {
	const px = 256;
	const sx = px / (w + spread * 2);
	const c = document.createElement('canvas');
	c.width = px;
	c.height = Math.round((h + spread * 2) * sx);
	const g = c.getContext('2d')!;
	g.shadowColor = 'rgba(0, 0, 0, 1)';
	g.shadowBlur = spread * sx * 0.9;
	g.fillStyle = '#000';
	g.beginPath();
	g.roundRect(spread * sx, spread * sx, w * sx, h * sx, r * sx);
	g.fill();
	return new THREE.CanvasTexture(c);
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
	// khronos pbr neutral: made for product renders, keeps the finish's real colour (aces shifts it)
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.toneMappingExposure = 1;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	renderer.outputColorSpace = THREE.SRGBColorSpace;

	// the html screen goes in a flat layer under the canvas
	const layer = document.createElement('div');
	layer.className = 'layer';
	host.append(layer, renderer.domElement);

	const scene = new THREE.Scene();
	scene.environment = await studio(renderer);
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);

	// one soft key that casts shadows, so the barrels and plateau shade the surfaces next to them
	const key = new THREE.DirectionalLight(0xfffaf4, 1.6);
	key.position.set(-2.5, 4, 4);
	key.castShadow = true;
	key.shadow.mapSize.set(1024, 1024);
	key.shadow.camera.left = key.shadow.camera.bottom = -1.4;
	key.shadow.camera.right = key.shadow.camera.top = 1.4;
	key.shadow.camera.near = 1;
	key.shadow.camera.far = 12;
	key.shadow.bias = -0.0004;
	key.shadow.normalBias = 0.004;
	key.shadow.radius = 6;
	scene.add(key);
	// two area lights close to the phone, warm softbox front right and cool strip left: near lights fall
	// off across a flat face so the back gets a gradient, and the softbox stays narrow so it reads as a band
	RectAreaLightUniformsLib.init();
	const box1 = new THREE.RectAreaLight(0xfff2e6, 3.2, 0.8, 2.6);
	box1.position.set(1.9, 0.8, 2.4);
	box1.lookAt(0, 0, 0);
	const strip = new THREE.RectAreaLight(0xe6edff, 3, 0.45, 3.6);
	strip.position.set(-2.3, 0.2, 1.1);
	strip.lookAt(0, 0, 0);
	scene.add(box1, strip);

	const loader = new THREE.TextureLoader();
	const bezels = await Promise.all(
		[FINISH.dark.bezel, FINISH.light.bezel].map(async (u) => {
			const t = await loader.loadAsync(u);
			t.colorSpace = THREE.SRGBColorSpace;
			t.anisotropy = renderer.capabilities.getMaxAnisotropy();
			return t;
		})
	);

	// anodised aluminium: tinted metal under a sealed clearcoat, the blasted surround rough
	// under the coat, the plateau, rails and barrels smoother
	const noise = grain();
	const cloud = mottle();
	const blast = new THREE.MeshPhysicalMaterial({
		metalness: 1,
		roughness: 0.6,
		roughnessMap: cloud,
		normalMap: noise,
		normalScale: new THREE.Vector2(0.22, 0.22),
		clearcoat: 0.55,
		clearcoatRoughness: 0.5
	});
	const anodised = new THREE.MeshPhysicalMaterial({
		metalness: 1,
		roughness: 0.3,
		roughnessMap: cloud,
		normalMap: noise,
		normalScale: new THREE.Vector2(0.04, 0.04),
		clearcoat: 0.8,
		clearcoatRoughness: 0.16
	});
	// the rails are polished along their length, so highlights stretch into streaks down the sides
	const rail = new THREE.MeshPhysicalMaterial({
		metalness: 1,
		roughness: 0.34,
		anisotropy: 0.55,
		clearcoat: 0.8,
		clearcoatRoughness: 0.22
	});
	// frosted back glass: no reflection to speak of, a velvety sheen at grazing angles
	const frosted = new THREE.MeshPhysicalMaterial({
		metalness: 0,
		roughness: 0.95,
		normalMap: noise,
		normalScale: new THREE.Vector2(0.14, 0.14),
		sheen: 0.7,
		sheenRoughness: 0.55,
		sheenColor: new THREE.Color(0x6a6a72)
	});
	// lens barrels: anodised wall, a bright diamond-cut chamfer, light-swallowing recess
	const barrelMat = new THREE.MeshPhysicalMaterial({
		metalness: 1,
		roughness: 0.3,
		clearcoat: 0.8,
		clearcoatRoughness: 0.2
	});
	const lip = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.1 });
	const recess = new THREE.MeshStandardMaterial({
		color: 0x050506,
		roughness: 0.6,
		metalness: 0.4
	});
	const sapphireKey = new THREE.MeshPhysicalMaterial({
		color: 0x15151a,
		metalness: 0.2,
		roughness: 0.08,
		clearcoat: 1,
		clearcoatRoughness: 0.03
	});
	const antenna = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.7 });
	// unlit: it's the inside of the module seen through glass, lit it flooded violet and the lenses glowed
	const optics = new THREE.MeshBasicMaterial({
		map: lensTexture(),
		// darkened, the coating tints are a glint on black glass, not a colour of their own
		color: 0x3a3a3a
	});
	// the lens cover: thin coated sapphire, mostly reflection with a blue-violet coating shift
	const sapphire = new THREE.MeshPhysicalMaterial({
		color: 0x000000,
		roughness: 0.03,
		metalness: 0,
		envMapIntensity: 0.55,
		// ar coated glass gives back far less than bare, a clearcoat here filled the lens with the softbox
		specularColor: new THREE.Color(0x6c6890),
		specularIntensity: 0.45,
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
		map: fresnel(),
		metalness: 0.85,
		color: 0xffffff,
		roughness: 0.7,
		clearcoat: 1,
		clearcoatRoughness: 0.03
	});
	// coated glass of the front lens element: near black, mirror smooth, the coating's violet-blue sheen
	const element = new THREE.MeshPhysicalMaterial({
		color: 0x07070c,
		roughness: 0.04,
		clearcoat: 1,
		clearcoatRoughness: 0.02,
		// the anti-reflective coating tints what it does reflect violet-blue, as in apple's close-ups
		specularColor: new THREE.Color(0x5c5880),
		specularIntensity: 0.8
	});
	const dark = new THREE.MeshPhysicalMaterial({
		color: 0x050506,
		roughness: 0.1,
		clearcoat: 1,
		specularIntensity: 0.4
	});
	const front = new THREE.MeshBasicMaterial({
		transparent: true,
		alphaTest: 0.5,
		toneMapped: false
	});
	// cover glass over the html screen: black, so only its reflections are added on top of the page
	const cover = new THREE.MeshPhysicalMaterial({
		color: 0x000000,
		// faint: it's added over the whole screen, a strong reflection washes the lock screen out
		envMapIntensity: 0.22,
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

	// envMapIntensity is ignored for scene.environment, so weaker-reflection glass gets the map directly
	cover.envMap = sapphire.envMap = scene.environment;

	const phone = new THREE.Group();
	scene.add(phone);

	// the body: one rounded slab, its sides are the visible rails
	phone.add(new THREE.Mesh(slab(rrect(BODY.w, BODY.h, BODY.r), BODY.d, 0.042), [blast, rail]));

	// antenna breaks across the rails near each corner
	for (const sx of [-1, 1])
		for (const sy of [-1, 1]) {
			const side = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, BODY.d * 0.62), antenna);
			side.position.set((sx * BODY.w) / 2, sy * (BODY.h / 2 - 0.2), 0);
			const end = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, BODY.d * 0.62), antenna);
			end.position.set(sx * (BODY.w / 2 - 0.22), (sy * BODY.h) / 2, 0);
			phone.add(side, end);
		}

	// side-on a button is a stadium, its rounded edge catches the light; a plain box read as a plank
	const stadium = (d: number, len: number, w: number, edge: number, hole?: THREE.Path) => {
		const sh = rrect(d, len, d / 2);
		if (hole) sh.holes.push(hole);
		const g = slab(sh, w, edge);
		g.rotateY(Math.PI / 2);
		return g;
	};
	for (const b of BUTTONS) {
		const top = BEZEL_H / 2 - (b.top / 100) * BEZEL_H;
		const bot = BEZEL_H / 2 - (b.bot / 100) * BEZEL_H;
		const len = top - bot;
		const y = (top + bot) / 2;
		if (!b.flush) {
			const m = new THREE.Mesh(stadium(BTN.d, len, BTN.w, BTN.edge), rail);
			m.position.set(b.side * (BODY.w / 2 + BTN.proud - BTN.w / 2), y, 0);
			phone.add(m);
			continue;
		}
		// the camera control: a sapphire inlay sitting in a metal surround that's barely proud
		const inset = 0.004;
		const ring = new THREE.Mesh(
			stadium(
				BTN.d + 0.006,
				len + 0.006,
				BTN.w,
				0.0015,
				rrect(BTN.d - inset, len - inset, (BTN.d - inset) / 2)
			),
			rail
		);
		ring.position.set(b.side * (BODY.w / 2 + 0.002 - BTN.w / 2), y, 0);
		const key = new THREE.Mesh(stadium(BTN.d - inset, len - inset, BTN.w, 0.002), sapphireKey);
		key.position.set(b.side * (BODY.w / 2 + 0.001 - BTN.w / 2), y, 0);
		phone.add(ring, key);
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

	const was = { parent: screen.parentElement, next: screen.nextSibling, css: screen.style.cssText };
	const SCREEN_PH = (SCREEN_PX * SCREEN.h) / SCREEN.w;
	layer.append(screen);
	Object.assign(screen.style, {
		position: 'absolute',
		left: '0',
		top: '0',
		width: `${SCREEN_PX}px`,
		height: `${SCREEN_PH}px`,
		transformOrigin: '0 0'
	});
	// screen corners in model space, on the glass plane
	const zs = BODY.d / 2 + 0.001;
	const corners = [
		new THREE.Vector3(-SCREEN.w / 2, SCREEN.h / 2, zs),
		new THREE.Vector3(SCREEN.w / 2, SCREEN.h / 2, zs),
		new THREE.Vector3(SCREEN.w / 2, -SCREEN.h / 2, zs),
		new THREE.Vector3(-SCREEN.w / 2, -SCREEN.h / 2, zs)
	];
	const proj = corners.map(() => new THREE.Vector2());
	const tmp = new THREE.Vector3();
	function place() {
		const w = host.clientWidth;
		const h = host.clientHeight;
		phone.updateMatrixWorld();
		corners.forEach((c, i) => {
			tmp.copy(c).applyMatrix4(phone.matrixWorld).project(camera);
			proj[i]!.set(((tmp.x + 1) / 2) * w, ((1 - tmp.y) / 2) * h);
		});
		// seen from behind the corners wind the other way, the screen is then out of sight
		const [a, b, c] = proj as [THREE.Vector2, THREE.Vector2, THREE.Vector2];
		const front = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
		screen.style.visibility = front ? '' : 'hidden';
		if (front) screen.style.transform = quad(SCREEN_PX, SCREEN_PH, proj);
	}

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
				(() => {
					const top = rrect(pw - PLATE.edge * 2, ph - PLATE.edge * 2, pr - PLATE.edge, -pcx, pcy);
					// holes for the lenses (x mirrored, the cap is built facing forward then flipped)
					for (const l of LENSES)
						top.holes.push(
							new THREE.Path().absarc(
								-backX(l.u),
								backY(l.v),
								LENS.ro - 0.004,
								0,
								Math.PI * 2,
								true
							)
						);
					return top;
				})(),
				24
			)
		),
		anodised
	);
	cap.position.z = zb - PLATE.d;
	const spread = 0.05;
	const halo = new THREE.Mesh(
		facing(new THREE.PlaneGeometry(pw + spread * 2, ph + spread * 2)),
		new THREE.MeshBasicMaterial({
			map: contact(pw, ph, pr, spread),
			transparent: true,
			opacity: 0.55,
			depthWrite: false
		})
	);
	halo.position.set(pcx, pcy, zb - 0.0004);
	const plate = new THREE.Group();
	plate.add(halo, skirt, cap);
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
	// the well runs down past the plateau's surface, so the optics sit deep like a real camera module
	const sink = 0.018;
	const well = turned([
		[LENS.rb, LENS.h - 0.006],
		[LENS.rb, LENS.h * 0.5],
		[LENS.ri, LENS.h * 0.46],
		[LENS.ri, -sink]
	]);
	// the front lens element: a shallow coated dome on the optics
	const domeR = (LENS.ri * 0.62) / Math.sin(0.62);
	const dome = new THREE.SphereGeometry(domeR, 48, 12, 0, Math.PI * 2, 0, 0.62).rotateX(
		-Math.PI / 2
	);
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
		inner.position.set(x, y, zp + sink);
		const elem = new THREE.Mesh(dome, element);
		elem.position.set(x, y, zp + sink + domeR * Math.cos(0.62) - 0.001);
		const cap = new THREE.Mesh(disc(LENS.rb), sapphire);
		cap.position.set(x, y, zp - LENS.h * 0.5);
		cap.renderOrder = 1;
		phone.add(inner, elem, cap);
	}
	const dot = (u: number, v: number, r: number, mat: THREE.Material, out = 0.0015) => {
		const m = new THREE.Mesh(disc(r), mat);
		m.position.set(backX(u), backY(v), zp - out);
		phone.add(m);
	};
	dot(0.815, 0.089, 0.048, barrelMat, 0.002);
	dot(0.815, 0.089, 0.04, flash, 0.003);
	dot(0.815, 0.158, 0.006, dark);
	dot(0.81, 0.225, 0.047, dark, 0.003);

	phone.traverse((o) => {
		if (!(o instanceof THREE.Mesh)) return;
		const m = o.material as THREE.Material | THREE.Material[];
		const solid = (Array.isArray(m) ? m : [m]).every((x) => !x.transparent && x.colorWrite);
		o.castShadow = solid;
		o.receiveShadow = solid;
	});

	function theme(isLight: boolean) {
		const f = isLight ? FINISH.light : FINISH.dark;
		// silver reflects so much more that the same lights blow its back out to white
		box1.intensity = isLight ? 1.3 : 3.2;
		strip.intensity = isLight ? 1.4 : 3;
		// glossy silver mirrors the dark studio and goes black at some angles, a rougher plate spreads it
		anodised.roughness = isLight ? 0.46 : 0.3;
		blast.color.set(f.blast);
		anodised.color.set(f.plate);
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
		place();
	}

	layout();
	// time a few full gpu round trips; weak gpus get handed to the pre-rendered frames instead
	const gl = renderer.getContext();
	// the first frame compiles every shader, keep it out of the timing
	renderer.compile(scene, camera);
	draw();
	gl.finish();
	// median of a few timed frames, so one spike from the page still loading doesn't count as a slow gpu
	const times: number[] = [];
	for (let i = 0; i < 6; i++) {
		last = { ry: -180 + i * 36, rx: 8, rz: 6, y: 0.1, s: 0.9 };
		const t0 = performance.now();
		draw();
		gl.finish();
		times.push(performance.now() - t0);
	}
	const ms = times.sort((a, b) => a - b)[3]!;
	if (import.meta.env.DEV) console.info(`phone: ${ms.toFixed(1)}ms a frame`);
	const slow = ms > 20;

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
			screen.style.cssText = was.css;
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
				sapphireKey,
				optics,
				element,
				sapphire,
				flash,
				dark,
				front,
				cover
			])
				m.dispose();
			noise.dispose();
			cloud.dispose();
			for (const t of bezels) t.dispose();
			scene.environment?.dispose();
			renderer.dispose();
			renderer.domElement.remove();
			layer.remove();
		}
	};
}
