/**
 * Hoạt ảnh tự dựng bằng code cho nhân vật Mixamo đang dùng (air_squat.fbx) — không tải thêm file.
 * Chỉ Exercise3DViewer import file này (viewer được nạp động), nên three không vào bundle ban đầu của trang.
 *
 * Cách dựng (chạy trên CHÍNH bộ xương đã tải, trước khi đổi tỉ lệ / thêm vào scene):
 * - Tư thế gốc = khung đầu của clip Air Squat (tư thế đứng của nhân vật). Mọi góc là góc CỘNG THÊM, xoay quanh
 *   trục ngang của thế giới (X: nhân vật quay mặt về +Z) qua khớp, áp từ cha xuống con → chuyển động đúng mặt
 *   phẳng dọc, không phụ thuộc trục cục bộ lệch chéo của từng xương.
 *   Quy ước dấu (đã đo trên bộ xương): gập hông âm, gập gối dương, nhón gót (gập lòng bàn chân) dương,
 *   đưa tay ra trước âm.
 * - Mỗi khung: đặt góc → cập nhật xương → đo vị trí bàn chân thật → giải IK (bình phương tối thiểu, Jacobian số)
 *   hoặc dịch hông để bàn chân đang chạm sàn không trượt / không lơ lửng.
 * - N khung đều nhau; nhịp có pha (lên/xuống nhanh, dứt khoát ở giữa, dừng ngắn ở đỉnh hoặc đáy); khung cuối =
 *   khung đầu → lặp liền mạch.
 * Clip ghi QuaternionKeyframeTrack cho mọi xương clip gốc điều khiển + VectorKeyframeTrack cho vị trí hông.
 */
import * as THREE from "three";
import type { BasicProceduralId } from "@/lib/exercise3d";

const N_FRAMES = 48;
const AXIS_X = new THREE.Vector3(1, 0, 0);
const toRad = THREE.MathUtils.degToRad;

export const BONE = {
  hips: "mixamorigHips",
  spine: "mixamorigSpine",
  spine1: "mixamorigSpine1",
  spine2: "mixamorigSpine2",
  neck: "mixamorigNeck",
  lArm: "mixamorigLeftArm",
  lForeArm: "mixamorigLeftForeArm",
  lHand: "mixamorigLeftHand",
  rArm: "mixamorigRightArm",
  rForeArm: "mixamorigRightForeArm",
  rHand: "mixamorigRightHand",
  lUpLeg: "mixamorigLeftUpLeg",
  lLeg: "mixamorigLeftLeg",
  lFoot: "mixamorigLeftFoot",
  lToe: "mixamorigLeftToeBase",
  lToeEnd: "mixamorigLeftToe_End",
  rUpLeg: "mixamorigRightUpLeg",
  rLeg: "mixamorigRightLeg",
  rFoot: "mixamorigRightFoot",
  rToe: "mixamorigRightToeBase",
  rToeEnd: "mixamorigRightToe_End",
} as const;

/** Thứ tự áp góc: cha trước con. */
const ORDER: readonly string[] = [
  BONE.spine, BONE.spine1, BONE.spine2, BONE.neck,
  BONE.lArm, BONE.lForeArm, BONE.rArm, BONE.rForeArm,
  BONE.lUpLeg, BONE.lLeg, BONE.lFoot, BONE.lToe,
  BONE.rUpLeg, BONE.rLeg, BONE.rFoot, BONE.rToe,
];

export interface Pose {
  /** Xoay cả người quanh trục X qua khớp hông (độ). -90 = nằm ngửa, đầu về -Z. */
  pitch: number;
  /** Dịch hông so với tư thế gốc (hệ toạ độ nhân vật, cm). */
  offset: THREE.Vector3;
  /** Góc cộng thêm quanh trục X (độ) theo tên xương. */
  angles: Partial<Record<string, number>>;
}

type Side = "L" | "R";

