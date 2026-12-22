/**
 * Dụng cụ minh họa 3D dựng bằng hình khối three (không tải file) cho các bài squat dùng chung clip Air Squat:
 * - chair  : ghế cao 45 cm đặt sau lưng; clip được lấy mẫu lại để xuống tới khi mông chạm mặt ghế, dừng ngắn, đứng lên.
 * - goblet : tạ ấm ôm sát trước ngực; track tay của clip được thay bằng tư thế khuỷu gập cố định so với ngực
 *            (tay là con của cột sống nên tạ đi theo thân).
 * - band   : một vòng dây ôm cả hai đùi ngay trên gối, bám theo xương đùi và giãn theo chuyển động.
 * Chỉ Exercise3DViewer import file này (viewer được nạp động) → three không vào bundle ban đầu của trang.
 *
 * Gọi setupExerciseProp khi nhân vật còn ở ma trận đơn vị (trước khi đổi tỉ lệ / thêm vào scene): mọi số đo là cm
 * trong hệ toạ độ nhân vật. Các con số dưới đây đo bằng node trên lưới da đã skinning của air_squat.fbx.
 */
import * as THREE from "three";
import type { PropKind } from "@/lib/exercise3d";

export interface ExerciseProp {
  /** Clip dùng cho bài (đã lấy mẫu lại / thay track tay nếu cần). */
  clip: THREE.AnimationClip;
  /** Gọi mỗi khung sau mixer.update (dây bám đùi). */
  update(): void;
  /** Giải phóng geometry/material của dụng cụ và gỡ khỏi nhân vật. */
  dispose(): void;
  /** Các đối tượng dụng cụ (để kiểm tra). */
  objects: THREE.Object3D[];
}

/** Đo trên air_squat.fbx (clip 1,867 s, đáy squat 0,81 s), lưới da đã skinning:
 *  - da cẳng chân/bàn chân trong dải cao 0–45,5 cm lùi về sau nhiều nhất z = −8,1 cm (lúc đứng lên) → mép trước
 *    mặt ngồi đặt ở z = −9,5 để ghế không chạm bắp chân ở mọi khung;
 *  - da mông trên mặt ngồi (z −35…−9,5) xuống tới 45,3 cm ở t = 0,559 s (đi xuống) và 1,050 s (đi lên). */
const AIR_SQUAT_DURATION = 1.8667;
const CHAIR = {
  tDown: 0.559, // s: mông chạm mặt ghế khi đi xuống
  tUp: 1.05, // s: mông rời mặt ghế khi đứng lên
  hold: 0.35, // s: dừng ngắn trên ghế
  seatTop: 45, // cm
  seatThickness: 4,
  seatZ: [-35, -9.5] as const, // mặt ngồi từ z −35 tới −9,5 (mép trước sau bắp chân)
  halfWidth: 18,
  legInset: { x: 14, zBack: -33, zFront: -11.5 },
  backZ: [-38, -35] as const,
  backTop: 88,
};
// slab ±3 cm: mặt phẳng dây cắt xiên qua đùi khi hai gối mở ra → lấy mặt cắt dày hơn để bao lồi phủ đủ
const BAND = { aboveKnee: 11, slab: 3, clearance: 0.3, tube: 0.7, samples: 72, radial: 8 };
const GOBLET = {
  handTarget: { x: 5, dy: -6, z: 22 }, // so với Spine2 ở tư thế đứng: ±5 cm hai bên, thấp 6 cm, trước 22 cm
  bellRadius: 9,
  handleRadius: 5.2,
  handleTube: 1.1,
  bellBelowHands: 12,
  bellForward: 2,
};

const MAT = {
  wood: () => new THREE.MeshStandardMaterial({ color: 0x9c6b3c, roughness: 0.8 }),
  metal: () => new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.5, metalness: 0.4 }),
  band: () => new THREE.MeshStandardMaterial({ color: 0xe4572e, roughness: 0.6, side: THREE.DoubleSide }),
};

function firstAnimated(root: THREE.Object3D, name: string): THREE.Object3D {
  const o = root.getObjectByName(name);
  if (!o) throw new Error(`Thiếu xương ${name}`);
  return o;
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const mat of mats) mat.dispose();
  });
  root.removeFromParent();
}

