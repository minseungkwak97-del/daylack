import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// AF21 SilverGrip (Rhino AF21-Folded-v2). GLB in metres, Y-up, glTF Z = -Rhino Y.
// Tagged nodes "<role>__<group>_<idx>":
//   role  silver | dark | web | fab | orange
//   group fix (frame) | lift (carriage) | rot (seat legs, fold about the hinge) | hide (seat sling)
//         lo / up (cuffs that slide when folding)
// "Blender" coords below = (Rhino - origin) / 1000 with Rhino axes, as in the render scripts.
const B2G = (x, y, z) => [x + 78.58794, z - 2.529, -(y + 35.885)];

const M = (c, r, metal = 0, env = 1) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: metal, envMapIntensity: env, side: THREE.DoubleSide });
export function afMaterials() {
  return {
    silver: M(0xc9cdd3, 0.27, 0.85, 1.5), dark: M(0x2e3440, 0.6, 0.12), web: M(0x2a3142, 0.8, 0),
    fab: M(0x4d5766, 0.9, 0), orange: M(0xf2641c, 0.45, 0), rubber: M(0x16181d, 0.85, 0),
  };
}

function cloth(x, t) {
  let a = Math.min(1, t / .16) * Math.PI / 2, y = 1.70 + .105 * Math.sin(a), z = 1.67 - .105 * (1 - Math.cos(a));
  if (t > .16) z -= Math.min(.47, t - .16);
  if (t > .63) { a = Math.min(1, (t - .63) / 1.19) * Math.PI / 2; y -= .763 * (1 - Math.cos(a)); z -= .763 * Math.sin(a); }
  if (t > 1.82) y -= t - 1.82;
  return [x, y, z];
}
function sheet(nx, ny, fn, mat) {
  const pos = [], idx = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) pos.push(...B2G(...fn(i / nx, j / ny)));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const k = i * (ny + 1) + j; idx.push(k, k + 1, k + ny + 2, k, k + ny + 2, k + ny + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; return o;
}
function wheel(MAT, side) {
  const x = side * 1.25, g = new THREE.Group(), hub = new THREE.Group();
  const [cx, cy, cz] = B2G(x, .04, -.49);
  g.position.set(cx, cy, cz); hub.name = "hub"; g.add(hub);
  for (const [r, d, m] of [[.36, .2, "rubber"], [.27, .21, "dark"], [.226, .224, "silver"], [.116, .24, "dark"], [.054, .38, "orange"]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, 64), MAT[m]); c.rotation.z = Math.PI / 2; hub.add(c);
  }
  // tread blocks so the roll reads
  for (let i = 0; i < 24; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(.19, .03, .05), MAT.rubber), a = i / 24 * Math.PI * 2;
    t.position.set(0, Math.cos(a) * .36, Math.sin(a) * .36); t.rotation.x = -a; hub.add(t);
  }
  const box = (bx, by, bz, sx, sy, sz, r) => {   // Blender centre/size → local
    const b = new THREE.Mesh(new RoundedBoxGeometry(sx, sz, sy, 3, r), MAT.dark);
    const p = B2G(bx, by, bz); b.position.set(p[0] - cx, p[1] - cy, p[2] - cz); g.add(b);
  };
  for (const s of [-1, 1]) box(x + .15 * s, .04, -.315, .059, .141, .49, .025);
  box(x, .04, -.065, .36, .21, .126, .045);
  g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return g;
}

// rail lean per 300 mm notch in the folded lift (Rhino Y, mm) — from the rail centreline
const RAILDY = [0, -4.5, -12.1, -23.2];
export const railLean = n => { const i = Math.min(2, Math.max(0, Math.floor(n))), f = n - i; return (RAILDY[i] + (RAILDY[i + 1] - RAILDY[i]) * f) / 1000; };

export function rigAF21(model, MAT = afMaterials()) {
  const G = { hide: [], rot: [], lo: [], up: [], lift: [], fix: [] }, tagged = [], fade = [];
  model.traverse(o => { if (/__/.test(o.name)) tagged.push(o); });
  for (const o of tagged) {
    const [role, rest] = o.name.split("__"), grp = rest.split("_")[0];
    let mat = MAT[role] || MAT.dark;
    if (grp === "hide") { mat = mat.clone(); mat.transparent = true; fade.push(mat); }
    o.traverse(c => { if (c.isMesh) { c.material = mat; c.castShadow = c.receiveShadow = true; } });
    (G[grp] || G.fix).push(o); o.userData.grp = grp;
  }
  const wrapFab = Object.assign(MAT.fab.clone(), { transparent: true }), wrapOr = Object.assign(MAT.orange.clone(), { transparent: true });
  const wrap = [
    sheet(60, 120, (u, w) => cloth(-1.23 + 2.46 * u, 2.49 * w), wrapFab),
    sheet(1, 120, (u, w) => cloth(-1.252 + .022 * u, 2.49 * w), wrapOr),
    sheet(1, 120, (u, w) => cloth(1.23 + .022 * u, 2.49 * w), wrapOr),
    sheet(40, 30, (u, w) => { const x = -1.23 + 2.46 * u, y = .28 + 1.42 * w; return [x, y, 1.664 - .047 * (1 - (x / 1.23) ** 2) * Math.sin(Math.PI * (y - .28) / 1.42)]; }, wrapFab),
  ];
  // hierarchy: model ⊃ lift ⊃ (carriage, sling, wrap, hub ⊃ seat legs)
  const lift = new THREE.Group(), hub = new THREE.Group();
  model.add(lift); hub.position.set(0, -0.964, -37.585); lift.add(hub);
  model.updateMatrixWorld(true);
  G.lift.forEach(o => lift.attach(o)); G.hide.forEach(o => lift.attach(o)); G.rot.forEach(o => hub.attach(o));
  wrap.forEach(o => { o.visible = false; lift.add(o); });
  const wheels = [wheel(MAT, -1), wheel(MAT, 1)];
  wheels.forEach(w => { w.visible = false; model.add(w); });
  const homes = new Map(tagged.map(o => [o, o.position.clone()]));
  const v = new THREE.Vector3();
  return {
    G, tagged, wrap, wheels, lift, hub, homes, MAT,
    hubs: wheels.map(w => w.getObjectByName("hub")),
    // k: 0 open seat … 1 folded
    fold(k) {
      hub.rotation.x = -Math.PI / 2 * k;
      for (const o of G.lo) o.position.copy(homes.get(o)).add(v.set(0, 0.88 * k, 0.106 * k));
      for (const o of G.up) o.position.copy(homes.get(o)).add(v.set(0, 0.23 * k, 0.04 * k));
      fade.forEach(m => m.opacity = 1 - Math.min(1, k / 0.35));
      G.hide.forEach(o => o.visible = k < 0.35);
      const w = Math.min(1, Math.max(0, (k - 0.75) / 0.25));
      wrapFab.opacity = wrapOr.opacity = w; wrap.forEach(o => o.visible = w > 0.01);
    },
    // carriage height in metres (model units) with the rail's backward lean
    raise(h, dz = 0.062 * h) { lift.position.set(0, h, dz); },
  };
}