/** Bộ xương + tư thế gốc; áp tư thế và đo vị trí trong hệ toạ độ nhân vật (gốc nhân vật phải ở ma trận đơn vị). */
export class ProceduralRig {
  readonly root: THREE.Object3D;
  readonly animated: string[];
  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly baseQuat = new Map<string, THREE.Quaternion>();
  private readonly hips: THREE.Object3D;
  private readonly baseHipsLocal: THREE.Vector3;
  readonly baseHipsWorld: THREE.Vector3;
  private readonly heelLocal: Record<Side, THREE.Vector3>;

  constructor(root: THREE.Object3D, baseClip: THREE.AnimationClip) {
    this.root = root;
    const names = new Set<string>();
    for (const t of baseClip.tracks) names.add(t.name.split(".")[0]);
    for (const n of [...names, ...Object.values(BONE)]) {
      const obj = root.getObjectByName(n); // xương NGOÀI (cùng xương mixer gắn theo tên)
      if (!obj) throw new Error(`Thiếu xương ${n}`);
      this.bones.set(n, obj);
    }
    this.animated = [...names].filter((n) => this.bones.get(n));

    // Tư thế gốc = khung đầu clip gốc
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(baseClip).play();
    mixer.setTime(0);
    root.updateMatrixWorld(true);
    for (const n of this.animated) this.baseQuat.set(n, this.bone(n).quaternion.clone());
    this.hips = this.bone(BONE.hips);
    this.baseHipsLocal = this.hips.position.clone();
    this.baseHipsWorld = this.pos(BONE.hips);
    // Gót chân: điểm trên sàn ngay dưới cổ chân ở tư thế đứng, gắn cứng vào xương bàn chân
    const heel = (foot: string, toe: string): THREE.Vector3 => {
      const a = this.pos(foot);
      return this.bone(foot).worldToLocal(new THREE.Vector3(a.x, this.pos(toe).y, a.z));
    };
    this.heelLocal = { L: heel(BONE.lFoot, BONE.lToeEnd), R: heel(BONE.rFoot, BONE.rToeEnd) };
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    this.apply(zeroPose());
  }

  bone(name: string): THREE.Object3D {
    let b = this.bones.get(name);
    if (!b) {
      b = this.root.getObjectByName(name); // xương ngoài clip gốc (vd. đốt ngón tay) — tra một lần rồi nhớ
      if (!b) throw new Error(`Thiếu xương ${name}`);
      this.bones.set(name, b);
    }
    return b;
  }

  pos(name: string): THREE.Vector3 {
    return this.bone(name).getWorldPosition(new THREE.Vector3());
  }

  heel(side: Side): THREE.Vector3 {
    const foot = this.bone(side === "L" ? BONE.lFoot : BONE.rFoot);
    foot.updateWorldMatrix(true, false);
    return foot.localToWorld(this.heelLocal[side].clone());
  }

  /** Xoay thêm một xương quanh trục X của thế giới qua khớp (độ), từ tư thế hiện tại. */
  rotate(name: string, degrees: number): void {
    this.rotateWorldX(this.bone(name), degrees);
  }

