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

// ── Backpack: a clean daypack built from primitives ──
// Form after a slim olive frame daypack (body narrowing toward the top, side compression straps),
// kept as plain as a basic daypack: body, front pocket, zips, grab handle, small patch.
// Local frame: base at y=0, centred in x/z, back panel facing +Z (toward the frame).
const BAG = {
  shell: M(0x5f6a48, 0.86, 0),   // olive
  pocket: M(0x56603f, 0.88, 0),  // slightly darker olive
  web: M(0x25272a, 0.75, 0),     // zips, straps, handle
  pull: M(0xf2641c, 0.45, 0),    // orange pulls, same accent as the frame
};
const KX = 0.86, KZ = 0.9;       // top width / depth relative to the base
const taperAt = (y, H) => 1 + (KX - 1) * Math.min(Math.max(y / H, 0), 1);
const taperZ = (y, H) => 1 + (KZ - 1) * Math.min(Math.max(y / H, 0), 1);
function rbox(w, h, d, r, mat) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(r, w / 2, h / 2, d / 2) * 0.999), mat);
  m.castShadow = m.receiveShadow = true; return m;
}
export function makeBag(W, H, D) {
  const g = new THREE.Group(); g.name = "bag";
  const add = (m, x, y, z) => { m.position.set(x, y, z); g.add(m); return m; };
  const r = Math.min(D * 0.45, W * 0.3), t = H * 0.007, e = t * 0.6;
  // body: rounded box, tapered toward the top
  const body = rbox(W, H, D, r, BAG.shell), pos = body.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + H / 2;
    pos.setX(i, pos.getX(i) * taperAt(y, H)); pos.setZ(i, pos.getZ(i) * taperZ(y, H));
  }
  pos.needsUpdate = true; add(body, 0, H / 2, 0);   // keep the original smooth normals (taper is gentle)
  const halfW = y => W / 2 * taperAt(y, H), front = y => -D / 2 * taperZ(y, H);
  // front pocket (lower third), its zip and pull
  const pw = W * 0.66, ph = H * 0.34, pd = D * 0.22, py = H * 0.07 + ph / 2;
  const pz = front(py) + pd * 0.22, pf = pz - pd / 2;
  const pocket = rbox(pw, ph, pd, pd * 0.48, BAG.pocket); pocket.rotation.x = -0.05; add(pocket, 0, py, pz);
  add(rbox(pw * 0.78, t * 1.5, t * 1.5, t * 0.7, BAG.web), 0, py + ph * 0.34, pf + t * 0.5);
  add(rbox(W * 0.03, H * 0.06, t, t * 0.5, BAG.pull), pw * 0.27, py + ph * 0.34 - H * 0.032, pf - t * 0.3);
  // small patch on the upper front
  const ay = H * 0.7; add(rbox(W * 0.2, H * 0.085, t * 1.2, t * 1.2, BAG.pocket), 0, ay, front(ay) - t * 0.2);
  // main zip: up one side, over the top, down the other (follows the taper)
  const zz = -D * 0.03, k = 0.7071, pts = [];
  const side = [[H * 0.4, 0], [H - r, 0], [H - r + r * k, 1], [H, 2]];
  const P = (s, [y, c]) => {
    const hw = halfW(Math.min(y, H)), x = c === 0 ? hw + e : c === 1 ? hw - r + (r + e) * k : hw - r;
    return new THREE.Vector3(s * x, c === 2 ? H + e : c === 1 ? y + e * k : y, zz);
  };
  side.forEach(p => pts.push(P(-1, p))); side.slice().reverse().forEach(p => pts.push(P(1, p)));
  const zip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), 90, t, 6), BAG.web);
  zip.castShadow = true; g.add(zip);
  for (const s of [-1, 1]) add(rbox(W * 0.03, t, D * 0.12, t * 0.5, BAG.pull), s * W * 0.06, H + e + t, zz - D * 0.05);
  // side compression straps: two per side, each with a buckle
  for (const s of [-1, 1]) for (const y of [H * 0.32, H * 0.62]) {
    const x = s * (halfW(y) + t * 0.6), dz = D * taperZ(y, H) * 0.62;
    add(rbox(t * 1.4, H * 0.028, dz, t * 0.6, BAG.web), x, y, -D * 0.04);
    add(rbox(t * 2.6, H * 0.04, D * 0.07, t, BAG.web), x + s * t, y, -D * 0.22);
  }
  // grab handle near the back
  const handle = new THREE.Mesh(new THREE.TorusGeometry(W * 0.1, t * 1.5, 8, 24, Math.PI), BAG.web);
  handle.castShadow = true; add(handle, 0, H - D * 0.03, D * 0.2);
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
