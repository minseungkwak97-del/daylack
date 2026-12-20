import * as THREE from "three";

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

// ── Backpack asset ("Backpack" by theglenster, CC BY, Sketchfab) ──
// The scan ships unlit with baked colour; give it a lit material so it takes the scene light and shadows.
export function prepBag(bag) {
  bag.traverse(o => {
    if (!o.isMesh) return;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    const map = o.material.map; if (map) map.colorSpace = THREE.SRGBColorSpace;
    o.material = new THREE.MeshStandardMaterial({ map, color: new THREE.Color(1.35, 1.35, 1.35), roughness: 0.86, metalness: 0, envMapIntensity: 0.8 });
    o.castShadow = o.receiveShadow = true;
  });
  return bag;
}

// Mount the bag exactly in the Rhino placeholder pack's slot: back panel against the frame mesh,
// base on the lift tray, inside the compression straps. Width/height follow the slot; depth is
// squashed to the slot so the scan's protruding shoulder straps don't push it through the frame.
export function fitBag(bag, parts, yaw = 0, fill = [1.0, 1.0, 0.98]) {
  const pack = new THREE.Box3(), tubes = new THREE.Box3();
  parts.forEach(p => { if (p.pack) pack.expandByObject(p.obj); if (p.role === "tube") tubes.expandByObject(p.obj); });
  const pc = pack.getCenter(new THREE.Vector3()), tc = tubes.getCenter(new THREE.Vector3());
  const ps = pack.getSize(new THREE.Vector3());
  const face = Math.atan2(tc.x - pc.x, tc.z - pc.z);       // back panel (local +Z) toward the frame
  bag.rotation.set(0, face + yaw, 0);
  bag.scale.set(1, 1, 1); bag.position.set(0, 0, 0); bag.updateMatrixWorld(true);
  const n = new THREE.Box3().setFromObject(bag).getSize(new THREE.Vector3());
  const along = Math.abs(Math.cos(face)) > 0.7;           // frame lies along world Z from the pack
  const w = along ? ps.x : ps.z, d = along ? ps.z : ps.x, nw = along ? n.x : n.z, nd = along ? n.z : n.x;
  bag.scale.set(w * fill[0] / nw, ps.y * fill[1] / n.y, d * fill[2] / nd);
  bag.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(bag), bc = b.getCenter(new THREE.Vector3());
  bag.position.set(pc.x - bc.x, pack.min.y - b.min.y, pc.z - bc.z);
  bag.updateMatrixWorld(true);
  return bag;
}