  /** Xoay thêm một xương quanh một trục bất kỳ của thế giới qua khớp (độ), từ tư thế hiện tại. */
  rotateAxis(name: string, axis: THREE.Vector3, degrees: number): void {
    const bone = this.bone(name);
    if (!degrees || !bone.parent) return;
    const p = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    const r = new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), toRad(degrees));
    bone.quaternion.premultiply(p.clone().invert().multiply(r).multiply(p));
    bone.updateMatrixWorld(true);
  }

  /** Đặt tư thế theo clip tại thời điểm t (nội suy từng track), rồi cộng dịch hông `offset` (hệ nhân vật, cm). */
  applyClip(clip: THREE.AnimationClip, t: number, offset: THREE.Vector3 = new THREE.Vector3()): void {
    for (const n of this.animated) this.bone(n).quaternion.copy(this.baseQuat.get(n)!);
    this.hips.position.copy(this.baseHipsLocal);
    for (const track of clip.tracks) {
      const [name, prop] = track.name.split(".");
      const obj = this.bones.get(name);
      if (!obj) continue;
      // createInterpolant có ở runtime (KeyframeTrack) nhưng thiếu trong @types/three
      const v = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant().evaluate(t);
      if (prop === "quaternion") obj.quaternion.fromArray(v as unknown as number[]);
      else if (prop === "position" && obj === this.hips) this.hips.position.fromArray(v as unknown as number[]);
    }
    this.root.updateMatrixWorld(true);
    if (offset.lengthSq() > 0) {
      const parent = this.hips.parent!;
      const w = this.hips.getWorldPosition(new THREE.Vector3()).add(offset);
      this.hips.position.copy(parent.worldToLocal(w));
      this.hips.updateMatrixWorld(true);
    }
  }

  /** L' = P⁻¹·R·P·L: xoay xương quanh trục X của thế giới qua khớp của nó. */
  private rotateWorldX(bone: THREE.Object3D, degrees: number): void {
    if (!degrees || !bone.parent) return;
    const p = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    const r = new THREE.Quaternion().setFromAxisAngle(AXIS_X, toRad(degrees));
    const m = p.clone().invert().multiply(r).multiply(p);
    bone.quaternion.premultiply(m);
    bone.updateMatrixWorld(true);
  }

  apply(pose: Pose): void {
    for (const n of this.animated) this.bone(n).quaternion.copy(this.baseQuat.get(n)!);
    this.hips.position.copy(this.baseHipsLocal);
    this.root.updateMatrixWorld(true);
    this.rotateWorldX(this.hips, pose.pitch);
    const parent = this.hips.parent!;
    parent.updateWorldMatrix(true, false);
    this.hips.position.copy(parent.worldToLocal(this.baseHipsWorld.clone().add(pose.offset)));
    this.hips.updateMatrixWorld(true);
    for (const name of ORDER) this.rotateWorldX(this.bone(name), pose.angles[name] ?? 0);
  }

  /** Giá trị khung hiện tại: quaternion mọi xương được điều khiển + vị trí hông (hệ toạ độ cha của hông). */
  snapshot(): { quats: number[][]; hips: number[] } {
    return { quats: this.animated.map((n) => this.bone(n).quaternion.toArray() as number[]), hips: this.hips.position.toArray() };
  }
}

export function zeroPose(): Pose {
  return { pitch: 0, offset: new THREE.Vector3(), angles: {} };
}

/** 0 → 1 → 0 trong một chu kỳ, chậm dần ở hai đầu. */
/** Smoothstep áp hai lần: vận tốc 0 ở hai đầu (không giật khi chuyển pha) nhưng dốc hơn ở giữa (dốc tối đa ≈ 2,25
 *  so với ≈ 1,57 của cosin) → chuyển động dứt khoát. */
export const steep = (x: number) => {
  const s = Math.min(1, Math.max(0, x));
  const a = s * s * (3 - 2 * s);
  return a * a * (3 - 2 * a);
};

/** Nhịp có pha trong một chu kỳ t ∈ [0, 1): lên 0→1 trong [0, up], giữ 1 trong [up, hold], về 1→0 trong
 *  [hold, down], nghỉ 0 trong [down, 1). p(0) = p(1) = 0 → lặp liền mạch. */
export const phased = (t: number, up: number, hold: number, down: number) =>
  t < up ? steep(t / up) : t < hold ? 1 : t < down ? 1 - steep((t - hold) / (down - hold)) : 0;

/** Một lần co chân trong cửa sổ [a, b] của chu kỳ: co nhanh (42% cửa sổ), giữ ngắn, hạ nhanh hơn (34%), 0 ngoài cửa sổ. */
export const MARCH_WINDOWS = { L: [0.02, 0.48], R: [0.52, 0.98] } as const;
const legLift = (t: number, [a, b]: readonly [number, number]) =>
  t <= a || t >= b ? 0 : phased((t - a) / (b - a), 0.42, 0.52, 0.86);

export interface Param {
  bone: string;
  min: number;
  max: number;
}

