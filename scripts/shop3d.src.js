// Quelle des 3D-Modells im Shop. Gebündelt (three.js eingebaut, nur die genutzten Teile) nach web/shop3d.js:
//   npm i --no-save esbuild three@0.187.0 && npx esbuild scripts/shop3d.src.js --bundle --minify --format=esm --outfile=web/shop3d.js
// Das Modell ist eine Konzeptdarstellung aus Primitiven (abgerundete Platten), kein Scan und kein Produktfoto. Maße: 1 Einheit = 10 cm.
import {
  ACESFilmicToneMapping, AmbientLight, PointLight, BackSide, BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PCFSoftShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Shape, ShapeGeometry, SRGBColorSpace, WebGLRenderer,
} from 'three';

const PI = Math.PI;
const FINISH = { // Material je Ausführung: Matt oder Metall
  weiss: { color: '#ecebe6', roughness: 0.5, metalness: 0.05 },
  graphit: { color: '#1b2131', roughness: 0.42, metalness: 0.4 },
  sand: { color: '#d6c8b2', roughness: 0.6, metalness: 0.08 },
};
const W = 3.7, H = 2.36, D = 0.46, FLOOR = -1.5; // Display-Maße und Bodenhöhe

function rounded(w, h, r) {
  const s = new Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -PI / 2, 0); s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, PI / 2, PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, PI * 1.5);
  return s;
}
/** Abgerundete Platte mit weicher Kante, mittig um den Ursprung. */
function slab(w, h, d, r, bevel = 0.035) {
  const g = new ExtrudeGeometry(rounded(w - 2 * bevel, h - 2 * bevel, Math.max(r - bevel, 0.01)), { depth: d - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 16 });
  g.translate(0, 0, -(d - 2 * bevel) / 2);
  return g;
}
const ease = (cur, to, dt, k) => cur + (to - cur) * (1 - Math.exp(-dt * k));

function environment(renderer) { // kleiner Studioraum für die Spiegelungen, ohne Bilddatei
  const room = new Scene();
  room.add(new Mesh(new BoxGeometry(14, 8, 14), new MeshBasicMaterial({ color: 0x2a2d33, side: BackSide })));
  for (const [x, y, z, w, h, c] of [[-4, 3.2, 3, 5, 2.2, 0xffffff], [5, 2, -2, 1.6, 4, 0xbfd0e6], [0, 3.8, -4, 6, 0.6, 0xffe6cc], [0, -3, 4, 8, 0.5, 0x555a63]]) {
    const m = new Mesh(new BoxGeometry(w, h, 0.2), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(3) }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
  }
  const pm = new PMREMGenerator(renderer), tex = pm.fromScene(room, 0.04).texture;
  pm.dispose();
  return tex;
}

