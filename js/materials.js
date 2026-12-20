import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Rhino object names are tagged "<role>__<group>_<n>" at export time.
// role: tube | steel | orange | rubber | fabric | mesh | black | cRRGGBB (pack, own colour)
// group: fix | lift | wheel | seat
const M = (c, r, m = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, side: THREE.DoubleSide, ...extra });

export function makeMaterials() {
  return {
    tube: M(0xd9dce1, 0.26, 0.9, { envMapIntensity: 1.5 }),
    steel: M(0xb9bec5, 0.32, 0.85, { envMapIntensity: 1.4 }),
    orange: M(0xf2641c, 0.45, 0),
    rubber: M(0x232529, 0.85, 0),
    fabric: M(0x5b6069, 0.95, 0),
    mesh: M(0x4f555d, 0.85, 0),
    black: M(0x3a3e45, 0.7, 0),
  };
}

export function parseName(name) {
  const [role = "", rest = ""] = name.split("__");
  return { role, grp: rest.split("_")[0] };
}

// assign materials; returns meshes with their role/group
export function dress(model, mats = makeMaterials()) {
  const cache = {}, out = [];
  model.traverse(o => {
    if (!o.isMesh) return;
    // multi-primitive Rhino objects load as a Group (tagged) with untagged child meshes
    let t = o; while (t && !/__/.test(t.name)) t = t.parent;
    const { role, grp } = parseName(t ? t.name : "");
    if (/^c[0-9a-f]{6}$/.test(role)) {
      // pack: keep its own colour, lift it slightly so it reads on the light background
      o.material = cache[role] ||= M(new THREE.Color("#" + role.slice(1)).offsetHSL(0, 0, 0.06), 0.9, 0);
    } else if (mats[role]) o.material = mats[role];
    o.castShadow = o.receiveShadow = true;
    out.push({ obj: o, role, grp, pack: role.startsWith("c") && role.length === 7 });
  });
  return out;
}

// the Rhino file keeps a spare pair of wheels floating behind the frame: hide wheel parts
// whose centre is not within reach of the frame tubes (call after the model is placed)
export function hideLooseWheels(parts, reach = 0.2) {
  parts.forEach(p => p.obj.updateWorldMatrix(true, false));   // boxes are wrong until world matrices exist
  const tubes = new THREE.Box3();
  parts.forEach(p => { if (p.role === "tube") tubes.expandByObject(p.obj); });
  if (tubes.isEmpty()) return;
  tubes.expandByVector(new THREE.Vector3(reach, 10, reach));
  const c = new THREE.Vector3();
  parts.forEach(p => {
    if (p.grp !== "wheel") return;
    new THREE.Box3().setFromObject(p.obj).getCenter(c);
    if (!tubes.containsPoint(c)) { p.obj.visible = false; p.loose = true; }
  });
}

// bounding box of what is actually shown (hidden pack / loose wheels excluded)
export function visibleBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse(o => {
    if (!o.isMesh) return;
    for (let t = o; t; t = t.parent) if (!t.visible) return;
    box.expandByObject(o);
  });
  return box;
}

// stand the model on y=0, centred, height ~2 units. returns metres->units scale
export function normalise(model, height = 2) {
  let box = visibleBox(model);
  const raw = box.max.y - box.min.y, s = height / raw;
  model.scale.setScalar(s);
  box = visibleBox(model);
  model.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
  model.updateMatrixWorld(true);
  return s; // GLB is in metres, so 0.56 m (one lift step) = 0.56 * s units
}

// move an object by a world-space vector, from its stored home position
const tmp = new THREE.Vector3(), inv = new THREE.Matrix3();
export function offset(obj, home, v) {
  inv.setFromMatrix4(obj.parent.matrixWorld).invert();
  obj.position.copy(home).add(tmp.copy(v).applyMatrix3(inv));
}