/** Bình phương tối thiểu Levenberg–Marquardt cho vài góc (độ), Jacobian số. Trả nghiệm, rig ở tư thế nghiệm. */
export function solve(
  rig: ProceduralRig,
  pose: Pose,
  params: Param[],
  residual: () => number[],
  prior: { i: number; value: number; w: number }[] = [],
): number[] {
  const set = (x: number[]) => {
    params.forEach((p, i) => (pose.angles[p.bone] = x[i]));
    rig.apply(pose);
  };
  const evalR = (x: number[]) => {
    set(x);
    const r = residual();
    for (const p of prior) r.push(p.w * (x[p.i] - p.value));
    return r;
  };
  const clamp = (x: number[]) => x.map((v, i) => Math.min(params[i].max, Math.max(params[i].min, v)));
  let x = clamp(params.map((p) => pose.angles[p.bone] ?? 0));
  let r = evalR(x);
  let cost = r.reduce((s, v) => s + v * v, 0);
  let lambda = 1e-2;
  const n = x.length;
  for (let iter = 0; iter < 60 && cost > 1e-6; iter++) {
    const J: number[][] = r.map(() => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const xx = x.slice();
      xx[j] += 0.1;
      const rj = evalR(xx);
      for (let k = 0; k < r.length; k++) J[k][j] = (rj[k] - r[k]) / 0.1;
    }
    // (JᵀJ + λ·diag) dx = −Jᵀr
    const A: number[][] = Array.from({ length: n }, (_, a) =>
      Array.from({ length: n }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)),
    );
    const g = Array.from({ length: n }, (_, a) => -J.reduce((s, row, k) => s + row[a] * r[k], 0));
    for (let a = 0; a < n; a++) A[a][a] += lambda * (A[a][a] + 1e-6);
    const dx = gaussSolve(A, g);
    const xn = clamp(x.map((v, i) => v + dx[i]));
    const rn = evalR(xn);
    const cn = rn.reduce((s, v) => s + v * v, 0);
    if (cn < cost) {
      x = xn;
      r = rn;
      cost = cn;
      lambda = Math.max(lambda * 0.3, 1e-7);
    } else {
      lambda *= 10;
      if (lambda > 1e8) break;
    }
  }
  set(x);
  return x;
}

function gaussSolve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => (Math.abs(row[i]) < 1e-12 ? 0 : row[n] / row[i]));
}

export type FrameFn = (t: number) => void;

/** Dựng clip: gọi frame(t) cho t = k/N (k = 0…N−1) rồi ghi tư thế; khung cuối chép khung đầu. */
export function record(rig: ProceduralRig, name: string, duration: number, frame: FrameFn): THREE.AnimationClip {
  const frames: ReturnType<ProceduralRig["snapshot"]>[] = [];
  for (let k = 0; k < N_FRAMES; k++) {
    frame(k / N_FRAMES);
    frames.push(rig.snapshot());
  }
  frames.push(frames[0]); // lặp liền mạch: khung cuối = khung đầu
  const times = frames.map((_, k) => (k * duration) / N_FRAMES);
  const tracks: THREE.KeyframeTrack[] = rig.animated.map(
    (n, i) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, frames.flatMap((f) => f.quats[i])),
  );
  tracks.push(new THREE.VectorKeyframeTrack(`${BONE.hips}.position`, times, frames.flatMap((f) => f.hips)));
  rig.apply(zeroPose());
  return new THREE.AnimationClip(name, duration, tracks);
}

// ── Từng bài ────────────────────────────────────────────────────────────────

/** Nhón gót: gập lòng bàn chân 0→30°→0, ngón chân xoay ngược để nằm phẳng; dịch hông giữ mũi bàn chân tại chỗ. */
function calfRaise(rig: ProceduralRig): THREE.AnimationClip {
  const ballL0 = rig.pos(BONE.lToe);
  const ballR0 = rig.pos(BONE.rToe);
  // 1,6 s: nhón nhanh, giữ đỉnh ~13% chu kỳ, hạ, nghỉ ngắn ở dưới
  return record(rig, "calf_raise", 1.6, (t) => {
    const a = 30 * phased(t, 0.35, 0.48, 0.85);
    const pose: Pose = {
      pitch: 0,
      offset: new THREE.Vector3(),
      angles: { [BONE.lFoot]: a, [BONE.rFoot]: a, [BONE.lToe]: -a, [BONE.rToe]: -a },
    };
    rig.apply(pose);
    pose.offset = ballL0.clone().sub(rig.pos(BONE.lToe)).add(ballR0.clone().sub(rig.pos(BONE.rToe))).multiplyScalar(0.5);
    rig.apply(pose);
  });
}