/** Đặt nhân vật vào tư thế của clip tại thời điểm t (mixer tạm), chạy fn, rồi trả bộ xương về như cũ. */
function withPose<T>(root: THREE.Object3D, clip: THREE.AnimationClip, t: number, fn: () => T): T {
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  mixer.setTime(t);
  root.updateMatrixWorld(true);
  try {
    return fn();
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    root.updateMatrixWorld(true);
  }
}

// ── Ghế ──────────────────────────────────────────────────────────────────────

/** Lấy mẫu lại clip: [0, tDown] như gốc → giữ (nội suy trơn từ tư thế tDown sang tUp) → [tUp, hết] như gốc. */
function chairClip(base: THREE.AnimationClip): THREE.AnimationClip {
  if (Math.abs(base.duration - AIR_SQUAT_DURATION) > 0.01) throw new Error("Clip không phải Air Squat đã đo");
  const { tDown, tUp, hold } = CHAIR;
  const duration = tDown + hold + (base.duration - tUp);
  const fps = 30;
  const times = new Set<number>([0, tDown, tDown + hold, duration]);
  for (let s = 0; s < duration; s += 1 / fps) times.add(Math.round(s * 1e5) / 1e5);
  const sorted = [...times].filter((s) => s <= duration + 1e-9).sort((a, b) => a - b);
  const steep = (x: number) => {
    const a = x * x * (3 - 2 * x);
    return a * a * (3 - 2 * a);
  };
  const tracks = base.tracks.map((track) => {
    const size = track.getValueSize();
    // createInterpolant có ở runtime (KeyframeTrack) nhưng thiếu trong @types/three
    const interp = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
    const at = (t: number) => Array.from(interp.evaluate(Math.min(Math.max(t, 0), base.duration)) as ArrayLike<number>);
    const a = at(tDown);
    const b = at(tUp);
    const isQuat = track instanceof THREE.QuaternionKeyframeTrack;
    const values: number[] = [];
    for (const s of sorted) {
      if (s <= tDown) values.push(...at(s));
      else if (s >= tDown + hold) values.push(...at(tUp + (s - tDown - hold)));
      else {
        const w = steep((s - tDown) / hold);
        if (isQuat) {
          const q = new THREE.Quaternion().fromArray(a).slerp(new THREE.Quaternion().fromArray(b), w);
          values.push(...q.toArray());
        } else {
          for (let k = 0; k < size; k++) values.push(a[k] + (b[k] - a[k]) * w);
        }
      }
    }
    const Ctor = track.constructor as new (name: string, times: number[], values: number[]) => THREE.KeyframeTrack;
    return new Ctor(track.name, sorted, values);
  });
  return new THREE.AnimationClip("chair_squat", duration, tracks);
}

function buildChair(): THREE.Group {
  const g = new THREE.Group();
  g.name = "prop_chair";
  const wood = MAT.wood();
  const metal = MAT.metal();
  const [z0, z1] = CHAIR.seatZ;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(CHAIR.halfWidth * 2, CHAIR.seatThickness, z1 - z0), wood);
  seat.position.set(0, CHAIR.seatTop - CHAIR.seatThickness / 2, (z0 + z1) / 2);
  seat.name = "chair_seat";
  g.add(seat);
  const legH = CHAIR.seatTop - CHAIR.seatThickness;
  const legGeo = new THREE.CylinderGeometry(1.5, 1.5, legH, 12);
  for (const x of [-CHAIR.legInset.x, CHAIR.legInset.x]) {
    for (const z of [CHAIR.legInset.zBack, CHAIR.legInset.zFront]) {
      const leg = new THREE.Mesh(z === CHAIR.legInset.zBack && x < 0 ? legGeo : legGeo.clone(), metal);
      leg.position.set(x, legH / 2, z);
      leg.name = "chair_leg";
      g.add(leg);
    }
  }
  const [b0, b1] = CHAIR.backZ;
  const backH = CHAIR.backTop - CHAIR.seatTop;
  const back = new THREE.Mesh(new THREE.BoxGeometry(CHAIR.halfWidth * 2, backH, b1 - b0), wood);
  back.position.set(0, CHAIR.seatTop + backH / 2, (b0 + b1) / 2);
  back.name = "chair_back";
  g.add(back);
  return g;
}

