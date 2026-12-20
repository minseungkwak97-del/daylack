import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { dress, normalise, offset, hideLooseWheels, prepBag, fitBag } from "./materials.js?v=8";

const MODEL = "models/daylack.glb?v=8";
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
Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, enableZoom: false, enablePan: false,
  minPolarAngle: 0.6, maxPolarAngle: 1.62, autoRotate: !reduce, autoRotateSpeed: 0.8 });

const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(3, 5, 4); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 });
const rim = new THREE.DirectionalLight(0xdfe3ff, 1.2); rim.position.set(-4, 3, -3);
scene.add(key, rim, new THREE.HemisphereLight(0xeef0ff, 0x9a9ab8, 0.55));

const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.18 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

let model, parts = [], mode = "rotate", ex = 0, exT = 0, liftY = 0, hT = 0, step = 0.5;
const v = new THREE.Vector3();

function frame(k = 1) {
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const r = Math.max(size.y, size.x * 1.2) * 0.5;
  const d = (r / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.3 * k;
  const dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(c);
  camera.position.copy(c).addScaledVector(dir, d);
  controls.update();
}
function resize() {
  const w = hero.clientWidth, h = hero.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (model) frame(w / h < 0.9 ? 1.45 : 1);
}

new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(MODEL, gltf => {
  model = gltf.scene;
  const meshes = dress(model);
  meshes.forEach(m => { if (m.pack) m.obj.visible = false; });
  hideLooseWheels(meshes);
  const s = normalise(model);
  step = 0.56 * s;                         // one lift notch = 560 mm in the Rhino model
  scene.add(model);
  // exploded view: bucket meshes into coarse spatial cells and push each cell out from the centre
  const c = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3()), cells = new Map();
  meshes.forEach(m => {
    const b = new THREE.Box3().setFromObject(m.obj).getCenter(new THREE.Vector3());
    const k = [b.x, b.y, b.z].map(x => Math.round(x / 0.3)).join();
    if (!cells.has(k)) cells.set(k, { sum: new THREE.Vector3(), n: 0, items: [] });
    const cell = cells.get(k); cell.sum.add(b); cell.n++; cell.items.push(m);
  });
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  cells.forEach(cell => {
    const d = cell.sum.divideScalar(cell.n).sub(c); d.y *= 0.45; if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
    d.normalize().multiplyScalar(0.2 + rnd() * 0.14);
    cell.items.forEach(m => {
      parts.push({ ...m, home: m.obj.position.clone(), dir: d });
    });
  });
  // scanned backpack replaces the Rhino placeholder pack (shown in height mode)
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load('models/backpack.glb?v=8', g => {
    const bag = fitBag(prepBag(g.scene), parts);
    bag.visible = mode === 'height'; scene.add(bag);
    parts.push({ obj: bag, grp: 'lift', pack: true, bag: true, home: bag.position.clone(), dir: new THREE.Vector3() });
  });
  camera.position.set(2.4, 1.4, 4.4);
  resize();
  canvas.classList.add("ready"); hero.classList.add("live");
  document.getElementById('loader')?.classList.add('done');
}, e => {
  const bar = document.querySelector('#loader i');
  if (bar && e.total) bar.style.transform = 'scaleX(' + (e.loaded / e.total) + ')';
}, () => { document.getElementById('loader')?.classList.add('done'); /* no GLB: the fallback render stays */ });

const LABELS = { rotate: "", height: "LIFT · 3 LEVELS", explode: "EXPLODED" };
document.querySelectorAll(".hud-modes button").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".hud-modes button").forEach(x => x.classList.toggle("on", x === b));
  mode = b.dataset.mode; hT = 0;
  exT = mode === "explode" ? 1 : 0;
  controls.autoRotate = !reduce && mode !== "explode";
  parts.forEach(p => { if (p.pack) p.obj.visible = p.bag ? mode === 'height' : false; });
  if (label) label.textContent = LABELS[mode];
}));

// lift cycle in notches below the top position: -2 → -1 → 0 → back to -2 (eased, with holds)
const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
function liftAt(t) {
  const seq = [-2, -1, 0, -2], seg = 1.7, i = Math.floor(t / seg) % (seq.length - 1), f = (t % seg) / seg;
  const k = ease(Math.min(1, Math.max(0, (f - 0.35) / 0.65)));   // hold, then move
  return seq[i] + (seq[i + 1] - seq[i]) * k;
}

addEventListener("resize", resize); resize();
let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!visible || !model) return;
  ex += (exT - ex) * (1 - Math.exp(-dt * 5));
  if (mode === "height") { hT += dt; liftY = liftAt(hT) * step; }
  else liftY += (0 - liftY) * (1 - Math.exp(-dt * 5));
  for (const p of parts) {
    v.copy(p.dir).multiplyScalar(ex);
    if (p.grp === "lift") v.y += liftY;
    offset(p.obj, p.home, v);
  }
  controls.update();
  renderer.render(scene, camera);
});