/** Đi bộ tại chỗ: luân phiên co gối (có pha hai chân cùng chạm sàn), tay đánh ngược chiều nhẹ. Chân trụ không đổi. */
function marchInPlace(rig: ProceduralRig): THREE.AnimationClip {
  const footLow = (side: Side) =>
    Math.min(rig.heel(side).y, rig.pos(side === "L" ? BONE.lToe : BONE.rToe).y);
  const lowL0 = footLow("L");
  const lowR0 = footLow("R");
  // dang cánh tay 5° (quanh trục trước-sau) để cánh tay không ép vào sườn khi đánh tay
  const abductArms = () => {
    rig.rotateAxis(BONE.lArm, new THREE.Vector3(0, 0, 1), 5);
    rig.rotateAxis(BONE.rArm, new THREE.Vector3(0, 0, 1), -5);
  };
  // 1,2 s cho hai bước (~0,6 s mỗi bước): co gối nhanh, hạ chân nhanh hơn
  return record(rig, "march_in_place", 1.2, (t) => {
    const uL = legLift(t, MARCH_WINDOWS.L);
    const uR = legLift(t, MARCH_WINDOWS.R);
    const pose: Pose = {
      pitch: 0,
      offset: new THREE.Vector3(),
      angles: {
        [BONE.lUpLeg]: -58 * uL,
        [BONE.lLeg]: 75 * uL,
        [BONE.rUpLeg]: -58 * uR,
        [BONE.rLeg]: 75 * uR,
        [BONE.lArm]: -18 * uR + 4 * uL, // đánh ra sau nhỏ: cánh tay không ép vào sườn
        [BONE.rArm]: -18 * uL + 4 * uR,
        [BONE.lForeArm]: -15 * uR,
        [BONE.rForeArm]: -15 * uL,
      },
    };
    rig.apply(pose);
    abductArms();
    // Bù chiều cao để chân trụ (chân co ít hơn) chạm sàn đúng như tư thế đứng
    const dy = uL <= uR ? lowL0 - footLow("L") : lowR0 - footLow("R");
    pose.offset.set(0, dy, 0);
    rig.apply(pose);
    abductArms();
  });
}

const BACK_FOOT_DEG = 95;

