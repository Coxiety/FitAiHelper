/**
 * Dụng cụ minh họa 3D dựng bằng hình khối three (không tải file) cho các bài squat dùng chung clip Air Squat:
 * - chair  : ghế cao 45 cm đặt sau lưng; clip được lấy mẫu lại để xuống tới khi mông chạm mặt ghế, dừng ngắn, đứng lên.
 * - goblet : tạ ấm ôm sát trước ngực; track tay của clip được thay bằng tư thế khuỷu gập cố định so với ngực
 *            (tay là con của cột sống nên tạ đi theo thân).
 * - band   : dây ống có tay cầm — đoạn dây sát sàn dưới hai bàn chân, hai sợi thẳng từ mép ngoài mỗi bàn chân lên tay
 *            cầm cùng bên; tay giữ tay cầm ngang vai, phía trước vai (track tay thay bằng tư thế cố định so với ngực).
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
/** Dây ống có tay cầm. Mốc đo ở tư thế đứng: khớp vai x ±15, y 141; da cằm thấp nhất y 152,8, nhô ra z 15;
 *  mép ngoài bàn chân x ±30,7; lòng bàn chân y ≈ 0. */
const BAND = {
  handTarget: { x: 15.5, y: 147, z: 14 }, // tay cầm: theo bề rộng vai, giữa vai và cằm, phía trước vai
  pole: { dx: 2, dy: -30, dz: 14 }, // khuỷu chúc xuống, ra trước → cẳng tay gần thẳng đứng
  anchorOut: 2, // điểm chân dây: ngoài mép bàn chân 2 cm
  tube: 0.6, // bán kính ống dây (cm)
  floorY: 0.6, // tâm đoạn dây sát sàn
  handle: { length: 12, radius: 1.6, endOut: 6.5 }, // dây nối vào đầu ngoài tay cầm
};
const GOBLET = {
  handTarget: { x: 5, dy: -6, z: 22 }, // so với Spine2 ở tư thế đứng: ±5 cm hai bên, thấp 6 cm, trước 22 cm
  bellRadius: 9,
  handleRadius: 5.2,
  handleTube: 1.1,
  bellBelowHands: 12,
  bellForward: 2,
};

export const MAT = {
  wood: () => new THREE.MeshStandardMaterial({ color: 0x9c6b3c, roughness: 0.8 }),
  metal: () => new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.5, metalness: 0.4 }),
  band: () => new THREE.MeshStandardMaterial({ color: 0xe4572e, roughness: 0.6, side: THREE.DoubleSide }),
};

function firstAnimated(root: THREE.Object3D, name: string): THREE.Object3D {
  const o = root.getObjectByName(name);
  if (!o) throw new Error(`Thiếu xương ${name}`);
  return o;
}

