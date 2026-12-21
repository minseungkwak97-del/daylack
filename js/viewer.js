import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { visibleBox, offset } from "./materials.js?v=10";
import { rigAF21, railLean } from "./af21.js?v=1";

const MODEL = "models/af21.glb?v=1";
const hero = document.getElementById("stage");
const canvas = document.getElementById("gl");
const label = document.getElementById("mode-label");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
const controls = new OrbitControls(camera, canvas);
// OrbitControls sets inline touch-action:none during setup.
canvas.style.touchAction = 'pan-y pinch-zoom';
Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, enableZoom: false, enablePan: false,
  minPolarAngle: 0.6, maxPolarAngle: 1.62, autoRotate: !reduce, autoRotateSpeed: 0.8 });

const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(3, 5, 4); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 3, bottom: -1.5 });
const rim = new THREE.DirectionalLight(0xdfe3ff, 1.2); rim.position.set(-4, 3, -3);
scene.add(key, rim, new THREE.HemisphereLight(0xeef0ff, 0x9a9ab8, 0.55));

const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.18 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

let model, rig, parts = [], mode = "rotate", ex = 0, exT = 0, fk = 0, fkT = 0, h = 0, hT = 0;
const v = new THREE.Vector3();

function frame(k = 1) {
  const box = visibleBox(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const r = Math.max(size.y, size.x * 1.2) * 0.5;
  const d = (r / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.3 * k;
  const dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(c);
  camera.position.copy(c).addScaledVector(dir, d);
  controls.update();
}
// Reserve the space between the navigation and the title for the mobile model.
const title = hero.querySelector(".hero-title");
const header = document.querySelector("header.site");
const compact = matchMedia("(max-width: 820px), (max-height: 520px) and (max-width: 960px)");
const view = new THREE.Matrix4(), bounds = new THREE.Box3(), partBox = new THREE.Box3();
let viewport, zoom;

function fitMobile(dt) {
  if (!viewport) return;
  const { width, height, top, bottom } = viewport;
  camera.updateMatrixWorld();
  model.updateMatrixWorld();
  bounds.makeEmpty();
  // Project each visible part separately so moving the seat or exploding the
  // assembly cannot push a handle or shoulder strap outside the safe area.
  model.traverseVisible(o => {
    if (!o.isMesh) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    view.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
    partBox.copy(o.geometry.boundingBox).applyMatrix4(view);
    const { min, max } = partBox;
    for (let i = 0; i < 2; i++) {
      const depth = i ? -max.z : -min.z;
      bounds.expandByPoint(v.set(min.x / depth, min.y / depth, 0));
      bounds.expandByPoint(v.set(max.x / depth, max.y / depth, 0));
    }
  });
  if (bounds.isEmpty()) return;
  const size = bounds.getSize(v);
  const fit = Math.min(width * .88 / size.x, (bottom - top) / size.y);
  // Pull back immediately for clearance, ease in when the silhouette narrows.
  zoom = zoom == null ? fit : Math.min(fit, THREE.MathUtils.damp(zoom, fit, 3, dt));
  const center = bounds.getCenter(v);
  camera.zoom = 2 * zoom * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / height;
  camera.updateProjectionMatrix();
  const projection = camera.projectionMatrix;
  projection.elements[8] = 2 * zoom * center.x / width;
  projection.elements[9] = (2 * zoom * center.y + top + bottom) / height - 1;
  camera.projectionMatrixInverse.copy(projection).invert();
}

function resize() {
  const w = hero.clientWidth, hh = hero.clientHeight;
  renderer.setSize(w, hh, false);
  viewport = compact.matches ? {
    width: w, height: hh,
    top: header.offsetHeight + 14,
    bottom: title.offsetTop - 28
  } : null;
  if (viewport) canvas.style.setProperty('--title-top', title.offsetTop + 'px');
  zoom = null;
  camera.zoom = 1;
  camera.aspect = w / hh; camera.updateProjectionMatrix();
  if (model) { frame(w / hh < 0.9 ? 1.45 : 1); fitMobile(0); }
}

new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(MODEL, gltf => {
  model = gltf.scene;
  rig = rigAF21(model);
  // stand on the floor, 2 units tall
  let box = visibleBox(model); const s = 2 / (box.max.y - box.min.y);
  model.scale.setScalar(s); box = visibleBox(model);
  model.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
  model.updateMatrixWorld(true);
  scene.add(model);
  // exploded view: bucket parts into coarse spatial cells and push each cell out from the centre
  const c = visibleBox(model).getCenter(new THREE.Vector3()), cells = new Map();
  rig.tagged.forEach(o => {
    const b = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const k = [b.x, b.y, b.z].map(x => Math.round(x / 0.3)).join();
    if (!cells.has(k)) cells.set(k, { sum: new THREE.Vector3(), n: 0, items: [] });
    const cell = cells.get(k); cell.sum.add(b); cell.n++; cell.items.push(o);
  });
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  cells.forEach(cell => {
    const d = cell.sum.divideScalar(cell.n).sub(c); d.y *= 0.45; if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
    d.normalize().multiplyScalar(0.2 + rnd() * 0.14);
    cell.items.forEach(o => parts.push({ obj: o, dir: d }));
  });
  camera.position.set(-3.4, 1.4, 2.4);
  resize();
  renderer.render(scene, camera);
  hero.classList.add("live");
  document.getElementById('loader')?.classList.add('done');
}, e => {
  const bar = document.querySelector('#loader i');
  if (bar && e.total) bar.style.transform = 'scaleX(' + (e.loaded / e.total) + ')';
}, () => { document.getElementById("loader").textContent = "3D 모델을 불러오지 못했습니다. 페이지를 새로고침해 주세요."; });

const LABELS = { rotate: "", height: "LIFT · 3 LEVELS", fold: "FOLD · 4-NOTCH LIFT", explode: "EXPLODED" };
document.querySelectorAll(".hud-modes button").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".hud-modes button").forEach(x => x.classList.toggle("on", x === b));
  mode = b.dataset.mode; hT = 0;
  exT = mode === "explode" ? 1 : 0;
  fkT = mode === "fold" ? 1 : 0;
  controls.autoRotate = !reduce && mode !== "explode";
  if (label) label.textContent = LABELS[mode];
}));