// ── Backpack: a clean daypack built from primitives (body, base, front pocket, zips, pulls, grab handle) ──
// Local frame: base at y=0, centred in x/z, back panel facing +Z (toward the frame).
const BAG = {
  shell: M(0x6e7455, 0.88, 0),   // olive canvas
  panel: M(0x4a4f3b, 0.9, 0),    // darker olive: base + pocket
  web: M(0x26282b, 0.75, 0),     // zips, handle
  pull: M(0xf2641c, 0.45, 0),    // orange pulls, same accent as the frame
};
function rbox(w, h, d, r, mat) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(r, w / 2, h / 2, d / 2) * 0.999), mat);
  m.castShadow = m.receiveShadow = true; return m;
}
export function makeBag(W, H, D) {
  const g = new THREE.Group(); g.name = "bag";
  const add = (m, x, y, z) => { m.position.set(x, y, z); g.add(m); return m; };
  const r = D * 0.42, e = H * 0.004, t = H * 0.0075;
  add(rbox(W, H, D, r, BAG.shell), 0, H / 2, 0);                         // main body
  add(rbox(W * 1.01, 2 * r, D * 1.01, r, BAG.panel), 0, r * 0.98, 0);     // base bumper, same corner radius as the body
  const pw = W * 0.7, ph = H * 0.4, pd = D * 0.26, py = H * 0.1 + ph / 2;
  const pz = -D / 2 + pd * 0.2, pf = pz - pd / 2;                        // pocket centre / front face
  add(rbox(pw, ph, pd, pd * 0.45, BAG.panel), 0, py, pz);                // front pocket
  add(rbox(pw * 0.8, t * 1.6, t * 1.6, t * 0.8, BAG.web), 0, py + ph * 0.36, pf + t * 0.4); // pocket zip
  add(rbox(W * 0.035, H * 0.075, t, t * 0.5, BAG.pull), pw * 0.28, py + ph * 0.36 - H * 0.04, pf - t * 0.2); // pocket pull
  // main zip: up one side, over the top, down the other
  const k = 0.7071, zz = -D * 0.04, pts = [];
  for (const s of [-1, 1]) {
    const side = [[W / 2 + e, H * 0.42], [W / 2 + e, H - r], [W / 2 - r + (r + e) * k, H - r + (r + e) * k], [W / 2 - r, H + e]];
    (s < 0 ? side : side.slice().reverse()).forEach(([x, y]) => pts.push(new THREE.Vector3(s * x, y, zz)));
  }
  const zip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), 80, t, 6), BAG.web);
  zip.castShadow = true; g.add(zip);
  for (const s of [-1, 1]) add(rbox(W * 0.035, t, D * 0.13, t * 0.5, BAG.pull), s * W * 0.07, H + e + t, zz - D * 0.06); // top pulls
  const handle = new THREE.Mesh(new THREE.TorusGeometry(W * 0.11, t * 1.4, 8, 24, Math.PI), BAG.web);
  handle.castShadow = true; add(handle, 0, H - D * 0.02, D * 0.2);        // grab handle near the back
  return g;
}

// Mount the bag in the Rhino placeholder pack's slot: back panel against the frame mesh,
// base on the lift tray, inside the compression straps.
export function mountBag(parts, yaw = 0, fill = [0.98, 1.0, 0.96]) {
  const pack = new THREE.Box3(), tubes = new THREE.Box3();
  parts.forEach(p => { if (p.pack) pack.expandByObject(p.obj); if (p.role === "tube") tubes.expandByObject(p.obj); });
  const pc = pack.getCenter(new THREE.Vector3()), tc = tubes.getCenter(new THREE.Vector3());
  const ps = pack.getSize(new THREE.Vector3());
  const face = Math.atan2(tc.x - pc.x, tc.z - pc.z);       // local +Z (back) toward the frame
  const along = Math.abs(Math.cos(face)) > 0.7;
  const w = along ? ps.x : ps.z, d = along ? ps.z : ps.x;
  const bag = makeBag(w * fill[0], ps.y * fill[1], d * fill[2]);
  bag.rotation.set(0, face + yaw, 0);
  bag.position.set(pc.x, pack.min.y, pc.z);
  bag.updateMatrixWorld(true);
  return bag;
}