// ── Tạ ấm (goblet) ───────────────────────────────────────────────────────────

const ARM_CHAIN = ["Shoulder", "Arm", "ForeArm", "Hand"] as const;

/** Xoay xương trong hệ thế giới (quanh khớp của nó) để hướng xương → con trùng hướng mong muốn. */
function aim(bone: THREE.Object3D, child: THREE.Object3D, to: THREE.Vector3): void {
  const p = bone.getWorldPosition(new THREE.Vector3());
  const c = child.getWorldPosition(new THREE.Vector3());
  const r = new THREE.Quaternion().setFromUnitVectors(c.sub(p).normalize(), to.clone().sub(p).normalize());
  const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(parentQ.clone().invert().multiply(r).multiply(parentQ));
  bone.updateMatrixWorld(true);
}

/** IK hai khớp có hướng khuỷu: trả vị trí khuỷu để vai→khuỷu→bàn tay tới đích. */
function elbowFor(s: THREE.Vector3, h: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): THREE.Vector3 {
  const d = Math.min(s.distanceTo(h), l1 + l2 - 0.01);
  const dir = h.clone().sub(s).normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hgt = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
  const p = pole.clone().sub(s);
  const perp = p.sub(dir.clone().multiplyScalar(p.dot(dir))).normalize();
  return s.clone().addScaledVector(dir, a).addScaledVector(perp, hgt);
}

function gobletSetup(root: THREE.Object3D, base: THREE.AnimationClip): { clip: THREE.AnimationClip; bell: THREE.Group } {
  const chestBone = firstAnimated(root, "mixamorigSpine2");
  const constant = new Map<string, number[]>();
  const bell = withPose(root, base, 0, () => {
    const chest = chestBone.getWorldPosition(new THREE.Vector3());
    const hands: THREE.Vector3[] = [];
    for (const [side, sx] of [["Left", 1], ["Right", -1]] as const) {
      const arm = firstAnimated(root, `mixamorig${side}Arm`);
      const fore = firstAnimated(root, `mixamorig${side}ForeArm`);
      const hand = firstAnimated(root, `mixamorig${side}Hand`);
      const S = arm.getWorldPosition(new THREE.Vector3());
      const E0 = fore.getWorldPosition(new THREE.Vector3());
      const H0 = hand.getWorldPosition(new THREE.Vector3());
      const l1 = S.distanceTo(E0);
      const l2 = E0.distanceTo(H0);
      const target = new THREE.Vector3(sx * GOBLET.handTarget.x, chest.y + GOBLET.handTarget.dy, chest.z + GOBLET.handTarget.z);
      const pole = new THREE.Vector3(S.x + sx * 6, S.y - 30, S.z + 4); // khuỷu chúc xuống, hơi mở ra ngoài
      const E = elbowFor(S, target, l1, l2, pole);
      aim(arm, fore, E);
      aim(fore, hand, target);
      hands.push(hand.getWorldPosition(new THREE.Vector3()));
      for (const part of ARM_CHAIN) {
        const name = `mixamorig${side}${part}`;
        constant.set(name, firstAnimated(root, name).quaternion.toArray() as number[]);
      }
    }
    const mid = hands[0].clone().add(hands[1]).multiplyScalar(0.5);
    const g = new THREE.Group();
    g.name = "prop_kettlebell";
    const metal = MAT.metal();
    const body = new THREE.Mesh(new THREE.SphereGeometry(GOBLET.bellRadius, 24, 16), metal);
    body.name = "kettlebell_bell";
    body.position.set(0, -GOBLET.bellBelowHands, GOBLET.bellForward);
    g.add(body);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(GOBLET.handleRadius, GOBLET.handleTube, 10, 28), metal);
    handle.name = "kettlebell_handle";
    handle.position.set(0, -2, GOBLET.bellForward);
    g.add(handle);
    g.position.copy(mid);
    chestBone.attach(g); // đi theo ngực (tay cố định so với ngực)
    return g;
  });
  const tracks = base.tracks.map((t) => {
    const name = t.name.split(".")[0];
    const q = constant.get(name);
    if (!q || !t.name.endsWith(".quaternion")) return t.clone();
    return new THREE.QuaternionKeyframeTrack(t.name, [0, base.duration], [...q, ...q]);
  });
  return { clip: new THREE.AnimationClip("goblet_squat", base.duration, tracks), bell };
}