const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
// cycle through stops with a hold at each: returns a fractional stop index
function cycle(t, seq, seg = 1.7) {
  const i = Math.floor(t / seg) % (seq.length - 1), f = (t % seg) / seg;
  const k = ease(Math.min(1, Math.max(0, (f - 0.35) / 0.65)));
  return seq[i] + (seq[i + 1] - seq[i]) * k;
}
const H3 = [0, 0.3, 0.9];   // carriage stops (m, model units)

const layoutObserver = new ResizeObserver(resize);
[hero, header, title].forEach(el => layoutObserver.observe(el));
addEventListener("resize", resize); resize();
let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!visible || !model) return;
  const lerp = (a, b) => a + (b - a) * (1 - Math.exp(-dt * 5));
  ex = lerp(ex, exT); fk = lerp(fk, fkT);
  rig.fold(fk);
  if (mode === "height") {
    hT += dt; const n = cycle(hT, [0, 1, 2, 0]), i = Math.min(1, Math.floor(n));
    h = H3[i] + (H3[i + 1] - H3[i]) * (n - i); rig.raise(h);
  } else if (mode === "fold" && fk > 0.97) {
    hT += dt; const n = cycle(hT, [0, 1, 2, 3, 0], 1.4);
    h = 0.3 * n; rig.raise(h, -railLean(n));
  } else { h = lerp(h, 0); rig.raise(h); }
  // explode on top of the rig pose (lo / up cuffs already got their fold offset from rig.fold)
  for (const p of parts) {
    const g = p.obj.userData.grp;
    if (g === "lo" || g === "up") { if (ex > 1e-3) p.obj.position.add(v.copy(p.dir).multiplyScalar(ex).applyMatrix3(new THREE.Matrix3().setFromMatrix4(p.obj.parent.matrixWorld).invert())); }
    else { v.copy(p.dir).multiplyScalar(ex); offset(p.obj, rig.homes.get(p.obj), v); }
  }
  controls.update();
  fitMobile(dt);
  renderer.render(scene, camera);
});