function screenTexture() { // Bildschirm als Canvas nach dem Konzeptbild: Uhr, leuchtende Ayvo-Augen, Status, drei Kacheln
  const cv = document.createElement('canvas');
  cv.width = 1312; cv.height = 800;
  const ctx = cv.getContext('2d'), tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
  const font = '"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif';
  const pill = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  const stroke = (fn, c = '#cfd6e4', lw = 1.4) => { ctx.save(); ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; fn(); ctx.restore(); };
  const house = (x, y, s, c) => stroke(() => { ctx.beginPath(); ctx.moveTo(x, y + s * 0.45); ctx.lineTo(x + s / 2, y); ctx.lineTo(x + s, y + s * 0.45); ctx.moveTo(x + s * 0.14, y + s * 0.4); ctx.lineTo(x + s * 0.14, y + s * 0.95); ctx.lineTo(x + s * 0.86, y + s * 0.95); ctx.lineTo(x + s * 0.86, y + s * 0.4); ctx.stroke(); }, c);
  const note = (x, y, s, c) => stroke(() => { ctx.beginPath(); ctx.moveTo(x + s * 0.35, y + s * 0.8); ctx.lineTo(x + s * 0.35, y + s * 0.1); ctx.lineTo(x + s * 0.9, y); ctx.lineTo(x + s * 0.9, y + s * 0.7); ctx.stroke(); ctx.beginPath(); ctx.arc(x + s * 0.22, y + s * 0.8, s * 0.14, 0, 7); ctx.arc(x + s * 0.77, y + s * 0.7, s * 0.14, 0, 7); ctx.stroke(); }, c);
  const sun = (x, y, s, c) => stroke(() => { const cx = x + s / 2, cy = y + s / 2; ctx.beginPath(); ctx.arc(cx, cy, s * 0.2, 0, 7); ctx.stroke(); for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * s * 0.32, cy + Math.sin(a) * s * 0.32); ctx.lineTo(cx + Math.cos(a) * s * 0.46, cy + Math.sin(a) * s * 0.46); ctx.stroke(); } }, c);
  const wifi = (x, y, c) => stroke(() => { for (const r of [3, 6, 9]) { ctx.beginPath(); ctx.arc(x, y, r, -2.3, -0.84); ctx.stroke(); } ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, 0.9, 0, 7); ctx.fill(); }, c, 1.2);
  const draw = () => {
    ctx.setTransform(4, 0, 0, 4, 0, 0);
    const g = ctx.createRadialGradient(164, 100, 10, 164, 100, 230);
    g.addColorStop(0, '#0f1a38'); g.addColorStop(0.55, '#070d1f'); g.addColorStop(1, '#03050c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 328, 200);
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    const now = new Date();
    ctx.fillStyle = '#f2f5fb'; ctx.font = `300 32px ${font}`; ctx.fillText(now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), 16, 42);
    ctx.fillStyle = '#9aa6bd'; ctx.font = `11px ${font}`; ctx.fillText(now.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '.,').replace('.,,', '.,'), 17, 58);
    wifi(280, 24, '#cfd6e4'); house(298, 13, 15, '#cfd6e4');
    // Augen: zwei leuchtende Pillen
    ctx.save(); ctx.shadowColor = 'rgba(110,160,255,.95)'; ctx.shadowBlur = 16; ctx.fillStyle = '#e8f0ff';
    pill(112, 52, 17, 47, 8.5); ctx.fill(); pill(139, 52, 17, 47, 8.5); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#d7e2ff'; ctx.font = `italic 500 19px ${font}`; ctx.textAlign = 'center'; ctx.fillText('Ayvo', 134, 126); ctx.textAlign = 'left';
    // Statuskachel rechts
    ctx.fillStyle = 'rgba(255,255,255,.07)'; pill(204, 56, 108, 72, 12); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1; ctx.stroke();
    house(214, 64, 20, '#dfe7f7');
    ctx.fillStyle = '#e9eef9'; ctx.font = `500 10.5px ${font}`; ctx.fillText('Alle Geräte', 214, 104); ctx.fillText('sind verbunden', 214, 117);
    ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.arc(296, 113.5, 2.6, 0, 7); ctx.fill();
    // untere Kacheln
    [[house, 'Smart Home', 'Steuerung'], [note, 'Musik', 'Spielen'], [sun, '22°C', 'Innen']].forEach(([ic, a, b], i) => {
      const x = 14 + i * 103, y = 142;
      ctx.fillStyle = 'rgba(255,255,255,.07)'; pill(x, y, 97, 44, 11); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1; ctx.stroke();
      ic(x + 9, y + 12, 20, '#e4ebf8');
      ctx.fillStyle = '#eef2fb'; ctx.font = `600 10px ${font}`; ctx.fillText(a, x + 36, y + 21); ctx.fillStyle = '#9aa6bd'; ctx.font = `9px ${font}`; ctx.fillText(b, x + 36, y + 33);
      stroke(() => { ctx.beginPath(); ctx.moveTo(x + 87, y + 18); ctx.lineTo(x + 90, y + 22); ctx.lineTo(x + 87, y + 26); ctx.stroke(); }, '#8a94aa', 1.2);
    });
    tex.needsUpdate = true;
  };
  draw();
  return { tex, draw, onDraw: () => {} };
}