// ── Dây kháng lực ────────────────────────────────────────────────────────────

/** Mặt cắt da đùi (đỉnh gắn chủ yếu vào xương đùi, quanh điểm cách gối BAND.aboveKnee cm) trong hệ toạ độ xương đùi. */
function thighOutline(root: THREE.Object3D, side: "Left" | "Right"): THREE.Vector3[] {
  const up = firstAnimated(root, `mixamorig${side}UpLeg`);
  const knee = firstAnimated(root, `mixamorig${side}Leg`);
  let body: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && (!body || m.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = m;
  });
  if (!body) throw new Error("Không có lưới nhân vật");
  const mesh: THREE.SkinnedMesh = body;
  const bones = mesh.skeleton.bones;
  const target = `mixamorig${side}UpLeg`;
  const si = mesh.geometry.attributes.skinIndex;
  const sw = mesh.geometry.attributes.skinWeight;
  const U = up.getWorldPosition(new THREE.Vector3());
  const K = knee.getWorldPosition(new THREE.Vector3());
  const axis = U.clone().sub(K).normalize();
  const c = K.clone().addScaledVector(axis, BAND.aboveKnee);
  const v = new THREE.Vector3();
  const out: THREE.Vector3[] = [];
  mesh.updateMatrixWorld(true);
  for (let i = 0; i < si.count; i++) {
    let best = 0;
    let bi = -1;
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k);
      if (w > best) {
        best = w;
        bi = si.getComponent(i, k);
      }
    }
    if (bi < 0 || bones[bi].name !== target) continue;
    mesh.getVertexPosition(i, v);
    const p = v.clone().applyMatrix4(mesh.matrixWorld);
    if (Math.abs(p.clone().sub(c).dot(axis)) > BAND.slab) continue;
    out.push(up.worldToLocal(p)); // gắn cứng với xương đùi (trọng số đùi)
  }
  if (out.length < 8) throw new Error("Không lấy được mặt cắt đùi");
  return out;
}

