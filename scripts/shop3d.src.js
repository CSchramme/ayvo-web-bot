// Quelle des 3D-Modells im Shop. Gebündelt (three.js eingebaut, nur die genutzten Teile) nach web/shop3d.js:
//   npm i --no-save esbuild three@0.187.0 && npx esbuild scripts/shop3d.src.js --bundle --minify --format=esm --outfile=web/shop3d.js
// Das Modell ist eine Konzeptdarstellung aus Primitiven (abgerundete Platten), kein Scan und kein Produktfoto. Maße: 1 Einheit = 10 cm.
import {
  ACESFilmicToneMapping, AmbientLight, BackSide, BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PCFSoftShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Shape, ShapeGeometry, SRGBColorSpace, WebGLRenderer,
} from 'three';

const PI = Math.PI;
const FINISH = { // Material je Ausführung: Matt oder Metall
  weiss: { color: '#ecebe6', roughness: 0.5, metalness: 0.05 },
  graphit: { color: '#2b2c30', roughness: 0.36, metalness: 0.6 },
  sand: { color: '#d6c8b2', roughness: 0.6, metalness: 0.08 },
};
const W = 3.6, H = 2.32, D = 0.22, FLOOR = -1.5; // Display-Maße und Bodenhöhe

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

function screenTexture(icons, tiles) { // Bildschirm als Canvas: Uhr, Szenen, sechs Ayvo-Kacheln
  const cv = document.createElement('canvas');
  cv.width = 1312; cv.height = 800;
  const ctx = cv.getContext('2d'), tex = new CanvasTexture(cv), imgs = {};
  tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
  const font = '"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif';
  const draw = () => {
    ctx.setTransform(4, 0, 0, 4, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 328, 200);
    g.addColorStop(0, '#1d2127'); g.addColorStop(0.6, '#0b0c0e'); g.addColorStop(1, '#08090a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 328, 200);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#eceef1'; ctx.font = `300 42px ${font}`;
    ctx.fillText(new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), 16, 54);
    ctx.fillStyle = '#8c929a'; ctx.font = `11px ${font}`; ctx.fillText('Zuhause', 18, 74);
    ctx.fillStyle = '#e6e8eb'; ctx.beginPath(); ctx.roundRect(214, 16, 48, 22, 11); ctx.fill();
    ctx.fillStyle = '#0b0c0e'; ctx.font = `700 10px ${font}`; ctx.textAlign = 'center'; ctx.fillText('Abend', 238, 31);
    ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.roundRect(268, 16, 44, 22, 11); ctx.stroke();
    ctx.fillStyle = '#8c929a'; ctx.font = `10px ${font}`; ctx.fillText('Nacht', 290, 31); ctx.textAlign = 'left';
    tiles.forEach(([ic, name, on], i) => {
      const x = 12 + (i % 3) * 104, y = 92 + Math.floor(i / 3) * 52;
      ctx.fillStyle = `rgba(255,255,255,${on ? 0.13 : 0.05})`; ctx.beginPath(); ctx.roundRect(x, y, 96, 44, 10); ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${on ? 0.22 : 0.08})`; ctx.lineWidth = 1; ctx.stroke();
      if (imgs[ic]?.complete) { ctx.globalAlpha = on ? 1 : 0.6; ctx.drawImage(imgs[ic], x + 10, y + 13, 18, 18); ctx.globalAlpha = 1; }
      ctx.fillStyle = on ? '#fff' : '#b6bbc2'; ctx.font = `600 10.5px ${font}`; ctx.fillText(name, x + 34, y + 26);
    });
    tex.needsUpdate = true;
  };
  for (const [ic] of tiles) {
    const im = new Image();
    im.onload = () => { draw(); onDraw?.(); };
    im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="72" height="72" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[ic]}</svg>`)}`;
    imgs[ic] = im;
  }
  let onDraw;
  draw();
  return { tex, draw, onDraw: (f) => { onDraw = f; } };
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
  const screen = screenTexture(opts.icons, opts.tiles);
  const glass = new MeshStandardMaterial({ map: screen.tex, emissiveMap: screen.tex, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.18, metalness: 0 });
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  const display = new Group(); // Gehäuse, Rahmen, Bildschirm
  display.add(cast(new Mesh(slab(W, H, D, 0.26), body)));
  const sw = 3.4, sh = sw / 1.64, sg = new ShapeGeometry(rounded(sw, sh, 0.13), 16);
  const uv = sg.attributes.uv, pos = sg.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / sw + 0.5, pos.getY(i) / sh + 0.5); // Canvas über die ganze Fläche
  const bezel = new Mesh(new ShapeGeometry(rounded(sw + 0.06, sh + 0.06, 0.15), 16), dark); bezel.position.z = D / 2 + 0.001;
  const face = new Mesh(sg, glass); face.position.z = D / 2 + 0.003;
  display.add(bezel, face);

  const plate = new Group(); // Wandhalterung: flache Platte mit vier Schrauben
  plate.add(cast(new Mesh(slab(2.6, 0.86, 0.1, 0.14), body)));
  for (const [x, y] of [[-1.05, 0.26], [1.05, 0.26], [-1.05, -0.26], [1.05, -0.26]]) {
    const s = new Mesh(new CylinderGeometry(0.06, 0.06, 0.03, 20), dark); s.rotation.x = PI / 2; s.position.set(x, y, 0.06); plate.add(s);
  }
  const slot = new Mesh(slab(2.1, 0.08, 0.04, 0.04, 0.01), dark); slot.position.z = 0.055; plate.add(slot);

  const stand = new Group(); // Standfuß: Grundplatte, schräge Stütze, Ablage
  const base = cast(new Mesh(slab(2.5, 0.14, 1.5, 0.3, 0.04), body)); base.position.set(0, 0.07, 0.15);
  const strut = cast(new Mesh(slab(0.6, 1.34, 0.16, 0.12, 0.03), body)); strut.position.set(0, 0.77, -0.43); strut.rotation.x = 0.34;
  const ledge = cast(new Mesh(slab(2.3, 0.14, 0.34, 0.07, 0.03), body)); ledge.position.set(0, 0.2, 0.35);
  stand.add(base, strut, ledge); stand.position.set(0, FLOOR, 0);

  const cover = new Group(); // Kabelabdeckung: Leiste unter dem Display
  const cb = cast(new Mesh(slab(0.26, 1.15, 0.1, 0.1, 0.03), body)); cb.position.y = -0.575; cover.add(cb);
  const cable = new Group();
  const cm = new Mesh(new CylinderGeometry(0.022, 0.022, 1.1, 10), dark); cm.position.y = -0.55; cable.add(cm);

  const fade = document.createElement('canvas'); fade.width = fade.height = 256; // Wand läuft zum Rand hin aus, damit keine harte Kante entsteht
  const fx = fade.getContext('2d'), fg = fx.createRadialGradient(128, 128, 20, 128, 128, 128);
  fg.addColorStop(0, '#fff'); fg.addColorStop(0.55, '#aaa'); fg.addColorStop(1, '#000'); fx.fillStyle = fg; fx.fillRect(0, 0, 256, 256);
  const wallMat = new MeshStandardMaterial({ color: 0x23262b, roughness: 0.95, metalness: 0, transparent: true, alphaMap: new CanvasTexture(fade) });
  const backdrop = new Mesh(new PlaneGeometry(8, 5.4), wallMat); backdrop.receiveShadow = true; backdrop.position.z = -0.001;
  const shadowMat = new ShadowMaterial({ opacity: 0.38, transparent: true });
  const floor = new Mesh(new PlaneGeometry(16, 16), shadowMat); floor.rotation.x = -PI / 2; floor.position.y = FLOOR; floor.receiveShadow = true;
  const world = new Group(); world.add(backdrop, floor, display, plate, stand, cover, cable);
  scene.add(world);

  // ---- Zustand: Zielwerte und aktuelle Werte, alles wird weich angenähert ----
  const cur = { show: { display: 1, plate: 1, stand: 0, cover: 0, cable: 1, wall: 1, floor: 0 }, pose: { y: 0, z: 0.2, tilt: 0 }, color: new Color(FINISH.weiss.color), rough: 0.5, metal: 0.05 };
  let tgt = null, kind = 'display';

  function setTarget(k, cfg) {
    kind = k;
    const mount = k === 'display' ? cfg.mount : k === 'set' ? 'fuss' : null;
    const f = FINISH[cfg.finish] ?? FINISH.weiss, wall = mount === 'wand' || k === 'wall';
    tgt = {
      show: {
        display: k === 'display' || k === 'set' ? 1 : 0, plate: mount === 'wand' || k === 'wall' || k === 'set' ? 1 : 0, stand: mount === 'fuss' || k === 'stand' ? 1 : 0,
        cover: k === 'display' && mount === 'wand' && cfg.extras?.includes('kabel') ? 1 : 0, cable: k === 'display' && mount === 'wand' ? 1 : 0, wall: wall ? 1 : 0, floor: wall ? 0 : 1,
      },
      pose: mount === 'wand' ? { y: 0, z: 0.2, tilt: 0 } : mount === 'fuss' ? { y: -0.12, z: 0.12, tilt: -0.17 } : { y: 0, z: 0.1, tilt: 0 },
      color: new Color(f.color), rough: f.roughness, metal: f.metalness,
    };
    if (k === 'wall') { plate.userData.pose = [0, 0, 0.05, 0, 1.5]; } // x, y, z, Drehung um x, Skala
    else if (k === 'set') plate.userData.pose = [2.55, FLOOR + 0.06, 0.55, -PI / 2, 0.8];
    else plate.userData.pose = [0, 0, 0.05, 0, 1];
    stand.userData.pose = [0, FLOOR, 0];
    framing();
    wake();
  }

  // ---- Kamera und Bedienung ----
  const camera = new PerspectiveCamera(28, 1, 0.1, 60);
  const view = { yaw: -0.5, pitch: 0.12, zoom: 1, vy: 0, vp: 0, hy: 0, hp: 0, ty: 0, tp: 0 }; // yaw/pitch = Zielwerte der Auswahl, hy/hp = Zeigerneigung
  const shown = { yaw: -0.5, pitch: 0.12, zoom: 1, hy: 0, hp: 0, dist: 14, ty: 0 };
  let halfW = 2.4, halfH = 1.5, centerY = 0, aspect = 1;
  function framing() {
    halfW = kind === 'set' ? 3.1 : kind === 'stand' ? 1.7 : kind === 'wall' ? 2.4 : 2.05;
    halfH = kind === 'display' && cfgNow.mount === 'wand' && cfgNow.extras?.includes('kabel') ? 1.95 : kind === 'wall' ? 0.9 : kind === 'stand' ? 1.2 : 1.5;
    centerY = kind === 'display' ? (cfgNow.mount === 'fuss' ? -0.25 : cfgNow.mount === 'wand' ? (cfgNow.extras?.includes('kabel') ? -0.55 : -0.2) : 0) : kind === 'set' ? -0.35 : kind === 'stand' ? -0.8 : 0;
    refit();
  }
  function refit() {
    const t = Math.tan((camera.fov * PI) / 360);
    tgtDist = Math.max(halfH / t, halfW / (t * aspect)) * 1.12;
  }
  let tgtDist = 14, cfgNow = { finish: 'weiss', mount: 'wand', extras: [] };
  const limits = { pitchMin: -0.3, pitchMax: 0.6 };

  let raf = 0, last = 0, visible = true, idleAt = performance.now(), dragging = false, touched = false;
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
    display.position.set(0, cur.pose.y, cur.pose.z); display.rotation.x = cur.pose.tilt;
    const [px, py, pz, pr, ps] = plate.userData.pose ?? [0, 0, 0.05, 0, 1];
    plate.visible = s.plate > 0.01; plate.position.set(px, py, pz - (1 - s.plate) * 0.9); plate.rotation.x = pr; plate.scale.setScalar(ps * (0.7 + 0.3 * s.plate));
    const [sx, sy, sz] = stand.userData.pose ?? [0, FLOOR, 0];
    stand.visible = s.stand > 0.01; stand.position.set(sx, sy, sz); stand.scale.set(1, Math.max(s.stand, 0.001), 1);
    // Abdeckung und Kabel hängen unter dem Display an der Wand
    const cy = cur.pose.y - H / 2 + 0.02;
    cover.visible = s.cover > 0.01; cover.position.set(0, cy, 0.12); cover.scale.set(1, Math.max(s.cover, 0.001), 1);
    cable.visible = s.cable > 0.01 && s.cover < 0.98; cable.position.set(0, cy, 0.1); cable.scale.set(1, Math.max(s.cable, 0.001), 1);
    wallMat.opacity = s.wall * 0.9; backdrop.visible = s.wall > 0.01;
    shadowMat.opacity = 0.38 * s.floor; floor.visible = s.floor > 0.01;
    // Ansicht
    const now = performance.now(), idle = !dragging && now - idleAt > 3500 && !hovering;
    if (!dragging) {
      view.yaw += view.vy * dt; view.pitch += view.vp * dt;
      const decay = Math.exp(-dt * 4); view.vy *= decay; view.vp *= decay;
      view.pitch = Math.max(limits.pitchMin, Math.min(limits.pitchMax, view.pitch));
    }
    const sway = idle && !reduce ? Math.sin(now / 2600) * 0.32 : 0;
    shown.yaw = ease(shown.yaw, view.yaw + sway, dt, idle ? 1.2 : 12); shown.pitch = ease(shown.pitch, view.pitch, dt, 12);
    shown.hy = ease(shown.hy, hovering ? view.hy : 0, dt, 6); shown.hp = ease(shown.hp, hovering ? view.hp : 0, dt, 6);
    shown.zoom = ease(shown.zoom, view.zoom, dt, 10); shown.dist = ease(shown.dist, tgtDist, dt, reduce ? 1000 : 5); shown.ty = ease(shown.ty, centerY, dt, reduce ? 1000 : 5);
    const yaw = shown.yaw + shown.hy, pitch = shown.pitch + shown.hp, r = shown.dist * shown.zoom;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * r, shown.ty + Math.sin(pitch) * r, 0.1 + Math.cos(yaw) * Math.cos(pitch) * r);
    camera.lookAt(0, shown.ty, 0.1);
    // Weiter rechnen, solange sich etwas bewegt
    const moving = !reduce && idle
      || Math.abs(view.vy) + Math.abs(view.vp) > 0.01 || Math.abs(shown.yaw - view.yaw - sway) > 0.002 || Math.abs(shown.pitch - view.pitch) > 0.002
      || Math.abs(shown.hy - (hovering ? view.hy : 0)) + Math.abs(shown.hp - (hovering ? view.hp : 0)) > 0.002 || Math.abs(shown.zoom - view.zoom) > 0.002
      || Math.abs(shown.dist - tgtDist) > 0.01 || Math.abs(shown.ty - centerY) > 0.002
      || Object.keys(s).some((q) => Math.abs(s[q] - tgt.show[q]) > 0.002) || Object.keys(cur.pose).some((q) => Math.abs(cur.pose[q] - tgt.pose[q]) > 0.002)
      || cur.color.getHex() !== tgt.color.getHex() || Math.abs(cur.rough - tgt.rough) > 0.002;
    return moving;
  }
  function frame(t) {
    raf = 0;
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    const moving = step(dt);
    renderer.render(scene, camera);
    if (moving || dragging) wake();
  }

  let hovering = false;
  const bump = () => { idleAt = performance.now(); if (!touched) { touched = true; opts.onTouch?.(); } wake(); };
  let px0 = 0, py0 = 0, lt = 0;
  canvas.style.touchAction = 'pan-y'; // senkrechtes Wischen scrollt weiter die Seite, waagerechtes dreht
  canvas.addEventListener('pointerdown', (e) => { dragging = true; px0 = e.clientX; py0 = e.clientY; lt = e.timeStamp; view.vy = view.vp = 0; canvas.setPointerCapture(e.pointerId); canvas.classList.add('grab'); bump(); });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    if (dragging) {
      const dx = e.clientX - px0, dy = e.clientY - py0, dt = Math.max(e.timeStamp - lt, 8) / 1000;
      px0 = e.clientX; py0 = e.clientY; lt = e.timeStamp;
      view.yaw += dx * 0.009; view.vy = (dx * 0.009) / dt * 0.5;
      if (e.pointerType === 'mouse') { view.pitch = Math.max(limits.pitchMin, Math.min(limits.pitchMax, view.pitch + dy * 0.006)); }
    } else if (e.pointerType === 'mouse') { // Zeigerbewegung neigt das Modell leicht
      hovering = true; view.hy = ((e.clientX - r.left) / r.width - 0.5) * 0.3; view.hp = ((e.clientY - r.top) / r.height - 0.5) * 0.14;
    }
    bump();
  });
  const up = (e) => { if (!dragging) return; dragging = false; canvas.classList.remove('grab'); try { canvas.releasePointerCapture(e.pointerId); } catch { /* schon frei */ } bump(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { hovering = false; wake(); });
  canvas.addEventListener('wheel', (e) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); view.zoom = Math.max(0.6, Math.min(1.5, view.zoom * (1 + e.deltaY * 0.0015))); bump(); }, { passive: false });
  el.addEventListener('keydown', (e) => {
    const m = { ArrowLeft: () => { view.yaw -= 0.15; }, ArrowRight: () => { view.yaw += 0.15; }, ArrowUp: () => { view.pitch = Math.min(limits.pitchMax, view.pitch + 0.08); },
      ArrowDown: () => { view.pitch = Math.max(limits.pitchMin, view.pitch - 0.08); }, '+': () => { view.zoom = Math.max(0.6, view.zoom - 0.1); }, '-': () => { view.zoom = Math.min(1.5, view.zoom + 0.1); },
      0: () => { view.yaw = -0.5; view.pitch = 0.12; view.zoom = 1; } }[e.key];
    if (!m) return;
    e.preventDefault(); m(); bump();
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
  Object.assign(cur.show, tgt.show); Object.assign(cur.pose, tgt.pose); cur.color.copy(tgt.color); cur.rough = tgt.rough; cur.metal = tgt.metal; shown.dist = tgtDist; shown.ty = centerY;
  resize();

  return {
    update(k, cfg) { cfgNow = { finish: cfg.finish, mount: cfg.mount, extras: [...(cfg.extras ?? [])] }; setTarget(k, cfgNow); },
    destroy() {
      cancelAnimationFrame(raf); clearInterval(clock); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis);
      scene.traverse((o) => { o.geometry?.dispose(); });
      for (const m of [body, dark, glass, wallMat, shadowMat]) m.dispose();
      screen.tex.dispose(); scene.environment?.dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