/** Chùng chân tại chỗ (chân trái trước, chân phải sau, gót sau kiễng): hai bàn chân cố định bằng IK, hạ/nâng hông. */
function lunge(rig: ProceduralRig): THREE.AnimationClip {
  const frontAnkle = rig.pos(BONE.lFoot).add(new THREE.Vector3(0, 0, 30));
  const frontBallY = rig.pos(BONE.lToe).y;
  const backBall = rig.pos(BONE.rToe).add(new THREE.Vector3(0, 0, -44));
  const backTipY = rig.pos(BONE.rToeEnd).y;
  const frontParams: Param[] = [
    { bone: BONE.lUpLeg, min: -100, max: 30 },
    { bone: BONE.lLeg, min: 0, max: 115 },
    { bone: BONE.lFoot, min: -30, max: 30 },
  ];
  const backParams: Param[] = [
    { bone: BONE.rUpLeg, min: -40, max: 40 },
    { bone: BONE.rLeg, min: 0, max: 115 },
    { bone: BONE.rFoot, min: -20, max: 60 },
    { bone: BONE.rToe, min: -80, max: 10 },
  ];
  const pose: Pose = {
    pitch: 0,
    offset: new THREE.Vector3(),
    angles: { [BONE.lUpLeg]: -25, [BONE.lLeg]: 20, [BONE.rUpLeg]: 20, [BONE.rLeg]: 20, [BONE.rFoot]: 25, [BONE.rToe]: -25 },
  };
  const solveAt = (dy: number) => {
    pose.offset.set(0, dy, 0);
    solve(rig, pose, frontParams, () => {
      const a = rig.pos(BONE.lFoot);
      return [a.y - frontAnkle.y, a.z - frontAnkle.z, rig.pos(BONE.lToe).y - frontBallY];
    });
    // Chân sau: mũi bàn chân cố định, ngón chân phẳng trên sàn, gót nhấc ~45° (góc mũi→cổ chân = BACK_FOOT_DEG;
    // bàn chân phẳng ≈ 140°). Ràng buộc góc giữ bàn chân không bị gập quá thẳng đứng.
    const backFootDeg = () => {
      const f = rig.pos(BONE.rFoot);
      const b = rig.pos(BONE.rToe);
      return THREE.MathUtils.radToDeg(Math.atan2(f.y - b.y, f.z - b.z));
    };
    solve(rig, pose, backParams, () => {
      const b = rig.pos(BONE.rToe);
      return [b.y - backBall.y, b.z - backBall.z, rig.pos(BONE.rToeEnd).y - backTipY, 0.2 * (backFootDeg() - BACK_FOOT_DEG)];
    });
    const err = Math.max(
      rig.pos(BONE.lFoot).distanceTo(frontAnkle),
      Math.abs(rig.pos(BONE.lToe).y - frontBallY),
      new THREE.Vector2(rig.pos(BONE.rToe).y - backBall.y, rig.pos(BONE.rToe).z - backBall.z).length(),
      Math.abs(rig.pos(BONE.rToeEnd).y - backTipY),
      0.1 * Math.abs(backFootDeg() - BACK_FOOT_DEG), // lệch 3° ~ 0,3
    );
    return { err, frontKnee: pose.angles[BONE.lLeg] ?? 0, backKnee: pose.angles[BONE.rLeg] ?? 0, backKneeY: rig.pos(BONE.rLeg).y };
  };
  // Đỉnh: hông cao nhất mà hai chân vẫn chạm đích (gối hơi chùng ≥ 5°); đáy: gối trước ~85° hoặc gối sau cách sàn 12 cm
  let dyTop = 0;
  for (; dyTop > -40; dyTop -= 1) {
    const s = solveAt(dyTop);
    if (s.err < 0.3 && s.frontKnee >= 5 && s.backKnee >= 5) break;
  }
  let dyBottom = dyTop;
  for (let dy = dyTop; dy > dyTop - 60; dy -= 1) {
    const s = solveAt(dy);
    if (s.err > 0.3 || s.backKneeY < 12) break;
    dyBottom = dy;
    if (s.frontKnee >= 85) break;
  }
  solveAt(dyTop); // khởi đầu IK từ đỉnh cho khung đầu
  // 2,4 s: hạ nhanh, dừng ở đáy ~12% chu kỳ, đứng lên, nghỉ ngắn ở đỉnh
  return record(rig, "lunge", 2.4, (t) => {
    solveAt(dyTop + (dyBottom - dyTop) * phased(t, 0.38, 0.5, 0.86));
  });
}

/** Nâng hông nằm ngửa: gối gập, bàn chân phẳng; thân dưới xoay quanh điểm lưng trên (Spine2) giữ trên sàn; Spine2 xoay
 *  bù nên lưng trên, cổ, đầu và hai tay nằm yên trên sàn (vai tì sàn); bàn chân cố định bằng IK. */