/** Bao lồi 2D (monotone chain), trả theo chiều ngược kim đồng hồ. */
function hull2(pts: THREE.Vector2[]): THREE.Vector2[] {
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: THREE.Vector2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: THREE.Vector2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Lấy mẫu lại đa giác kín thành n điểm đều theo chiều dài. */
function resampleLoop(poly: THREE.Vector2[], n: number): THREE.Vector2[] {
  const seg = poly.map((p, i) => p.distanceTo(poly[(i + 1) % poly.length]));
  const total = seg.reduce((a, b) => a + b, 0);
  const out: THREE.Vector2[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const d = (k / n) * total;
    while (acc + seg[i] < d && i < poly.length - 1) acc += seg[i++];
    const t = seg[i] > 0 ? (d - acc) / seg[i] : 0;
    out.push(poly[i].clone().lerp(poly[(i + 1) % poly.length], t));
  }
  return out;
}

class Band {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly outlines: { up: THREE.Object3D; knee: THREE.Object3D; pts: THREE.Vector3[] }[];
  /** Đường tâm dây hiện tại (hệ toạ độ nhân vật, cm) — để kiểm tra. */
  path: THREE.Vector3[] = [];
  axis = new THREE.Vector3();
  center = new THREE.Vector3();

  constructor(private readonly root: THREE.Object3D) {
    this.outlines = (["Left", "Right"] as const).map((side) => ({
      up: firstAnimated(root, `mixamorig${side}UpLeg`),
      knee: firstAnimated(root, `mixamorig${side}Leg`),
      pts: thighOutline(root, side),
    }));
    const n = BAND.samples;
    const r = BAND.radial;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * r * 3), 3));
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < r; j++) {
        const a = i * r + j;
        const b = ((i + 1) % n) * r + j;
        const c = ((i + 1) % n) * r + ((j + 1) % r);
        const d = i * r + ((j + 1) % r);
        index.push(a, b, d, b, c, d);
      }
    }
    this.geo.setIndex(index);
    this.mesh = new THREE.Mesh(this.geo, MAT.band());
    this.mesh.name = "prop_band";
    this.mesh.frustumCulled = false; // đỉnh đổi mỗi khung
  }

  update(): void {
    const root = this.root;
    root.updateMatrixWorld(true);
    const local = (o: THREE.Object3D) => root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    const axes = this.outlines.map((o) => local(o.up).sub(local(o.knee)).normalize());
    const axis = axes[0].clone().add(axes[1]).normalize();
    const centers = this.outlines.map((o, i) => local(o.knee).addScaledVector(axes[i], BAND.aboveKnee));
    const center = centers[0].clone().add(centers[1]).multiplyScalar(0.5);
    // Hệ toạ độ mặt phẳng dây: u = từ đùi phải sang đùi trái (chiếu lên mặt phẳng), v = axis × u
    const lr = centers[0].clone().sub(centers[1]);
    const u = lr.sub(axis.clone().multiplyScalar(lr.dot(axis))).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u).normalize();
    const pts2: THREE.Vector2[] = [];
    for (const o of this.outlines) {
      for (const p of o.pts) {
        const w = root.worldToLocal(o.up.localToWorld(p.clone())).sub(center);
        pts2.push(new THREE.Vector2(w.dot(u), w.dot(v)));
      }
    }
    const loop = resampleLoop(hull2(pts2), BAND.samples);
    // Nới ra theo pháp tuyến ngoài để dây không lún vào da: khe hở + bán kính ống
    const offset = BAND.clearance + BAND.tube;
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const n = loop.length;
    this.path = [];
    for (let i = 0; i < n; i++) {
      const prev = loop[(i - 1 + n) % n];
      const next = loop[(i + 1) % n];
      const t2 = next.clone().sub(prev).normalize();
      const out2 = new THREE.Vector2(t2.y, -t2.x); // bao lồi ngược chiều kim đồng hồ → pháp tuyến ngoài
      const q2 = loop[i].clone().addScaledVector(out2, offset);
      const q = center.clone().addScaledVector(u, q2.x).addScaledVector(v, q2.y);
      this.path.push(q);
      const nrm = u.clone().multiplyScalar(out2.x).addScaledVector(v, out2.y).normalize();
      for (let j = 0; j < BAND.radial; j++) {
        const ang = (j / BAND.radial) * Math.PI * 2;
        const p = q.clone().addScaledVector(nrm, Math.cos(ang) * BAND.tube).addScaledVector(axis, Math.sin(ang) * BAND.tube);
        pos.setXYZ(i * BAND.radial + j, p.x, p.y, p.z);
      }
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.axis.copy(axis);
    this.center.copy(center);
  }
}

// ── API ──────────────────────────────────────────────────────────────────────

/** Dựng dụng cụ cho bài; nhân vật phải ở ma trận đơn vị. Ném lỗi nếu không dựng được (viewer sẽ bỏ dụng cụ). */
export function setupExerciseProp(
  kind: PropKind,
  character: THREE.Object3D,
  baseClip: THREE.AnimationClip,
): ExerciseProp & { band?: Band } {
  if (kind === "chair") {
    const clip = chairClip(baseClip);
    const chair = buildChair();
    character.add(chair); // đứng yên trên sàn (gốc nhân vật không di chuyển)
    return { clip, update: () => {}, dispose: () => disposeTree(chair), objects: [chair] };
  }
  if (kind === "goblet") {
    const { clip, bell } = gobletSetup(character, baseClip);
    return { clip, update: () => {}, dispose: () => disposeTree(bell), objects: [bell] };
  }
  const band = withPose(character, baseClip, 0, () => new Band(character));
  character.add(band.mesh);
  band.update();
  return { clip: baseClip, update: () => band.update(), dispose: () => disposeTree(band.mesh), objects: [band.mesh], band };
}