/** Baut den Betrachter in el. opts: { icons, tiles, reduce, hint }. Wirft, wenn WebGL fehlt. */
export function createViewer(el, opts) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
  const gl = renderer.getContext();
  if (!gl) throw new Error('kein WebGL');
  const reduce = !!opts.reduce;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.className = 'model-canvas'; canvas.setAttribute('aria-hidden', 'true');
  el.appendChild(canvas);

  const scene = new Scene();
  scene.environment = environment(renderer); scene.environmentIntensity = 0.9;
  scene.add(new AmbientLight(0xffffff, 0.25));
  const key = new DirectionalLight(0xffffff, 2.1);
  key.position.set(-3.5, 4.5, 5.5); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 7; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 20 });
  scene.add(key);
  const rim = new DirectionalLight(0xbfd0e6, 0.9); rim.position.set(5, 2, -4); scene.add(rim);

  // ---- Material und Teile ----
  const body = new MeshStandardMaterial({ color: FINISH.weiss.color, roughness: 0.5, metalness: 0.05 });
  const dark = new MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.3, metalness: 0.2 });
  const screen = screenTexture();
  const glass = new MeshStandardMaterial({ map: screen.tex, emissiveMap: screen.tex, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.18, metalness: 0 });
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  const display = new Group(); // Gehäuse, Rahmen, Bildschirm
  display.add(cast(new Mesh(slab(W, H, D, 0.42, 0.1), body)));
  const sw = 3.48, sh = sw / 1.64, sg = new ShapeGeometry(rounded(sw, sh, 0.2), 16);
  const uv = sg.attributes.uv, pos = sg.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / sw + 0.5, pos.getY(i) / sh + 0.5); // Canvas über die ganze Fläche
  const bezel = new Mesh(new ShapeGeometry(rounded(sw + 0.08, sh + 0.08, 0.23), 16), dark); bezel.position.z = D / 2 + 0.001;
  const face = new Mesh(sg, glass); face.position.z = D / 2 + 0.003;
  display.add(bezel, face);
  const glowMat = new MeshBasicMaterial({ color: new Color(0x78a8ff).multiplyScalar(1.7), toneMapped: false });
  const chin = new Mesh(slab(1.0, 0.045, 0.02, 0.02, 0.005), glowMat); chin.position.set(0, -H / 2 + 0.075, D / 2 + 0.004);
  const side = new Mesh(slab(0.045, 0.78, 0.02, 0.02, 0.005), glowMat); side.position.set(W / 2 - 0.07, 0.05, D / 2 + 0.004);
  display.add(chin, side);
  const under = new PointLight(0x5b8cff, 5, 6, 2); under.position.set(0, -H / 2 - 0.2, 1.1); display.add(under); // blaues Licht auf Boden und Wand

  const plate = new Group(); // Wandplatte: flache Platte, das Display rastet magnetisch ein und lässt sich abnehmen
  plate.add(cast(new Mesh(slab(1.5, 1.05, 0.12, 0.2, 0.04), body)));
  for (const [x, y] of [[-0.55, 0.32], [0.55, 0.32], [-0.55, -0.32], [0.55, -0.32]]) {
    const s = new Mesh(new CylinderGeometry(0.07, 0.07, 0.02, 24), dark); s.rotation.x = PI / 2; s.position.set(x, y, 0.062); plate.add(s);
  }
  const ring = new Mesh(new CylinderGeometry(0.22, 0.22, 0.02, 36), dark); ring.rotation.x = PI / 2; ring.position.z = 0.062; plate.add(ring);

  const stand = new Group(); // Standfuß: runder Fuß mit Hals, das Display steckt oben auf und lässt sich abnehmen
  const foot = cast(new Mesh(new CylinderGeometry(0.62, 1.02, 0.2, 56), body)); foot.position.y = 0.1;
  const neck = cast(new Mesh(new CylinderGeometry(0.3, 0.46, 0.66, 40), body)); neck.position.y = 0.2 + 0.33;
  const head = cast(new Mesh(new CylinderGeometry(0.44, 0.34, 0.14, 40), body)); head.position.y = 0.86 + 0.07;
  const seat = new Mesh(new CylinderGeometry(0.28, 0.28, 0.02, 36), dark); seat.position.y = 1.0;
  stand.add(foot, neck, head, seat); stand.position.set(0, FLOOR, 0);

  const cover = new Group(); // Kabelabdeckung: Leiste unter dem Display
  const cb = cast(new Mesh(slab(0.26, 1.15, 0.1, 0.1, 0.03), body)); cb.position.y = -0.575; cover.add(cb);
  const cable = new Group();
  const cm = new Mesh(new CylinderGeometry(0.022, 0.022, 1.1, 10), dark); cm.position.y = -0.55; cable.add(cm);

  const fade = document.createElement('canvas'); fade.width = fade.height = 256; // Wand läuft zum Rand hin aus, damit keine harte Kante entsteht
  const fx = fade.getContext('2d'), fg = fx.createRadialGradient(128, 128, 20, 128, 128, 128);
  fg.addColorStop(0, '#fff'); fg.addColorStop(0.5, '#9a9a9a'); fg.addColorStop(0.92, '#000'); fg.addColorStop(1, '#000'); fx.fillStyle = fg; fx.fillRect(0, 0, 256, 256);
  const wallMat = new MeshStandardMaterial({ color: 0x23262b, roughness: 0.95, metalness: 0, transparent: true, alphaMap: new CanvasTexture(fade) });
  const backdrop = new Mesh(new PlaneGeometry(4.6, 3.3), wallMat); backdrop.receiveShadow = true; backdrop.position.z = -0.075;
  const shadowMat = new ShadowMaterial({ opacity: 0.38, transparent: true });
  const floor = new Mesh(new PlaneGeometry(16, 16), shadowMat); floor.rotation.x = -PI / 2; floor.position.y = FLOOR; floor.receiveShadow = true;
  const world = new Group(); world.add(backdrop, floor, display, plate, stand, cover, cable);
  scene.add(world);

  // ---- Zustand: Zielwerte und aktuelle Werte, alles wird weich angenähert ----
  const cur = { show: { display: 1, plate: 1, stand: 0, cover: 0, cable: 1, wall: 1, floor: 0 }, pose: { x: 0, y: 0, z: 0.2, tilt: 0 }, color: new Color(FINISH.weiss.color), rough: 0.5, metal: 0.05 };
  let tgt = null, kind = 'display';

  let exploded = false; // Ansicht „Teile“: Display, Wandplatte und Ständer getrennt nebeneinander
  function setTarget(k, cfg) {
    kind = k;
    const ex = exploded && (k === 'display' || k === 'set');
    const mount = k === 'display' ? cfg.mount : k === 'set' ? 'fuss' : null;
    const f = FINISH[cfg.finish] ?? FINISH.weiss, wall = mount === 'wand' || k === 'wall' || ex;
    tgt = {
      show: {
        display: k === 'display' || k === 'set' ? 1 : 0, plate: ex || mount === 'wand' || k === 'wall' ? 1 : 0, stand: ex || mount === 'fuss' || k === 'stand' ? 1 : 0,
        cover: !ex && k === 'display' && mount === 'wand' && cfg.extras?.includes('kabel') ? 1 : 0, cable: !ex && k === 'display' && mount === 'wand' ? 1 : 0, wall: wall ? 1 : 0, floor: wall && !ex ? 0 : 1,
      },
      pose: ex ? { x: 0.2, y: 0.5, z: 0.9, tilt: 0 } : mount === 'wand' ? { x: 0, y: 0, z: 0.3, tilt: 0 } : mount === 'fuss' ? { x: 0, y: 0.66, z: 0.12, tilt: -0.12 } : { x: 0, y: 0, z: 0.1, tilt: 0 },
      color: new Color(f.color), rough: f.roughness, metal: f.metalness,
    };
    if (ex) { plate.userData.pose = [-2.35, -0.55, 0.5, 0, 1]; stand.userData.pose = [2.45, FLOOR, 0.5]; }
    else {
      plate.userData.pose = k === 'wall' ? [0, 0, 0.0, 0, 1.5] : [0, 0, 0.0, 0, 1];
      stand.userData.pose = [0, FLOOR, 0];
    }
    framing();
    wake();
  }

  // ---- Kamera und Bedienung ----
  const camera = new PerspectiveCamera(28, 1, 0.1, 60);
  const VIEWS = { schraeg: { yaw: -0.5, pitch: 0.12 }, vorne: { yaw: 0, pitch: 0.03 }, seite: { yaw: -0.95, pitch: 0.08 }, teile: { yaw: -0.5, pitch: 0.1 } }, NAMES = Object.keys(VIEWS);
  let current = 'schraeg', picked = false;
  const view = { yaw: -0.5, pitch: 0.12, zoom: 1, vy: 0, vp: 0, hy: 0, hp: 0, ty: 0, tp: 0 }; // yaw/pitch = Zielwerte der Auswahl, hy/hp = Zeigerneigung
  const shown = { yaw: -0.5, pitch: 0.12, zoom: 1, hy: 0, hp: 0, dist: 14, ty: 0 };
  let halfW = 2.4, halfH = 1.5, centerY = 0, aspect = 1;
  function framing() {
    const ex = exploded && (kind === 'display' || kind === 'set');
    halfW = ex ? 3.3 : kind === 'set' ? 2.6 : kind === 'stand' ? 1.5 : kind === 'wall' ? 1.4 : 2.2;
    halfH = ex ? 2.0 : kind === 'display' && cfgNow.mount === 'wand' && cfgNow.extras?.includes('kabel') ? 2.0 : kind === 'wall' ? 1.0 : kind === 'stand' ? 1.2 : kind === 'set' || (kind === 'display' && cfgNow.mount === 'fuss') ? 1.95 : 1.5;
    centerY = ex ? 0 : kind === 'display' ? (cfgNow.mount === 'fuss' ? 0.0 : cfgNow.mount === 'wand' ? (cfgNow.extras?.includes('kabel') ? -0.55 : -0.2) : 0) : kind === 'set' ? 0 : kind === 'stand' ? -0.8 : 0;
    halfH *= 1.1; centerY -= halfH * 0.13; // unten bleibt Platz für die Ansichtsknöpfe
    refit();
  }
  function refit() {
    const t = Math.tan((camera.fov * PI) / 360);
    tgtDist = Math.max(halfH / t, halfW / (t * aspect)) * 1.12;
  }
  let tgtDist = 14, cfgNow = { finish: 'weiss', mount: 'wand', extras: [] };
  const limits = { pitchMin: -0.3, pitchMax: 0.6 };

  let raf = 0, last = 0, visible = true, idleAt = performance.now(), touched = false;
  const wake = () => { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  function step(dt) {
    const k = reduce ? 1000 : 1; // ohne Bewegung springen die Werte sofort
    const s = cur.show;
    for (const key2 of Object.keys(s)) s[key2] = ease(s[key2], tgt.show[key2], dt, 7 * k);
    for (const key2 of Object.keys(cur.pose)) cur.pose[key2] = ease(cur.pose[key2], tgt.pose[key2], dt, 6 * k);
    cur.color.lerp(tgt.color, 1 - Math.exp(-dt * 8 * k)); cur.rough = ease(cur.rough, tgt.rough, dt, 8 * k); cur.metal = ease(cur.metal, tgt.metal, dt, 8 * k);
    body.color.copy(cur.color); body.roughness = cur.rough; body.metalness = cur.metal;
    // Teile
    display.visible = s.display > 0.01; display.scale.setScalar(0.88 + 0.12 * s.display);
    display.position.set(cur.pose.x, cur.pose.y, cur.pose.z); display.rotation.x = cur.pose.tilt;
    const eased = (o) => { const to = o.userData.pose, c = (o.userData.cur ??= [...to]); for (let q = 0; q < to.length; q++) c[q] = ease(c[q], to[q], dt, reduce ? 1000 : 6); return c; };
    const [px, py, pz, pr, ps] = eased(plate);
    plate.visible = s.plate > 0.01; plate.position.set(px, py, pz - (1 - s.plate) * 0.9); plate.rotation.x = pr; plate.scale.setScalar(ps * (0.7 + 0.3 * s.plate));
    const [sx, sy, sz] = eased(stand);
    stand.visible = s.stand > 0.01; stand.position.set(sx + (1 - s.stand) * 2.9, sy, sz); // beim Abnehmen gleitet der Ständer zur Seite aus dem Bild
    // Abdeckung und Kabel hängen unter dem Display an der Wand
    const cy = cur.pose.y - H / 2 + 0.04;
    cover.visible = s.cover > 0.01; cover.position.set(0, cy, 0.05); cover.scale.set(1, Math.max(s.cover, 0.001), 1);
    cable.visible = s.cable > 0.01 && s.cover < 0.98; cable.position.set(0, cy, 0.03); cable.scale.set(1, Math.max(s.cable, 0.001), 1);
    wallMat.opacity = s.wall * 0.9; backdrop.visible = s.wall > 0.01;
    shadowMat.opacity = 0.38 * s.floor; floor.visible = s.floor > 0.01;
    // Ansicht
    const now = performance.now(), idle = !picked && now - idleAt > 3500 && !hovering;
    const sway = idle && !reduce ? Math.sin(now / 2600) * 0.28 : 0;
    shown.yaw = ease(shown.yaw, view.yaw + sway, dt, idle ? 1.2 : 12); shown.pitch = ease(shown.pitch, view.pitch, dt, 12);
    shown.hy = ease(shown.hy, hovering ? view.hy : 0, dt, 6); shown.hp = ease(shown.hp, hovering ? view.hp : 0, dt, 6);
    shown.zoom = ease(shown.zoom, view.zoom, dt, 10); shown.dist = ease(shown.dist, tgtDist, dt, reduce ? 1000 : 5); shown.ty = ease(shown.ty, centerY, dt, reduce ? 1000 : 5);
    const yaw = shown.yaw + shown.hy, pitch = shown.pitch + shown.hp, r = shown.dist * shown.zoom;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * r, shown.ty + Math.sin(pitch) * r, 0.1 + Math.cos(yaw) * Math.cos(pitch) * r);
    camera.lookAt(0, shown.ty, 0.1);
    // Weiter rechnen, solange sich etwas bewegt
    const moving = !reduce && idle
      || Math.abs(shown.yaw - view.yaw - sway) > 0.002 || Math.abs(shown.pitch - view.pitch) > 0.002
      || Math.abs(shown.hy - (hovering ? view.hy : 0)) + Math.abs(shown.hp - (hovering ? view.hp : 0)) > 0.002 || Math.abs(shown.zoom - view.zoom) > 0.002
      || Math.abs(shown.dist - tgtDist) > 0.01 || Math.abs(shown.ty - centerY) > 0.002
      || [plate, stand].some((o) => o.userData.cur?.some((v, q) => Math.abs(v - o.userData.pose[q]) > 0.002))
      || Object.keys(s).some((q) => Math.abs(s[q] - tgt.show[q]) > 0.002) || Object.keys(cur.pose).some((q) => Math.abs(cur.pose[q] - tgt.pose[q]) > 0.002)
      || cur.color.getHex() !== tgt.color.getHex() || Math.abs(cur.rough - tgt.rough) > 0.002;
    return moving;
  }
  function frame(t) {
    raf = 0;
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    const moving = step(dt);
    renderer.render(scene, camera);
    if (moving) wake();
  }

  let hovering = false;
  const bump = () => { idleAt = performance.now(); if (!touched) { touched = true; opts.onTouch?.(); } wake(); };
  function setView(name) { // Ansicht wählen: die Kamera fährt weich dorthin und bleibt stehen
    const v = VIEWS[name]; if (!v) return;
    current = name; picked = true; view.yaw = v.yaw; view.pitch = v.pitch; view.zoom = 1;
    const ex = name === 'teile'; if (ex !== exploded) { exploded = ex; setTarget(kind, cfgNow); }
    opts.onView?.(name); bump();
  }
  canvas.addEventListener('pointermove', (e) => { // Mauszeiger neigt das Modell leicht, Touch und Scrollen bleiben frei
    if (e.pointerType !== 'mouse') return;
    const r = canvas.getBoundingClientRect();
    hovering = true; view.hy = ((e.clientX - r.left) / r.width - 0.5) * 0.3; view.hp = ((e.clientY - r.top) / r.height - 0.5) * 0.14; wake();
  });
  canvas.addEventListener('pointerleave', () => { hovering = false; wake(); });
  el.addEventListener('keydown', (e) => {
    const step = (d) => setView(NAMES[(NAMES.indexOf(current) + d + NAMES.length) % NAMES.length]);
    const m = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), '+': () => { view.zoom = Math.max(0.6, view.zoom - 0.1); bump(); }, '-': () => { view.zoom = Math.min(1.5, view.zoom + 0.1); bump(); }, 0: () => setView('schraeg') }[e.key];
    if (!m) return;
    e.preventDefault(); m();
  });

  const resize = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = aspect = w / h; camera.updateProjectionMatrix(); refit(); wake();
  };
  const ro = new ResizeObserver(resize); ro.observe(el);
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) wake(); }, { rootMargin: '120px' }); io.observe(el);
  const vis = () => { if (!document.hidden) wake(); }; document.addEventListener('visibilitychange', vis);
  screen.onDraw(() => { screen.tex.needsUpdate = true; wake(); });
  const clock = setInterval(() => { screen.draw(); wake(); }, 30_000);

  // Erste Darstellung ohne Übergang
  cfgNow = opts.cfg ?? cfgNow; setTarget(opts.kind ?? 'display', cfgNow);
  Object.assign(cur.show, tgt.show); Object.assign(cur.pose, tgt.pose); plate.userData.cur = [...plate.userData.pose]; stand.userData.cur = [...stand.userData.pose]; cur.color.copy(tgt.color); cur.rough = tgt.rough; cur.metal = tgt.metal; shown.dist = tgtDist; shown.ty = centerY;
  resize();

  return {
    views: NAMES, setView, current: () => current,
    update(k, cfg) { cfgNow = { finish: cfg.finish, mount: cfg.mount, extras: [...(cfg.extras ?? [])] }; setTarget(k, cfgNow); },
    destroy() {
      cancelAnimationFrame(raf); clearInterval(clock); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis);
      scene.traverse((o) => { o.geometry?.dispose(); });
      for (const m of [body, dark, glass, wallMat, shadowMat]) m.dispose();
      screen.tex.dispose(); scene.environment?.dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