function gluteBridge(rig: ProceduralRig): THREE.AnimationClip {
  const ankleY = rig.pos(BONE.lFoot).y;
  const ballY = rig.pos(BONE.lToe).y;
  const pose: Pose = { pitch: -90, offset: new THREE.Vector3(), angles: {} };
  rig.apply(pose);
  const backMin = Math.min(...[BONE.hips, BONE.spine, BONE.spine1, BONE.spine2].map((b) => rig.pos(b).y));
  // Xương lưng thấp nhất cách sàn 16,5 cm: đo trên lưới da, xương lưng ở y = 0 thì da mông thấp nhất ở −16,3 cm
  // → da lưng/mông chạm sàn ≈ 0,2 cm, không lún (giống SUPINE_BACK_Y của exercise3dMoves.ts)
  const flatOffset = new THREE.Vector3(0, 16.5 - backMin, 0);
  pose.offset.copy(flatOffset);
  rig.apply(pose);
  // Tay nằm trên sàn: hạ tay tới khi đốt ngón thấp nhất cách sàn ~1,5 cm (ngón tay cong xuống thấp hơn cổ tay);
  // gọi lại mỗi khung vì nửa thân trên hạ theo góc nâng hông
  const armsOnFloor = () => {
    for (const [arm, side] of [[BONE.lArm, "Left"], [BONE.rArm, "Right"]] as const) {
      const fingers = ["Hand", "HandThumb4", "HandIndex4", "HandMiddle4", "HandRing4", "HandPinky4"].map(
        (f) => `mixamorig${side}${f}`,
      );
      solve(rig, pose, [{ bone: arm, min: -45, max: 45 }], () => [
        Math.min(...fingers.map((f) => rig.bone(f).getWorldPosition(new THREE.Vector3()).y)) - 1.5,
      ]);
    }
  };
  armsOnFloor();
  const pivot = rig.pos(BONE.spine2);
  const target = (up: string, foot: string) => {
    const hip = rig.pos(up);
    return new THREE.Vector3(rig.pos(foot).x, ankleY, hip.z + 46);
  };
  const tL = target(BONE.lUpLeg, BONE.lFoot);
  const tR = target(BONE.rUpLeg, BONE.rFoot);
  Object.assign(pose.angles, { [BONE.lUpLeg]: -60, [BONE.lLeg]: 100, [BONE.rUpLeg]: -60, [BONE.rLeg]: 100 });
  const legs = (beta: number) => {
    pose.pitch = -90 - beta;
    pose.angles[BONE.spine2] = beta; // lưng trên, cổ, đầu, tay giữ tư thế nằm phẳng
    pose.offset.copy(flatOffset);
    rig.apply(pose);
    pose.offset.add(pivot.clone().sub(rig.pos(BONE.spine2)));
    // Giữ khớp Spine2 cố định thì da lưng trên rời sàn ~3,7 cm ở đỉnh (đo trên lưới da) → hạ theo góc nâng hông
    pose.offset.y -= 3.7 * (beta / 26);
    armsOnFloor();
    for (const [up, knee, foot, toe, tgt] of [
      [BONE.lUpLeg, BONE.lLeg, BONE.lFoot, BONE.lToe, tL],
      [BONE.rUpLeg, BONE.rLeg, BONE.rFoot, BONE.rToe, tR],
    ] as const) {
      solve(
        rig,
        pose,
        [
          { bone: up, min: -110, max: 10 },
          { bone: knee, min: 0, max: 125 },
          { bone: foot, min: -40, max: 40 },
        ],
        () => {
          const a = rig.pos(foot);
          return [a.y - tgt.y, a.z - tgt.z, rig.pos(toe).y - ballY];
        },
      );
    }
  };
  // 2,4 s: nâng hông nhanh, giữ đỉnh ~14% chu kỳ, hạ, nghỉ ngắn ở dưới
  return record(rig, "glute_bridge", 2.4, (t) => legs(26 * phased(t, 0.36, 0.5, 0.86)));
}

const BUILDERS: Record<BasicProceduralId, (rig: ProceduralRig) => THREE.AnimationClip> = {
  lunge,
  calf_raise: calfRaise,
  glute_bridge: gluteBridge,
  march_in_place: marchInPlace,
};

/**
 * Dựng clip cho bài `id` trên nhân vật `character` (gốc ở ma trận đơn vị: gọi TRƯỚC khi đổi tỉ lệ / thêm vào scene).
 * `baseClip` = clip Air Squat (khung đầu là tư thế đứng). Bộ xương được trả về tư thế gốc sau khi dựng.
 */
export function buildProceduralClip(
  id: BasicProceduralId,
  character: THREE.Object3D,
  baseClip: THREE.AnimationClip,
): THREE.AnimationClip {
  const rig = new ProceduralRig(character, baseClip);
  return BUILDERS[id](rig);
}