export function disposeTree(root: THREE.Object3D): void {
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
export function aim(bone: THREE.Object3D, child: THREE.Object3D, to: THREE.Vector3): void {
  const p = bone.getWorldPosition(new THREE.Vector3());
  const c = child.getWorldPosition(new THREE.Vector3());
  const r = new THREE.Quaternion().setFromUnitVectors(c.sub(p).normalize(), to.clone().sub(p).normalize());
  const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(parentQ.clone().invert().multiply(r).multiply(parentQ));
  bone.updateMatrixWorld(true);
}

/** IK hai khớp có hướng khuỷu: trả vị trí khuỷu để vai→khuỷu→bàn tay tới đích. */
export function elbowFor(s: THREE.Vector3, h: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): THREE.Vector3 {
  const d = Math.min(s.distanceTo(h), l1 + l2 - 0.01);
  const dir = h.clone().sub(s).normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hgt = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
  const p = pole.clone().sub(s);
  const perp = p.sub(dir.clone().multiplyScalar(p.dot(dir))).normalize();
  return s.clone().addScaledVector(dir, a).addScaledVector(perp, hgt);
}

export type Side = "Left" | "Right";
interface ArmAim {
  target: THREE.Vector3;
  pole: THREE.Vector3;
}

/**
 * Tư thế tay cố định so với ngực: ở khung đầu của clip, IK hai khớp (vai→khuỷu→cổ tay) đưa cổ tay tới đích với hướng
 * khuỷu theo `pole`; ghi quaternion cục bộ của Shoulder/Arm/ForeArm/Hand rồi thay track tay của clip bằng giá trị
 * hằng. Tay là con của cột sống nên đi theo thân. `whilePosed` chạy khi bộ xương còn ở tư thế mới (để gắn dụng cụ).
 */
function armPoseClip<T>(
  root: THREE.Object3D,
  base: THREE.AnimationClip,
  name: string,
  aimFor: (side: Side, sx: 1 | -1, shoulder: THREE.Vector3, chest: THREE.Vector3) => ArmAim,
  whilePosed: () => T,
): { clip: THREE.AnimationClip; result: T } {
  const chestBone = firstAnimated(root, "mixamorigSpine2");
  const constant = new Map<string, number[]>();
  const result = withPose(root, base, 0, () => {
    const chest = chestBone.getWorldPosition(new THREE.Vector3());
    for (const [side, sx] of [["Left", 1], ["Right", -1]] as const) {
      const arm = firstAnimated(root, `mixamorig${side}Arm`);
      const fore = firstAnimated(root, `mixamorig${side}ForeArm`);
      const hand = firstAnimated(root, `mixamorig${side}Hand`);
      const S = arm.getWorldPosition(new THREE.Vector3());
      const E0 = fore.getWorldPosition(new THREE.Vector3());
      const H0 = hand.getWorldPosition(new THREE.Vector3());
      const { target, pole } = aimFor(side, sx, S, chest);
      const E = elbowFor(S, target, S.distanceTo(E0), E0.distanceTo(H0), pole);
      aim(arm, fore, E);
      aim(fore, hand, target);
      for (const part of ARM_CHAIN) {
        const n = `mixamorig${side}${part}`;
        constant.set(n, firstAnimated(root, n).quaternion.toArray() as number[]);
      }
    }
    return whilePosed();
  });
  const tracks = base.tracks.map((t) => {
    const q = constant.get(t.name.split(".")[0]);
    if (!q || !t.name.endsWith(".quaternion")) return t.clone();
    return new THREE.QuaternionKeyframeTrack(t.name, [0, base.duration], [...q, ...q]);
  });
  return { clip: new THREE.AnimationClip(name, base.duration, tracks), result };
}

function gobletSetup(root: THREE.Object3D, base: THREE.AnimationClip): { clip: THREE.AnimationClip; bell: THREE.Group } {
  const chestBone = firstAnimated(root, "mixamorigSpine2");
  const handPos = (side: Side) => firstAnimated(root, `mixamorig${side}Hand`).getWorldPosition(new THREE.Vector3());
  const { clip, result: bell } = armPoseClip(
    root,
    base,
    "goblet_squat",
    (_side, sx, S, chest) => ({
      target: new THREE.Vector3(sx * GOBLET.handTarget.x, chest.y + GOBLET.handTarget.dy, chest.z + GOBLET.handTarget.z),
      pole: new THREE.Vector3(S.x + sx * 6, S.y - 30, S.z + 4), // khuỷu chúc xuống, hơi mở ra ngoài
    }),
    () => {
    const mid = handPos("Left").add(handPos("Right")).multiplyScalar(0.5);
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
    },
  );
  return { clip, bell };
}

// ── Dây kháng lực có tay cầm ─────────────────────────────────────────────────

/** Một đoạn ống thẳng: hình trụ cao 1 tạo một lần; mỗi khung chỉ đổi vị trí / hướng / độ dài (không tạo geometry). */
export class Segment {
  readonly mesh: THREE.Mesh;
  readonly a = new THREE.Vector3();
  readonly b = new THREE.Vector3();
  constructor(geo: THREE.CylinderGeometry, mat: THREE.Material, name: string) {
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = name;
  }
  set(a: THREE.Vector3, b: THREE.Vector3): void {
    this.a.copy(a);
    this.b.copy(b);
    const d = b.clone().sub(a);
    const len = Math.max(d.length(), 1e-3);
    this.mesh.position.copy(a).addScaledVector(d, 0.5);
    this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
    this.mesh.scale.set(1, len, 1);
  }
}

class HandleBand {
  readonly group = new THREE.Group();
  readonly floor: Segment;
  readonly strands: Record<Side, Segment>;
  readonly handles: Record<Side, THREE.Mesh>;
  /** Điểm chân dây gắn cứng với xương bàn chân (hệ toạ độ xương). */
  private readonly anchors: Record<Side, { foot: THREE.Object3D; local: THREE.Vector3 }>;
  private readonly root: THREE.Object3D;

  constructor(root: THREE.Object3D, handles: Record<Side, THREE.Mesh>, anchors: HandleBand["anchors"]) {
    this.root = root;
    this.handles = handles;
    this.anchors = anchors;
    this.group.name = "prop_band";
    const geo = new THREE.CylinderGeometry(BAND.tube, BAND.tube, 1, 10, 1, false);
    const mat = MAT.band();
    this.floor = new Segment(geo, mat, "band_floor");
    this.strands = { Left: new Segment(geo, mat, "band_strand_L"), Right: new Segment(geo, mat, "band_strand_R") };
    this.group.add(this.floor.mesh, this.strands.Left.mesh, this.strands.Right.mesh);
  }

  /** Điểm dây nối vào đầu ngoài tay cầm (hệ toạ độ nhân vật, cm). */
  handleEnd(side: Side): THREE.Vector3 {
    const h = this.handles[side];
    const sx = side === "Left" ? 1 : -1;
    return this.root.worldToLocal(h.localToWorld(new THREE.Vector3(0, sx * BAND.handle.endOut, 0)));
  }

  anchor(side: Side): THREE.Vector3 {
    const { foot, local } = this.anchors[side];
    return this.root.worldToLocal(foot.localToWorld(local.clone()));
  }

  update(): void {
    this.root.updateMatrixWorld(true);
    const aL = this.anchor("Left");
    const aR = this.anchor("Right");
    this.floor.set(aL, aR);
    this.strands.Left.set(aL, this.handleEnd("Left"));
    this.strands.Right.set(aR, this.handleEnd("Right"));
  }
}

function bandSetup(root: THREE.Object3D, base: THREE.AnimationClip): { clip: THREE.AnimationClip; band: HandleBand } {
  const { clip, result } = armPoseClip(
    root,
    base,
    "band_squat",
    (_side, sx, S) => ({
      target: new THREE.Vector3(sx * BAND.handTarget.x, BAND.handTarget.y, BAND.handTarget.z),
      pole: new THREE.Vector3(S.x + sx * BAND.pole.dx, S.y + BAND.pole.dy, S.z + BAND.pole.dz),
    }),
    () => {
      const metal = MAT.metal();
      const handles = {} as Record<Side, THREE.Mesh>;
      const anchors = {} as Record<Side, { foot: THREE.Object3D; local: THREE.Vector3 }>;
      for (const [side, sx] of [["Left", 1], ["Right", -1]] as const) {
        // Tay cầm: hình trụ ngắn nằm ngang (trục X) trong lòng bàn tay (giữa cổ tay và gốc ngón giữa), gắn vào xương tay
        const hand = firstAnimated(root, `mixamorig${side}Hand`);
        const palm = hand
          .getWorldPosition(new THREE.Vector3())
          .add(firstAnimated(root, `mixamorig${side}HandMiddle1`).getWorldPosition(new THREE.Vector3()))
          .multiplyScalar(0.5);
        const h = new THREE.Mesh(
          new THREE.CylinderGeometry(BAND.handle.radius, BAND.handle.radius, BAND.handle.length, 14),
          metal,
        );
        h.name = `band_handle_${side[0]}`;
        h.position.copy(palm);
        h.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)); // trục trụ = X
        hand.attach(h);
        handles[side] = h;
        // Chân dây: sát sàn, ngoài mép bàn chân, giữa gót và mũi; gắn cứng vào xương bàn chân
        const foot = firstAnimated(root, `mixamorig${side}Foot`);
        const ankle = foot.getWorldPosition(new THREE.Vector3());
        const ball = firstAnimated(root, `mixamorig${side}ToeBase`).getWorldPosition(new THREE.Vector3());
        const outer = Math.max(Math.abs(ankle.x), Math.abs(ball.x)) + 6.5 + BAND.anchorOut; // mép ngoài ≈ khớp + 6,5
        const world = new THREE.Vector3(sx * outer, BAND.floorY, (ankle.z + ball.z) / 2);
        anchors[side] = { foot, local: foot.worldToLocal(world) };
      }
      return new HandleBand(root, handles, anchors);
    },
  );
  return { clip, band: result };
}

// ── API ──────────────────────────────────────────────────────────────────────

/** Dựng dụng cụ cho bài; nhân vật phải ở ma trận đơn vị. Ném lỗi nếu không dựng được (viewer sẽ bỏ dụng cụ). */
export function setupExerciseProp(
  kind: PropKind,
  character: THREE.Object3D,
  baseClip: THREE.AnimationClip,
): ExerciseProp & { band?: HandleBand } {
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
  const { clip, band } = bandSetup(character, baseClip);
  character.add(band.group);
  band.update();
  const dispose = () => {
    disposeTree(band.group); // ống dây (geometry dùng chung, material dùng chung)
    disposeTree(band.handles.Left); // tay cầm gắn vào xương tay
    disposeTree(band.handles.Right);
  };
  return { clip, update: () => band.update(), dispose, objects: [band.group, band.handles.Left, band.handles.Right], band };
}
