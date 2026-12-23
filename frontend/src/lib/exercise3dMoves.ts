/**
 * Bài 3D dựng theo đợt (xem lib/exercise3d.ts → MoveId). Dùng chung lõi của exercise3dProcedural.ts (rig, xoay khớp
 * quanh trục ngang thế giới, IK bình phương tối thiểu, nhịp có pha) và các hình khối / IK tay của exercise3dProps.ts.
 * Chỉ Exercise3DViewer nạp file này (viewer được nạp động) → three không vào bundle ban đầu của trang.
 *
 * Quy ước chung: nhân vật quay mặt về +Z, đơn vị cm, gốc nhân vật ở ma trận đơn vị khi dựng. Nhịp có pha (pha nhanh,
 * dừng ngắn ở điểm cuối), khung cuối = khung đầu. Dụng cụ là hình khối đơn giản, có thể tắt bằng cờ props.
 *
 * Đợt 1 (đứng): db_curl, band_row, band_chest_press, db_rdl, jump_squat, overhead_triceps_ext.
 */
import * as THREE from "three";
import type { MoveId } from "@/lib/exercise3d";
import { BONE, ProceduralRig, phased, record, solve, steep, zeroPose, type Param, type Pose } from "@/lib/exercise3dProcedural";
import { MAT, Segment, aim, disposeTree, elbowFor, type ExerciseProp, type Side } from "@/lib/exercise3dProps";

export interface MoveResult {
  clip: THREE.AnimationClip;
  prop: ExerciseProp | null;
}

const SIDES = [
  ["Left", 1],
  ["Right", -1],
] as const;

// ── Tay: IK hai khớp mỗi khung ───────────────────────────────────────────────

interface ArmBones {
  arm: THREE.Object3D;
  fore: THREE.Object3D;
  hand: THREE.Object3D;
  l1: number;
  l2: number;
}

/** Xương tay và chiều dài cánh tay / cẳng tay (đo ở tư thế gốc). */
function armBones(rig: ProceduralRig): Record<Side, ArmBones> {
  rig.apply(zeroPose());
  const out = {} as Record<Side, ArmBones>;
  for (const [side] of SIDES) {
    const arm = rig.bone(`mixamorig${side}Arm`);
    const fore = rig.bone(`mixamorig${side}ForeArm`);
    const hand = rig.bone(`mixamorig${side}Hand`);
    const S = rig.pos(arm.name);
    const E = rig.pos(fore.name);
    const H = rig.pos(hand.name);
    out[side] = { arm, fore, hand, l1: S.distanceTo(E), l2: E.distanceTo(H) };
  }
  return out;
}

/** Đưa cổ tay tới `target`, khuỷu hướng về phía `pole` (từ tư thế hiện tại của rig). */
function reach(rig: ProceduralRig, a: ArmBones, target: THREE.Vector3, pole: THREE.Vector3): void {
  const S = rig.pos(a.arm.name);
  const E = elbowFor(S, target, a.l1, a.l2, pole);
  aim(a.arm, a.fore, E);
  aim(a.fore, a.hand, target);
}

const lerpV = (a: THREE.Vector3, b: THREE.Vector3, u: number) => a.clone().lerp(b, u);

/** Xoay xương quanh một trục của thế giới qua khớp của nó (độ), từ tư thế hiện tại. */
function rotateWorld(bone: THREE.Object3D, axis: THREE.Vector3, degrees: number): void {
  if (!degrees || !bone.parent) return;
  const p = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  const r = new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), THREE.MathUtils.degToRad(degrees));
  bone.quaternion.premultiply(p.clone().invert().multiply(r).multiply(p));
  bone.updateMatrixWorld(true);
}

// ── Dụng cụ ──────────────────────────────────────────────────────────────────

const DB = { handleR: 1.6, handleLen: 12, headR: 4.5, headLen: 5 }; // tạ đơn: tay cầm + 2 đầu tạ (cm)

/** Tạ đơn, trục dọc theo trục Y cục bộ, tâm ở giữa tay cầm. */
function dumbbell(name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const metal = MAT.metal();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(DB.handleR, DB.handleR, DB.handleLen, 12), metal);
  handle.name = `${name}_handle`;
  g.add(handle);
  for (const s of [1, -1]) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(DB.headR, DB.headR, DB.headLen, 18), metal);
    head.name = `${name}_head`;
    head.position.y = s * (DB.handleLen / 2 + DB.headLen / 2);
    g.add(head);
  }
  return g;
}

/** Lòng bàn tay: giữa cổ tay và gốc ngón giữa (hệ toạ độ nhân vật). */
function palm(rig: ProceduralRig, side: Side): THREE.Vector3 {
  return rig.pos(`mixamorig${side}Hand`).add(rig.pos(`mixamorig${side}HandMiddle1`)).multiplyScalar(0.5);
}

/** Gắn `obj` vào xương `parent` tại `at`, trục Y cục bộ của obj theo `axis` (đều ở tư thế hiện tại). */
function attachAt(parent: THREE.Object3D, obj: THREE.Object3D, at: THREE.Vector3, axis: THREE.Vector3): void {
  obj.position.copy(at);
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
  obj.updateMatrixWorld(true);
  parent.attach(obj);
}

/** Bộ dụng cụ: các đối tượng + hàm cập nhật mỗi khung. */
function propBundle(root: THREE.Object3D, objects: THREE.Object3D[], update: () => void = () => {}): ExerciseProp {
  return {
    clip: undefined as unknown as THREE.AnimationClip, // được gán bởi buildMove
    update,
    dispose: () => objects.forEach(disposeTree),
    objects,
  };
}

/** Dây ống có tay cầm neo vào điểm cố định (cột): sợi thẳng từ điểm neo tới một điểm trên tay cầm, cập nhật mỗi khung. */
function anchoredBand(
  root: THREE.Object3D,
  anchors: Record<Side, THREE.Vector3>,
  handles: Record<Side, THREE.Object3D>,
  handleEndLocal: Record<Side, THREE.Vector3>,
  extra: THREE.Object3D[],
): ExerciseProp {
  const g = new THREE.Group();
  g.name = "prop_band";
  const geo = new THREE.CylinderGeometry(0.6, 0.6, 1, 10, 1, false);
  const mat = MAT.band();
  const strands = {
    Left: new Segment(geo, mat, "band_strand_L"),
    Right: new Segment(geo, mat, "band_strand_R"),
  } as Record<Side, Segment>;
  g.add(strands.Left.mesh, strands.Right.mesh);
  root.add(g);
  const update = () => {
    root.updateMatrixWorld(true);
    for (const [side] of SIDES) {
      const end = root.worldToLocal(handles[side].localToWorld(handleEndLocal[side].clone()));
      strands[side].set(anchors[side], end);
    }
  };
  update();
  const prop = propBundle(root, [g, handles.Left, handles.Right, ...extra], update);
  return Object.assign(prop, { strands });
}

function post(name: string, x: number, z: number, height: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, height, 14), MAT.metal());
  m.name = name;
  m.position.set(x, height / 2, z);
  return m;
}

function handleBar(name: string): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 12, 14), MAT.metal());
  m.name = name;
  return m;
}

// ── Từng bài ────────────────────────────────────────────────────────────────

type Builder = (rig: ProceduralRig, base: THREE.AnimationClip, withProps: boolean) => MoveResult;

/** Cuốn tạ đơn (kiểu búa): cánh tay giữ dọc thân, cẳng tay gập 0→120° quanh khuỷu; tạ trục trước-sau trong lòng bàn tay. */
const dbCurl: Builder = (rig, _base, withProps) => {
  const frame = (t: number) => {
    const u = phased(t, 0.36, 0.5, 0.88);
    rig.apply({
      pitch: 0,
      offset: new THREE.Vector3(),
      angles: { [BONE.lArm]: -8 * u, [BONE.rArm]: -8 * u, [BONE.lForeArm]: -120 * u, [BONE.rForeArm]: -120 * u },
    });
    // Dang cánh tay ~6° (quanh trục trước-sau) để đầu tạ không chạm đùi khi tay buông
    rotateWorld(rig.bone(BONE.lArm), new THREE.Vector3(0, 0, 1), 6);
    rotateWorld(rig.bone(BONE.rArm), new THREE.Vector3(0, 0, 1), -6);
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const objs = SIDES.map(([side]) => {
      const d = dumbbell(`dumbbell_${side[0]}`);
      attachAt(rig.bone(`mixamorig${side}Hand`), d, palm(rig, side), new THREE.Vector3(0, 0, 1));
      return d;
    });
    prop = propBundle(rig.root, objs);
  }
  return { clip: record(rig, "db_curl", 2.0, frame), prop };
};

/** Duỗi tay sau qua đầu, MỘT TAY (tay trái): cánh tay dựng đứng, khuỷu mở ra ngoài vai; cẳng tay hạ ra sau, phía ngoài
 *  đầu (không ra sau gáy) 5°→95° rồi duỗi lên; tạ đơn nắm kiểu búa. Tay phải chống hông. */
const overheadTriceps: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  rig.apply(zeroPose());
  const a = arms.Left;
  const S = rig.pos(a.arm.name);
  const E = S.clone().add(new THREE.Vector3(0.3, 1, 0.12).normalize().multiplyScalar(a.l1)); // khuỷu trên-ngoài vai
  const handAt = (phiDeg: number) => {
    const phi = THREE.MathUtils.degToRad(phiDeg);
    return E.clone().add(new THREE.Vector3(0.08, Math.cos(phi), -Math.sin(phi)).normalize().multiplyScalar(a.l2 * 0.98));
  };
  // tay phải chống hông: cổ tay ở cạnh hông, khuỷu ra sau-ngoài
  const hipHand = rig.pos(BONE.hips).add(new THREE.Vector3(-25, 6, -2)); // ngoài hông (da eo ~±17 cm)
  const frame = (t: number) => {
    const phi = 5 + 90 * phased(t, 0.4, 0.52, 0.88);
    rig.apply(zeroPose());
    const H = handAt(phi);
    const pole = E.clone().add(E.clone().sub(S.clone().add(H).multiplyScalar(0.5)));
    reach(rig, a, H, pole);
    const SR = rig.pos(arms.Right.arm.name);
    reach(rig, arms.Right, hipHand, SR.clone().add(new THREE.Vector3(-20, -18, -14)));
    // bàn tay úp vào hông: ngón chĩa xuống-trước, lòng bàn tay hướng vào người (+X với tay phải)
    orientHand(rig, "Right", new THREE.Vector3(0, -1, 0.6), new THREE.Vector3(1, 0, 0));
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const d = dumbbell("dumbbell_overhead");
    // nắm kiểu búa: trục tạ vuông góc cẳng tay trong mặt phẳng dọc (trục trước-sau khi tay dựng đứng)
    attachAt(rig.bone("mixamorigLeftHand"), d, palm(rig, "Left"), new THREE.Vector3(0, 0, 1));
    prop = propBundle(rig.root, [d]);
  }
  return { clip: record(rig, "overhead_triceps_ext", 2.4, frame), prop };
};

/** Tay cầm dây (trụ ngắn trục `axis`) gắn vào lòng bàn tay ở tư thế hiện tại. */
function bandHandles(rig: ProceduralRig, axis: (sx: number) => THREE.Vector3): Record<Side, THREE.Mesh> {
  const out = {} as Record<Side, THREE.Mesh>;
  for (const [side, sx] of SIDES) {
    const h = handleBar(`band_handle_${side[0]}`);
    attachAt(rig.bone(`mixamorig${side}Hand`), h, palm(rig, side), axis(sx));
    out[side] = h;
  }
  return out;
}

/** Kéo lưng dây (Standing Row): dây neo thấp ở chân cột phía trước (cách sàn ~32 cm), tách hai sợi đi chéo lên hai
 *  tay cầm; tay duỗi ra trước → kéo về sát hông, khuỷu ra sau. */
const bandRow: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const start = (sx: number) => new THREE.Vector3(sx * 17, 108, 48);
  const end = (sx: number) => new THREE.Vector3(sx * 23, 108, 4); // sát hông, trên đùi
  const frame = (t: number) => {
    const u = phased(t, 0.34, 0.47, 0.85);
    rig.apply(zeroPose());
    for (const [side, sx] of SIDES) {
      const S = rig.pos(arms[side].arm.name);
      reach(rig, arms[side], lerpV(start(sx), end(sx), u), S.clone().add(new THREE.Vector3(sx * 12, -25, -25)));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const handles = bandHandles(rig, () => new THREE.Vector3(0, 1, 0)); // nắm dọc (trục đứng)
    const anchors = { Left: new THREE.Vector3(3, 32, 92), Right: new THREE.Vector3(-3, 32, 92) }; // neo thấp, chân cột
    const pole = post("band_post", 0, 95, 150);
    rig.root.add(pole);
    // dây đi từ dưới lên → nối dưới đầu dưới tay cầm 6 cm (quai ngắn), để sợi chéo không cắt qua nắm tay
    const endLocal = { Left: new THREE.Vector3(0, -12, 0), Right: new THREE.Vector3(0, -12, 0) };
    prop = anchoredBand(rig.root, anchors, handles, endLocal, [pole]);
  }
  return { clip: record(rig, "band_row", 2.0, frame), prop };
};

/** Đẩy ngực dây: dây neo hai cột phía sau, cao hơn khuỷu; tay từ hai bên ngực đẩy ra trước. */
const bandChestPress: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const start = (sx: number) => new THREE.Vector3(sx * 24, 122, 12);
  const end = (sx: number) => new THREE.Vector3(sx * 14, 124, 52);
  const frame = (t: number) => {
    const u = phased(t, 0.34, 0.47, 0.85);
    rig.apply(zeroPose());
    for (const [side, sx] of SIDES) {
      const S = rig.pos(arms[side].arm.name);
      reach(rig, arms[side], lerpV(start(sx), end(sx), u), S.clone().add(new THREE.Vector3(sx * 22, -25, -12)));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const handles = bandHandles(rig, () => new THREE.Vector3(1, 0, 0)); // nắm sấp (trục ngang)
    // neo cao hơn khuỷu và rộng hơn vai để dây đi ngoài/trên cánh tay
    const anchors = { Left: new THREE.Vector3(52, 160, -55), Right: new THREE.Vector3(-52, 160, -55) };
    const posts = [post("band_post_L", 55, -55, 180), post("band_post_R", -55, -55, 180)];
    posts.forEach((p) => rig.root.add(p));
    // dây nối vào đầu ngoài tay cầm (phía cột)
    const endLocal = { Left: new THREE.Vector3(0, 6.5, 0), Right: new THREE.Vector3(0, -6.5, 0) };
    prop = anchoredBand(rig.root, anchors, handles, endLocal, posts);
  }
  return { clip: record(rig, "band_chest_press", 2.0, frame), prop };
};

/** RDL tạ đơn: gập hông (thân nghiêng tới 62°), hông lùi sau, gối hơi chùng; bàn chân cố định (IK); tay buông thẳng
 *  theo phương dọc, tạ trục ngang trước đùi/ống chân. */
const dbRdl: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  rig.apply(zeroPose());
  const target = {
    L: { ankle: rig.pos(BONE.lFoot), ballY: rig.pos(BONE.lToe).y },
    R: { ankle: rig.pos(BONE.rFoot), ballY: rig.pos(BONE.rToe).y },
  };
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const legs = (side: "L" | "R") => {
    const [up, knee, foot, toe] =
      side === "L" ? [BONE.lUpLeg, BONE.lLeg, BONE.lFoot, BONE.lToe] : [BONE.rUpLeg, BONE.rLeg, BONE.rFoot, BONE.rToe];
    const params: Param[] = [
      { bone: up, min: -100, max: 30 }, // thân nghiêng tới (pitch) kéo đùi theo → gập hông ngược lại để giữ chân
      { bone: knee, min: 0, max: 60 },
      { bone: foot, min: -30, max: 30 },
    ];
    solve(rig, pose, params, () => {
      const a = rig.pos(foot);
      return [a.y - target[side].ankle.y, a.z - target[side].ankle.z, rig.pos(toe).y - target[side].ballY];
    });
  };
  const frame = (t: number) => {
    const u = phased(t, 0.42, 0.54, 0.88);
    pose.pitch = 62 * u;
    pose.offset.set(0, -7 * u, -14 * u);
    legs("L");
    legs("R");
    for (const [side, sx] of SIDES) {
      const S = rig.pos(arms[side].arm.name);
      const a = arms[side];
      // buông gần thẳng, ra trước và hơi rộng hơn vai: tay không cắt vào thân khi gập người, tạ trước đùi
      const H = S.clone().add(new THREE.Vector3(sx * 9, -(a.l1 + a.l2) * 0.92, 26));
      reach(rig, a, H, S.clone().add(new THREE.Vector3(sx * 4, -a.l1, -10)));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const objs = SIDES.map(([side]) => {
      const d = dumbbell(`dumbbell_${side[0]}`);
      attachAt(rig.bone(`mixamorig${side}Hand`), d, palm(rig, side), new THREE.Vector3(1, 0, 0));
      return d;
    });
    prop = propBundle(rig.root, objs);
  }
  return { clip: record(rig, "db_rdl", 2.6, frame), prop };
};

/** Bật nhảy squat: xuống theo clip Air Squat, dừng ngắn ở đáy, bật lên nhanh, bay (hông theo parabol, mũi chân duỗi),
 *  tiếp đất ở tư thế đứng. Bàn chân chạm sàn ở mọi pha trừ lúc bay. */
const jumpSquat: Builder = (rig, base) => {
  const bottom = 0.81; // s: đáy squat của clip gốc
  const end = base.duration * 0.9999;
  const H = 22; // cm: độ cao bật
  const frame = (t: number) => {
    let tau = 0;
    let fly = 0;
    if (t < 0.36) tau = bottom * steep(t / 0.36);
    else if (t < 0.44) tau = bottom;
    else if (t < 0.6) tau = bottom + (end - bottom) * steep((t - 0.44) / 0.16);
    else if (t < 0.82) {
      tau = 0;
      fly = (t - 0.6) / 0.22;
    }
    const lift = fly > 0 ? 4 * H * fly * (1 - fly) : 0;
    rig.applyClip(base, tau, new THREE.Vector3(0, lift, 0));
    if (fly > 0) {
      const a = 30 * Math.sin(Math.PI * fly); // mũi chân duỗi khi bay
      rig.rotate(BONE.lFoot, a);
      rig.rotate(BONE.rFoot, a);
    }
  };
  return { clip: record(rig, "jump_squat", 1.8, frame), prop: null };
};

// ── Đợt 2: nằm ngửa, tạ đòn, chống gối ───────────────────────────────────────

/** Nằm ngửa: xương lưng thấp nhất (Hips/Spine*) cách mặt tựa 16,5 cm → da lưng/mông thấp nhất cách mặt tựa ≈ 0,2 cm
 *  (đo trên lưới da: xương lưng ở y = 0 thì da mông thấp nhất ở −16,3 cm). */
const SUPINE_BACK_Y = 16.5;
const BENCH = { top: 45, halfWidth: 14, thickness: 6 };

function supinePose(rig: ProceduralRig, surfaceY: number): Pose {
  const pose: Pose = { pitch: -90, offset: new THREE.Vector3(), angles: {} };
  rig.apply(pose);
  const backMin = Math.min(...[BONE.hips, BONE.spine, BONE.spine1, BONE.spine2].map((b) => rig.pos(b).y));
  pose.offset.set(0, surfaceY + SUPINE_BACK_Y - backMin, 0);
  rig.apply(pose);
  return pose;
}

const LEG = {
  L: { up: BONE.lUpLeg, knee: BONE.lLeg, foot: BONE.lFoot, toe: BONE.lToe },
  R: { up: BONE.rUpLeg, knee: BONE.rLeg, foot: BONE.rFoot, toe: BONE.rToe },
} as const;

/** IK chân: cổ chân tới `ankle`, mũi bàn chân ở độ cao `ballY` (bàn chân phẳng). */
function plantFoot(
  rig: ProceduralRig,
  pose: Pose,
  side: "L" | "R",
  ankle: THREE.Vector3,
  ballY: number,
  hipRange: [number, number],
  kneeMax = 125,
): void {
  const b = LEG[side];
  solve(
    rig,
    pose,
    [
      { bone: b.up, min: hipRange[0], max: hipRange[1] },
      { bone: b.knee, min: 0, max: kneeMax },
      { bone: b.foot, min: -45, max: 45 },
    ],
    () => {
      const a = rig.pos(b.foot);
      return [a.y - ankle.y, a.z - ankle.z, rig.pos(b.toe).y - ballY];
    },
  );
}

/** Bàn chân đứng gốc (cổ chân, độ cao mũi bàn chân). */
function standingFeet(rig: ProceduralRig) {
  rig.apply(zeroPose());
  return {
    L: { ankle: rig.pos(BONE.lFoot), ballY: rig.pos(BONE.lToe).y },
    R: { ankle: rig.pos(BONE.rFoot), ballY: rig.pos(BONE.rToe).y },
  };
}

/** Điểm khuỷu đặt sẵn: từ vai S theo hướng `dir` đúng chiều dài cánh tay; `y` (nếu có) cố định độ cao khuỷu. */
function elbowAt(S: THREE.Vector3, l1: number, dir: THREE.Vector3, y?: number): THREE.Vector3 {
  if (y === undefined) return S.clone().addScaledVector(dir.clone().normalize(), l1);
  const dy = y - S.y;
  const h = Math.sqrt(Math.max(l1 * l1 - dy * dy, 1));
  const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize();
  return S.clone().addScaledVector(flat, h).add(new THREE.Vector3(0, dy, 0));
}

function box(name: string, w: number, h: number, d: number, at: THREE.Vector3, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.name = name;
  m.position.copy(at);
  return m;
}

/** Ghế băng phẳng: mặt trên ở BENCH.top, dọc trục Z từ z0 tới z1. */
function flatBench(z0: number, z1: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "prop_bench";
  const pad = MAT.wood();
  const metal = MAT.metal();
  g.add(box("bench_pad", BENCH.halfWidth * 2, BENCH.thickness, z1 - z0, new THREE.Vector3(0, BENCH.top - BENCH.thickness / 2, (z0 + z1) / 2), pad));
  const legH = BENCH.top - BENCH.thickness;
  for (const z of [z0 + 8, z1 - 8]) {
    g.add(box("bench_leg", BENCH.halfWidth * 2 - 6, legH, 5, new THREE.Vector3(0, legH / 2, z), metal));
  }
  return g;
}

/** Tạ đòn: thanh 200 cm theo trục X cục bộ, bánh tạ bán kính 22,5 cm ở ±80 cm; tâm = giữa thanh. */
function barbell(): THREE.Group {
  const g = new THREE.Group();
  g.name = "prop_barbell";
  const metal = MAT.metal();
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 200, 12), metal);
  bar.name = "barbell_bar";
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  for (const x of [-80, 80]) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(22.5, 22.5, 4, 32), metal);
    plate.name = "barbell_plate";
    plate.rotation.z = Math.PI / 2;
    plate.position.x = x;
    g.add(plate);
  }
  return g;
}

/** Tạ đòn đi theo hai lòng bàn tay mỗi khung (không gắn vào xương để thanh luôn nằm ngang). */
function barInHands(rig: ProceduralRig, extra: THREE.Object3D[] = []): ExerciseProp {
  const bar = barbell();
  rig.root.add(bar);
  const hands = (["Left", "Right"] as const).map((sd) => rig.bone(`mixamorig${sd}Hand`));
  const mids = (["Left", "Right"] as const).map((sd) => rig.bone(`mixamorig${sd}HandMiddle1`));
  const update = () => {
    rig.root.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    for (let i = 0; i < 2; i++) {
      p.add(hands[i].getWorldPosition(new THREE.Vector3())).add(mids[i].getWorldPosition(new THREE.Vector3()));
    }
    bar.position.copy(rig.root.worldToLocal(p.multiplyScalar(0.25)));
  };
  update();
  return propBundle(rig.root, [bar, ...extra], update);
}

/** Dead bug: nằm ngửa, tay chĩa lên trần, chân gập 90/90; luân phiên tay trái ra sau đầu + chân phải duỗi, rồi đổi bên. */
const deadBug: Builder = (rig) => {
  const pose = supinePose(rig, 0);
  const base = { ...pose.angles };
  const win = { L: [0.02, 0.48], R: [0.52, 0.98] } as const;
  const lift = (t: number, [a, b]: readonly [number, number]) => (t <= a || t >= b ? 0 : phased((t - a) / (b - a), 0.38, 0.52, 0.88));
  const frame = (t: number) => {
    const uL = lift(t, win.L); // tay trái + chân phải
    const uR = lift(t, win.R); // tay phải + chân trái
    pose.angles = {
      ...base,
      [BONE.lArm]: -90 - 65 * uL,
      [BONE.rArm]: -90 - 65 * uR,
      [BONE.lUpLeg]: -90 + 55 * uR,
      [BONE.lLeg]: 90 - 82 * uR,
      [BONE.rUpLeg]: -90 + 55 * uL,
      [BONE.rLeg]: 90 - 82 * uL,
    };
    rig.apply(pose);
  };
  return { clip: record(rig, "dead_bug", 2.6, frame), prop: null };
};

/** Đẩy ngực nằm (sàn hoặc ghế): tay từ đáy (khuỷu ra ngoài-xuống, cẳng tay dựng) đẩy lên thẳng trên vai. */
function pressArms(rig: ProceduralRig, arms: Record<Side, ArmBones>, elbowDir: (sx: number) => THREE.Vector3, elbowY: number | undefined, handX?: number) {
  const tg = {} as Record<Side, { bottom: THREE.Vector3; top: THREE.Vector3; pole: THREE.Vector3 }>;
  for (const [side, sx] of SIDES) {
    const a = arms[side];
    const S = rig.pos(a.arm.name);
    const E = elbowAt(S, a.l1, elbowDir(sx), elbowY);
    const bottom = handX === undefined ? E.clone().add(new THREE.Vector3(0, a.l2 * 0.96, 0)) : null;
    const reachTop = (a.l1 + a.l2) * 0.96;
    const dx = handX === undefined ? 2 : handX - Math.abs(S.x);
    const top = S.clone().add(new THREE.Vector3(sx * dx, Math.sqrt(Math.max(reachTop * reachTop - dx * dx, 1)), 3));
    tg[side] = { bottom: bottom ?? top.clone(), top, pole: E.clone().add(new THREE.Vector3(sx * 4, -4, 0)) };
  }
  return tg;
}

const dbFloorPress: Builder = (rig, _base, withProps) => {
  const feet = standingFeet(rig);
  const arms = armBones(rig);
  const pose = supinePose(rig, 0);
  const tL = new THREE.Vector3(feet.L.ankle.x, feet.L.ankle.y, rig.pos(BONE.lUpLeg).z + 46);
  const tR = new THREE.Vector3(feet.R.ankle.x, feet.R.ankle.y, rig.pos(BONE.rUpLeg).z + 46);
  Object.assign(pose.angles, { [BONE.lUpLeg]: -60, [BONE.lLeg]: 100, [BONE.rUpLeg]: -60, [BONE.rLeg]: 100 });
  plantFoot(rig, pose, "L", tL, feet.L.ballY, [-110, 10]);
  plantFoot(rig, pose, "R", tR, feet.R.ballY, [-110, 10]);
  // Đáy: khuỷu chạm sàn (khớp khuỷu cao 5 cm ≈ bán kính cánh tay), mở ra ngoài và hơi về phía chân
  const tg = pressArms(rig, arms, (sx) => new THREE.Vector3(sx * 0.85, 0, 0.45), 5);
  const frame = (t: number) => {
    const u = phased(t, 0.32, 0.45, 0.85);
    rig.apply(pose);
    for (const [side] of SIDES) reach(rig, arms[side], lerpV(tg[side].bottom, tg[side].top, u), tg[side].pole);
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const objs = SIDES.map(([side]) => {
      const d = dumbbell(`dumbbell_${side[0]}`);
      attachAt(rig.bone(`mixamorig${side}Hand`), d, palm(rig, side), new THREE.Vector3(1, 0, 0));
      return d;
    });
    prop = propBundle(rig.root, objs);
  }
  return { clip: record(rig, "db_floor_press", 2.2, frame), prop };
};

/** Nằm trên ghế băng, bàn chân đặt trên sàn (IK). */
function benchPose(rig: ProceduralRig) {
  const feet = standingFeet(rig);
  const pose = supinePose(rig, BENCH.top);
  const tL = new THREE.Vector3(feet.L.ankle.x, feet.L.ankle.y, rig.pos(BONE.lUpLeg).z + 42);
  const tR = new THREE.Vector3(feet.R.ankle.x, feet.R.ankle.y, rig.pos(BONE.rUpLeg).z + 42);
  Object.assign(pose.angles, { [BONE.lUpLeg]: 10, [BONE.lLeg]: 80, [BONE.rUpLeg]: 10, [BONE.rLeg]: 80 });
  plantFoot(rig, pose, "L", tL, feet.L.ballY, [-60, 45]);
  plantFoot(rig, pose, "R", tR, feet.R.ballY, [-60, 45]);
  const z0 = rig.pos("mixamorigHead").z - 12;
  const z1 = rig.pos(BONE.hips).z + 10;
  return { pose, benchZ: [Math.min(z0, z1), Math.max(z0, z1)] as const };
}

const benchDbPress: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const { pose, benchZ } = benchPose(rig);
  // Đáy: khuỷu xuống thấp hơn mặt ghế, ra ngoài mép ghế
  const tg = pressArms(rig, arms, (sx) => new THREE.Vector3(sx * 0.8, -0.45, 0.35), undefined);
  const frame = (t: number) => {
    const u = phased(t, 0.32, 0.45, 0.85);
    rig.apply(pose);
    for (const [side] of SIDES) reach(rig, arms[side], lerpV(tg[side].bottom, tg[side].top, u), tg[side].pole);
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const bench = flatBench(benchZ[0], benchZ[1]);
    rig.root.add(bench);
    const objs = SIDES.map(([side]) => {
      const d = dumbbell(`dumbbell_${side[0]}`);
      attachAt(rig.bone(`mixamorig${side}Hand`), d, palm(rig, side), new THREE.Vector3(1, 0, 0));
      return d;
    });
    prop = propBundle(rig.root, [bench, ...objs]);
  }
  return { clip: record(rig, "bench_db_press", 2.2, frame), prop };
};

/** Đẩy ngực tạ đòn: nằm ghế băng, nắm rộng ±28 cm; thanh hạ chạm ngực (giữa ngực) rồi đẩy thẳng lên trên vai. */
const barbellBenchPress: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const { pose, benchZ } = benchPose(rig);
  const chestTop = BENCH.top + SUPINE_BACK_Y + 15.2; // da ngực cao nhất khi nằm (đo: 15,2 cm trên xương lưng)
  const zChest = rig.pos(BONE.spine2).z + 4;
  const tg = {} as Record<Side, { bottom: THREE.Vector3; top: THREE.Vector3; pole: THREE.Vector3 }>;
  for (const [side, sx] of SIDES) {
    const a = arms[side];
    const S = rig.pos(a.arm.name);
    const reachTop = (a.l1 + a.l2) * 0.96;
    const dx = 28 - Math.abs(S.x);
    // cổ tay thấp hơn lòng bàn tay ~4 cm; thanh (r 1,4) chạm da ngực
    const bottom = new THREE.Vector3(sx * 28, chestTop + 1.4 - 2.5, zChest);
    const top = S.clone().add(new THREE.Vector3(sx * dx, Math.sqrt(Math.max(reachTop * reachTop - dx * dx, 1)), 3));
    tg[side] = { bottom, top, pole: S.clone().add(new THREE.Vector3(sx * 30, -12, 6)) };
  }
  const frame = (t: number) => {
    const u = phased(t, 0.32, 0.45, 0.85);
    rig.apply(pose);
    for (const [side] of SIDES) reach(rig, arms[side], lerpV(tg[side].bottom, tg[side].top, u), tg[side].pole);
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const bench = flatBench(benchZ[0], benchZ[1]);
    rig.root.add(bench);
    prop = barInHands(rig, [bench]);
  }
  return { clip: record(rig, "barbell_bench_press", 2.4, frame), prop };
};

/** Deadlift từ thanh nâng cao (block pull): thanh ở phần trên ống chân (y 40), bánh tạ kê trên hai khối đỡ. Tư thế đầu dò theo
 *  lưới (góc đùi × độ nghiêng thân) trong giới hạn khớp: cẳng chân nghiêng 25°, góc gập hông cộng thêm ≥ −125°, tay với
 *  tới thanh (cho phép tay hơi chếch). Bàn chân cố định (IK); chân duỗi trước, thân dựng sau. */
// barY 40: với nhân vật này, chỉ từ độ cao này mới có tư thế đầu tay với tới thanh mà gập hông ≤ 112° (không ép đùi vào bụng)
const DL = { barY: 40, grip: 27, shinDeg: 25, plateR: 22.5, wristAbove: 5 }; // thanh nằm trong lòng bàn tay, cổ tay cao hơn ~5 cm
const deadlift: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const feet = standingFeet(rig);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const L = (arms.Left.l1 + arms.Left.l2) * 0.97;
  const legsAt = (dy: number, dz: number, pitch: number, seedUp?: number) => {
    pose.pitch = pitch;
    pose.offset.set(0, dy, dz);
    if (seedUp !== undefined) {
      for (const sd of ["L", "R"] as const) {
        pose.angles[LEG[sd].up] = seedUp;
        pose.angles[LEG[sd].knee] = 80;
        pose.angles[LEG[sd].foot] = -10;
      }
    }
    plantFoot(rig, pose, "L", feet.L.ankle, feet.L.ballY, [-125, 30]);
    plantFoot(rig, pose, "R", feet.R.ankle, feet.R.ballY, [-125, 30]);
  };
  const legErr = () =>
    Math.max(rig.pos(BONE.lFoot).distanceTo(feet.L.ankle), rig.pos(BONE.rFoot).distanceTo(feet.R.ankle));
  rig.apply(zeroPose());
  const up0 = rig.pos(BONE.lUpLeg);
  const knee0 = rig.pos(BONE.lLeg);
  const shinLen = knee0.distanceTo(feet.L.ankle);
  const thighLen = up0.distanceTo(knee0);
  const sh = THREE.MathUtils.degToRad(DL.shinDeg);
  const kneeAt = feet.L.ankle.clone().add(new THREE.Vector3(0, Math.cos(sh), Math.sin(sh)).multiplyScalar(shinLen));
  // thanh trước ống chân: ống chân ở độ cao thanh + bán kính da ~5 + bán kính thanh 1,4 + khe 1
  const zBar = feet.L.ankle.z + (DL.barY - feet.L.ankle.y) * Math.tan(sh) + 11.4;
  const shoulder = () => rig.pos("mixamorigLeftArm").add(rig.pos("mixamorigRightArm")).multiplyScalar(0.5);
  const offsetFor = (phiDeg: number, pitch: number) => {
    const phi = THREE.MathUtils.degToRad(phiDeg);
    const hipAt = kneeAt.clone().add(new THREE.Vector3(0, Math.sin(phi), -Math.cos(phi)).multiplyScalar(thighLen));
    pose.pitch = pitch;
    pose.offset.set(0, 0, 0);
    rig.apply(pose);
    const u = rig.pos(BONE.lUpLeg);
    return new THREE.Vector3(0, hipAt.y - u.y, hipAt.z - u.z);
  };
  // Dò lưới: chọn tư thế hợp lệ (IK chân đạt, góc hông trong giới hạn, tay với tới thanh) có vai gần trên thanh nhất
  let best: { cost: number; phi: number; pitch: number; off: THREE.Vector3 } | null = null;
  for (let phi = 0; phi <= 50; phi += 5) {
    for (let pitch = 25; pitch <= 60; pitch += 5) {
      const off = offsetFor(phi, pitch);
      legsAt(off.y, off.z, pitch, -(90 - phi) - pitch);
      if (legErr() > 0.5) continue;
      // gập hông quá sâu thì đùi ép vào bụng → loại
      if ((pose.angles[LEG.L.up] ?? 0) < -112 || (pose.angles[LEG.R.up] ?? 0) < -112) continue;
      const S = shoulder();
      const reachNeed = Math.hypot(DL.grip - 15, S.y - (DL.barY + DL.wristAbove), S.z - zBar);
      if (reachNeed > L) continue;
      const cost = 0.5 * Math.abs(S.z - (zBar + 2)) + 0.3 * (L - reachNeed); // cho phép tay hơi chếch
      if (!best || cost < best.cost) best = { cost, phi, pitch, off };
    }
  }
  if (!best) throw new Error("deadlift: không tìm được tư thế đầu hợp lệ");
  const start = { dy: best.off.y, dz: best.off.z, pitch: best.pitch, seed: -(90 - best.phi) - best.pitch };
  rig.apply(zeroPose());
  const lockY = shoulder().y - Math.sqrt(L * L - (DL.grip - 15) ** 2) + 1 - DL.wristAbove; // độ cao thanh khi đứng
  const zLock = 12.5; // trước đùi khi đứng
  const kneeY = knee0.y;
  const frame = (t: number) => {
    const u = phased(t, 0.38, 0.5, 0.88);
    const a = steep(Math.min(1, u / 0.7)); // chân duỗi trước
    const b = steep(Math.max(0, (u - 0.15) / 0.85)); // thân dựng sau
    legsAt(start.dy * (1 - a), start.dz * (1 - a), start.pitch * (1 - b), t === 0 ? start.seed : undefined);
    const y = DL.barY + (lockY - DL.barY) * u;
    const z = y < kneeY ? zBar : zBar + (zLock - zBar) * Math.min(1, (y - kneeY) / Math.max(lockY - kneeY, 1));
    for (const [side, sx] of SIDES) {
      const S = rig.pos(arms[side].arm.name);
      reach(rig, arms[side], new THREE.Vector3(sx * DL.grip, y + DL.wristAbove, z), S.clone().add(new THREE.Vector3(sx * 8, -arms[side].l1, -8)));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const blockH = DL.barY - DL.plateR; // khối đỡ cao 17,5 cm dưới bánh tạ
    const blocks = [-80, 80].map((x) =>
      box("deadlift_block", 12, blockH, 34, new THREE.Vector3(x, blockH / 2, zBar), MAT.wood()),
    );
    blocks.forEach((b) => rig.root.add(b));
    prop = barInHands(rig, blocks);
  }
  return { clip: record(rig, "deadlift", 2.6, frame), prop };
};

/** Lưới nhân vật lớn nhất và danh sách đỉnh có xương chi phối chính thỏa `test` (đo một lần khi dựng). */
function bodyVertices(root: THREE.Object3D, test: (bone: string) => boolean): { mesh: THREE.SkinnedMesh; idx: number[] } {
  let body: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && (!body || m.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = m;
  });
  if (!body) throw new Error("Không có lưới nhân vật");
  const mesh: THREE.SkinnedMesh = body;
  const si = mesh.geometry.attributes.skinIndex;
  const sw = mesh.geometry.attributes.skinWeight;
  const idx: number[] = [];
  for (let i = 0; i < si.count; i++) {
    let w = 0;
    let bi = -1;
    for (let k = 0; k < 4; k++) {
      if (sw.getComponent(i, k) > w) {
        w = sw.getComponent(i, k);
        bi = si.getComponent(i, k);
      }
    }
    if (bi >= 0 && test(mesh.skeleton.bones[bi].name)) idx.push(i);
  }
  return { mesh, idx };
}

/** Hướng bàn tay tuyệt đối: ngón tay chĩa `fingersTo`, lòng bàn tay hướng `palmTo` (đo trục trên chính xương bàn tay). */
function orientHand(rig: ProceduralRig, side: Side, fingersTo: THREE.Vector3, palmTo: THREE.Vector3): void {
  const hand = rig.bone(`mixamorig${side}Hand`);
  const qh = hand.getWorldQuaternion(new THREE.Quaternion());
  const inv = qh.clone().invert();
  const wrist = rig.pos(hand.name);
  const f = rig.pos(`mixamorig${side}HandMiddle1`).sub(wrist).applyQuaternion(inv).normalize(); // trục ngón (cục bộ)
  const across = rig.pos(`mixamorig${side}HandIndex1`).sub(rig.pos(`mixamorig${side}HandPinky1`)).applyQuaternion(inv);
  let n = new THREE.Vector3().crossVectors(f, across).normalize(); // pháp tuyến lòng bàn tay (cục bộ), dấu kiểm dưới
  // lòng bàn tay là phía ngón cái gập vào: chọn dấu sao cho pháp tuyến hướng về đầu ngón cái
  const thumb = rig.pos(`mixamorig${side}HandThumb2`).sub(wrist).applyQuaternion(inv);
  if (n.dot(thumb) < 0) n = n.negate();
  const nOrtho = n.sub(f.clone().multiplyScalar(n.dot(f))).normalize();
  const local = new THREE.Matrix4().makeBasis(f, nOrtho, new THREE.Vector3().crossVectors(f, nOrtho));
  const fw = fingersTo.clone().normalize();
  const pw = palmTo.clone().sub(fw.clone().multiplyScalar(palmTo.dot(fw))).normalize();
  const world = new THREE.Matrix4().makeBasis(fw, pw, new THREE.Vector3().crossVectors(fw, pw));
  const qWorld = new THREE.Quaternion().setFromRotationMatrix(world.multiply(local.transpose()));
  const pq = hand.parent!.getWorldQuaternion(new THREE.Quaternion());
  hand.quaternion.copy(pq.invert().multiply(qWorld));
  hand.updateMatrixWorld(true);
}

// ── Đợt 3 + 4: bò, ngồi máy, treo/chống, burpee ─────────────────────────────

/** Đỉnh da của các xương thỏa `test` (chọn một lần), đo nhanh trên tư thế hiện tại (CPU skinning chỉ các đỉnh đó). */
class SkinProbe {
  private readonly mesh: THREE.SkinnedMesh;
  private readonly idx: number[];
  private readonly v = new THREE.Vector3();
  constructor(root: THREE.Object3D, test: (bone: string) => boolean) {
    const b = bodyVertices(root, test);
    this.mesh = b.mesh;
    this.idx = b.idx;
  }
  /** min của dot(p, dir) trên các đỉnh (dir = (0,1,0) → da thấp nhất). */
  min(dir: THREE.Vector3 = new THREE.Vector3(0, 1, 0)): number {
    this.mesh.updateMatrixWorld(true);
    let m = Infinity;
    for (const i of this.idx) m = Math.min(m, this.mesh.getVertexPosition(i, this.v).applyMatrix4(this.mesh.matrixWorld).dot(dir));
    return m;
  }
  max(dir: THREE.Vector3): number {
    return -this.min(dir.clone().negate());
  }
  /** Vị trí thế giới của các đỉnh ở tư thế hiện tại. */
  points(): THREE.Vector3[] {
    this.mesh.updateMatrixWorld(true);
    return this.idx.map((i) => this.mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(this.mesh.matrixWorld));
  }
  /** max dot(p, dir) chỉ trên các đỉnh cách `center` không quá `radius`. */
  maxNear(dir: THREE.Vector3, center: THREE.Vector3, radius: number): number {
    this.mesh.updateMatrixWorld(true);
    let m = -Infinity;
    for (const i of this.idx) {
      const p = this.mesh.getVertexPosition(i, this.v).applyMatrix4(this.mesh.matrixWorld);
      if (p.distanceTo(center) <= radius) m = Math.max(m, p.dot(dir));
    }
    return m;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const sideRe = (side: Side, part: string) => new RegExp(`mixamorig${side}${part}`);

function kettlebellMesh(r: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "prop_kettlebell";
  const metal = MAT.metal();
  const body = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 14), metal);
  body.name = "kettlebell_bell";
  g.add(body);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(r * 0.6, r * 0.13, 8, 24), metal);
  handle.name = "kettlebell_handle";
  handle.position.y = r * 1.05;
  g.add(handle);
  return g;
}

/** Thanh ngang (xà, thanh kéo) theo trục X, tâm tại `at`. */
function bar(name: string, length: number, r: number, at: THREE.Vector3, axis: "x" | "z" = "x"): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, length, 14), MAT.metal());
  m.name = name;
  if (axis === "x") m.rotation.z = Math.PI / 2;
  else m.rotation.x = Math.PI / 2;
  m.position.copy(at);
  return m;
}

/** Đặt bàn tay úp xuống mặt tựa (độ cao `surfaceY`): IK cổ tay + hướng bàn tay tuyệt đối, hiệu chỉnh theo da lòng bàn tay. */
class PalmDown {
  readonly target: Record<Side, THREE.Vector3>;
  private readonly probes: Record<Side, SkinProbe>;
  constructor(
    private readonly rig: ProceduralRig,
    private readonly arms: Record<Side, ArmBones>,
    target: Record<Side, THREE.Vector3>,
    private readonly sides: readonly Side[],
    surfaceY: number,
  ) {
    this.target = target;
    this.probes = { Left: new SkinProbe(rig.root, (n) => /^mixamorigLeftHand/.test(n)), Right: new SkinProbe(rig.root, (n) => /^mixamorigRightHand/.test(n)) };
    this.place();
    for (const sd of sides) this.target[sd].y += surfaceY + 0.2 - this.probes[sd].min();
    this.place();
  }
  place(): void {
    for (const sd of this.sides) {
      const sx = sd === "Left" ? 1 : -1;
      const S = this.rig.pos(this.arms[sd].arm.name);
      reach(this.rig, this.arms[sd], this.target[sd], S.clone().add(new THREE.Vector3(sx * 6, 0, -12)));
      orientHand(this.rig, sd, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
    }
  }
}

/** Tư thế bò: thân ngang (pitch 90), đùi dựng đứng, cẳng chân + mu bàn chân nằm trên mặt tựa (độ cao surfaceY, da ~0,2). */
function quadrupedPose(rig: ProceduralRig, surfaceY: number, legs: readonly ("L" | "R")[] = ["L", "R"]): Pose {
  const pose: Pose = { pitch: 90, offset: new THREE.Vector3(), angles: {} };
  for (const s of legs) Object.assign(pose.angles, { [LEG[s].up]: -90, [LEG[s].knee]: 90, [LEG[s].foot]: 75 });
  rig.apply(pose);
  const re = legs.map((s) => (s === "L" ? "Left" : "Right")).join("|");
  const shin = new SkinProbe(rig.root, (n) => new RegExp(`mixamorig(${re})(Leg|Foot|Toe)`).test(n) && !/UpLeg/.test(n));
  pose.offset.y += surfaceY + 0.2 - shin.min();
  rig.apply(pose);
  return pose;
}

/** Chống đẩy chống gối (id wall_pushup): gối chạm sàn, cẳng chân nhấc (gối gập ~90°), hai bàn chân bắt chéo; thân thẳng
 *  từ gối tới đầu, xoay quanh trục gối (khớp gối cố định). Bàn tay úp sàn cố định (rộng hơn vai, hơi trước vai, ngón chĩa
 *  trước); đầu chu kỳ tay gần duỗi thẳng, hạ tới khi da ngực cách sàn KP.chestGap, khuỷu chếch ra sau ~45°. */
const KP = { kneeSkin: 0.2, handOut: 5, handFwd: 4, reach: 0.995, chestGap: 4, footPlantar: 25, ankleCross: 4 };
const KP_KNEE = { L: 100, R: 80 } as const; // gối trái gập nhiều hơn → bàn chân trái nằm trên bàn chân phải
const wallPushup: Builder = (rig) => {
  const arms = armBones(rig);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const kneeSkin = new SkinProbe(rig.root, (n) => /(Left|Right)(Up)?Leg$/.test(n));
  const chest = new SkinProbe(rig.root, (n) => /Spine|Neck|Head/.test(n));
  const twist = { L: 0, R: 0 };
  let knee: Record<"L" | "R", THREE.Vector3> | null = null; // hai khớp gối cố định trong cả chu kỳ
  const P_REF = 70;
  const hips = rig.bone(BONE.hips);
  // Xoay cả người quanh ĐƯỜNG NỐI HAI GỐI (không phải trục X thế giới: khung chậu gốc lệch ~1 cm giữa hai hông) →
  // cả hai khớp gối đứng yên tuyệt đối; tư thế chân dựng ở góc thân P_REF rồi xoay cứng theo thân.
  const set = (pitch: number) => {
    pose.pitch = P_REF;
    pose.offset.set(0, 0, 0);
    pose.angles = {};
    for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].knee]: KP_KNEE[s], [LEG[s].foot]: KP.footPlantar });
    rig.apply(pose);
    // bắt chéo: xoay đùi quanh trục của chính nó (gối đứng yên, cẳng chân quét vào giữa)
    for (const s of ["L", "R"] as const) rig.rotateAxis(LEG[s].up, rig.pos(LEG[s].knee).sub(rig.pos(LEG[s].up)), twist[s]);
    if (!knee) knee = { L: rig.pos(BONE.lLeg), R: rig.pos(BONE.rLeg) };
    rig.rotateAxis(BONE.hips, rig.pos(BONE.lLeg).sub(rig.pos(BONE.rLeg)), pitch - P_REF);
    const w = hips.getWorldPosition(new THREE.Vector3()).add(knee.L.clone().sub(rig.pos(BONE.lLeg)));
    hips.position.copy(hips.parent!.worldToLocal(w));
    hips.updateMatrixWorld(true);
  };
  set(P_REF);
  // góc xoay bắt chéo: cổ chân trái sang bên phải KP.ankleCross cm, cổ chân phải sang trái (ở thân 70°)
  for (const [s, sx] of [["L", 1], ["R", -1]] as const) {
    let a = 0;
    let b = -sx * 70;
    for (let i = 0; i < 30; i++) {
      twist[s] = (a + b) / 2;
      set(70);
      if (sx * rig.pos(LEG[s].foot).x > -KP.ankleCross) a = twist[s];
      else b = twist[s];
    }
  }
  // Độ cao khớp gối: da gối thấp nhất = KP.kneeSkin ở mọi góc thân dùng tới (lấy trường hợp thấp nhất)
  set(70);
  let low = Infinity;
  for (const p of [50, 60, 70, 80, 88]) {
    set(p);
    low = Math.min(low, kneeSkin.min());
  }
  knee!.L.y += KP.kneeSkin - low;
  knee!.R.y += KP.kneeSkin - low;
  // Tư thế đầu: góc thân P0 sao cho vai cách điểm đặt cổ tay = KP.reach × chiều dài tay
  let wristY = 5; // độ cao cổ tay khi lòng bàn tay úp sát sàn (đo lại bằng PalmDown bên dưới)
  const handAt = (sd: Side, sx: number) => {
    const S = rig.pos(arms[sd].arm.name);
    return new THREE.Vector3(S.x + sx * KP.handOut, wristY, S.z + KP.handFwd);
  };
  const topPitch = () => {
    let a = 40;
    let b = 89;
    for (let i = 0; i < 30; i++) {
      const m = (a + b) / 2;
      set(m);
      const far = Math.max(
        rig.pos(arms.Left.arm.name).distanceTo(handAt("Left", 1)) / (arms.Left.l1 + arms.Left.l2),
        rig.pos(arms.Right.arm.name).distanceTo(handAt("Right", -1)) / (arms.Right.l1 + arms.Right.l2),
      );
      if (far > KP.reach) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  let P0 = topPitch();
  set(P0);
  const tg = {} as Record<Side, THREE.Vector3>;
  for (const [sd, sx] of SIDES) tg[sd] = handAt(sd, sx);
  const palms = new PalmDown(rig, arms, tg, ["Left", "Right"], 0);
  wristY = tg.Left.y; // PalmDown đã chỉnh độ cao theo da lòng bàn tay → tính lại góc đầu cho tay gần duỗi thẳng
  P0 = topPitch();
  set(P0);
  for (const [sd, sx] of SIDES) {
    // mỗi tay: dời điểm chống theo z để vai → cổ tay đúng KP.reach × chiều dài tay (cả hai tay cùng gần duỗi thẳng)
    const S = rig.pos(arms[sd].arm.name);
    const h = handAt(sd, sx);
    const r = (arms[sd].l1 + arms[sd].l2) * KP.reach;
    const dz2 = r * r - (h.x - S.x) ** 2 - (h.y - S.y) ** 2;
    if (dz2 > 0) h.z = S.z + Math.sqrt(dz2);
    tg[sd].copy(h);
  }
  const place = () => {
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], palms.target[sd], S.clone().add(new THREE.Vector3(sx * 10, 7, -10)));
      orientHand(rig, sd, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
    }
  };
  // Điểm thấp: góc thân P1 sao cho da ngực/đầu cách sàn KP.chestGap
  let lo = P0;
  let hi = 92;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    set(m);
    if (chest.min() > KP.chestGap) lo = m;
    else hi = m;
  }
  const P1 = lo;
  const frame = (t: number) => {
    set(P0 + (P1 - P0) * phased(t, 0.36, 0.5, 0.86));
    place();
  };
  return { clip: record(rig, "wall_pushup", 2.2, frame), prop: null };
};

/** Mèo – bò: tay và gối cố định; cột sống cong lên (mèo, cúi đầu) rồi võng xuống (bò, ngẩng đầu). */
const catCow: Builder = (rig) => {
  const arms = armBones(rig);
  const pose = quadrupedPose(rig, 0);
  const tg = {} as Record<Side, THREE.Vector3>;
  for (const [sd, sx] of SIDES) tg[sd] = rig.pos(arms[sd].arm.name).add(new THREE.Vector3(sx * 3, 0, 3)).setY(6);
  const palms = new PalmDown(rig, arms, tg, ["Left", "Right"], 0);
  const base = { ...pose.angles };
  const frame = (t: number) => {
    const cat = t < 0.5 ? phased(t * 2, 0.36, 0.62, 0.96) : 0;
    const cow = t >= 0.5 ? phased((t - 0.5) * 2, 0.36, 0.62, 0.96) : 0;
    const v = cat - cow;
    pose.angles = { ...base, [BONE.spine]: 10 * v, [BONE.spine1]: 10 * v, [BONE.spine2]: 8 * v, [BONE.neck]: 12 * v };
    rig.apply(pose);
    palms.place();
  };
  return { clip: record(rig, "cat_cow", 3.2, frame), prop: null };
};

/** Bird-dog: bò; luân phiên duỗi tay trái + chân phải ngang thân, rồi tay phải + chân trái; tay/gối trụ cố định. */
const birdDog: Builder = (rig) => {
  const arms = armBones(rig);
  const pose = quadrupedPose(rig, 0);
  const tg = {} as Record<Side, THREE.Vector3>;
  for (const [sd, sx] of SIDES) tg[sd] = rig.pos(arms[sd].arm.name).add(new THREE.Vector3(sx * 3, 0, 3)).setY(6);
  const palms = new PalmDown(rig, arms, tg, ["Left", "Right"], 0);
  const base = { ...pose.angles };
  const win = (t: number, a: number, b: number) => (t <= a || t >= b ? 0 : phased((t - a) / (b - a), 0.36, 0.56, 0.9));
  const frame = (t: number) => {
    const uA = win(t, 0.02, 0.48); // tay trái + chân phải
    const uB = win(t, 0.52, 0.98); // tay phải + chân trái
    pose.angles = {
      ...base,
      [LEG.R.up]: -90 + 88 * uA,
      [LEG.R.knee]: 90 - 88 * uA,
      [LEG.L.up]: -90 + 88 * uB,
      [LEG.L.knee]: 90 - 88 * uB,
    };
    rig.apply(pose);
    for (const [sd, sx] of SIDES) {
      const u = sd === "Left" ? uA : uB;
      const S = rig.pos(arms[sd].arm.name);
      const L = (arms[sd].l1 + arms[sd].l2) * 0.95;
      const fwd = S.clone().add(new THREE.Vector3(sx * 6, 0, L));
      reach(rig, arms[sd], lerpV(palms.target[sd], fwd, u), S.clone().add(new THREE.Vector3(sx * 6, -4 * (1 - u), -12 + 12 * u)));
      orientHand(rig, sd, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)); // ngón chĩa trước: không cắm xuống sàn khi nhấc
    }
  };
  return { clip: record(rig, "bird_dog", 3.4, frame), prop: null };
};

/** Kéo tạ đơn một tay: gối trái và tay trái chống ghế băng, chân phải đứng sàn; tay phải kéo tạ từ dưới lên sát hông. */
const dbRowSupported: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const feet = standingFeet(rig);
  const top = BENCH.top;
  const pose = quadrupedPose(rig, top, ["L"]);
  // chân phải xuống sàn, lùi ra sau-ngoài (tránh tạ)
  const hipR = rig.pos(LEG.R.up);
  const ankleR = new THREE.Vector3(feet.R.ankle.x - 8, feet.R.ankle.y, hipR.z - 28);
  pose.angles[LEG.R.up] = -95;
  pose.angles[LEG.R.knee] = 10;
  plantFoot(rig, pose, "R", ankleR, feet.R.ballY, [-140, 10]);
  // ngón chân phải nằm phẳng trên sàn (đầu ngón ở độ cao mũi bàn chân)
  const tipY0 = feet.R.ballY;
  solve(rig, pose, [{ bone: BONE.rToe, min: -60, max: 60 }], () => [rig.pos(BONE.rToeEnd).y - tipY0]);
  const SL = rig.pos(arms.Left.arm.name);
  const tg = { Left: SL.clone().add(new THREE.Vector3(3, 0, 3)).setY(top + 6), Right: new THREE.Vector3() };
  const palms = new PalmDown(rig, arms, tg, ["Left"], top);
  const a = arms.Right;
  const SR = rig.pos(a.arm.name);
  const down = SR.clone().add(new THREE.Vector3(-2, -(a.l1 + a.l2) * 0.9, 6));
  const up = SR.clone().add(new THREE.Vector3(-4, -24, -10));
  const frame = (t: number) => {
    const u = phased(t, 0.34, 0.47, 0.85);
    rig.apply(pose);
    palms.place();
    reach(rig, a, lerpV(down, up, u), SR.clone().add(new THREE.Vector3(-8, 10 * u, -25)));
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const kneeZ = rig.pos(LEG.L.knee).z;
    const handZ = palms.target.Left.z;
    const z0 = Math.min(kneeZ, handZ) - 22;
    const z1 = Math.max(kneeZ, handZ) + 18;
    const g = new THREE.Group();
    g.name = "prop_bench";
    g.add(box("bench_pad", 34, BENCH.thickness, z1 - z0, new THREE.Vector3(16, top - BENCH.thickness / 2, (z0 + z1) / 2), MAT.wood()));
    const legH = top - BENCH.thickness;
    for (const z of [z0 + 8, z1 - 8]) g.add(box("bench_leg", 26, legH, 5, new THREE.Vector3(16, legH / 2, z), MAT.metal()));
    rig.root.add(g);
    const d = dumbbell("dumbbell_R");
    attachAt(rig.bone("mixamorigRightHand"), d, palm(rig, "Right"), new THREE.Vector3(0, 0, 1));
    prop = propBundle(rig.root, [g, d]);
  }
  return { clip: record(rig, "db_row_supported", 2.2, frame), prop };
};

/** Vung tạ ấm: gập hông (bàn chân cố định), tạ vung ra sau giữa hai chân rồi bật hông, tay thẳng đưa tạ lên ngang ngực. */
const kbSwing: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const feet = standingFeet(rig);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const legs = () => {
    plantFoot(rig, pose, "L", feet.L.ankle, feet.L.ballY, [-110, 30]);
    plantFoot(rig, pose, "R", feet.R.ankle, feet.R.ballY, [-110, 30]);
  };
  const topDir = new THREE.Vector3(0, -0.15, 1).normalize(); // tay ngang ngực
  const botDir = new THREE.Vector3(0, -1, -0.12).normalize(); // tay xuống giữa hai chân (thân gập nên tạ ra sau)
  const frame = (t: number) => {
    const u = phased(t, 0.36, 0.48, 0.84); // 1 = tạ ra sau (gập hông)
    pose.pitch = 48 * u;
    pose.offset.set(0, -8 * u, -12 * u);
    legs();
    const dir = topDir.clone().lerp(botDir, u).normalize();
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      const L = (arms[sd].l1 + arms[sd].l2) * 0.96;
      const H = S.clone().addScaledVector(dir, L);
      H.x = sx * 7; // hai tay cách nhau vừa quai tạ, cánh tay không ép vào ngực
      reach(rig, arms[sd], H, S.clone().add(new THREE.Vector3(sx * 12, 0, 0)));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const mid = palm(rig, "Left").add(palm(rig, "Right")).multiplyScalar(0.5);
    const kb = kettlebellMesh(7);
    // tạ thẳng hàng với tay (lực ly tâm): thân tạ nằm tiếp theo hướng tay, quai trong lòng bàn tay
    attachAt(rig.bone("mixamorigLeftHand"), kb, mid.clone().addScaledVector(topDir, 9), topDir.clone().negate());
    prop = propBundle(rig.root, [kb]);
  }
  return { clip: record(rig, "kb_swing", 1.8, frame), prop };
};

/** Ngồi: đặt da mông/đùi (Hips, UpLeg) lên mặt ghế cao seatTop (da ~0,1). */
function seatOn(rig: ProceduralRig, pose: Pose, seatTop: number): SkinProbe {
  const probe = new SkinProbe(rig.root, (n) => /mixamorig(Hips|LeftUpLeg|RightUpLeg)$/.test(n));
  rig.apply(pose);
  pose.offset.y += seatTop + 0.1 - probe.min();
  rig.apply(pose);
  return probe;
}

/** Ghế (mặt ngồi + chân) và tựa lưng đứng. */
function seatBox(z0: number, z1: number, top: number, backZ?: number, backTop?: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "prop_seat";
  g.add(box("seat_pad", 44, 8, z1 - z0, new THREE.Vector3(0, top - 4, (z0 + z1) / 2), MAT.wood()));
  g.add(box("seat_post", 10, top - 8, 10, new THREE.Vector3(0, (top - 8) / 2, (z0 + z1) / 2), MAT.metal()));
  if (backZ !== undefined && backTop !== undefined) {
    g.add(box("seat_back", 44, backTop - top, 6, new THREE.Vector3(0, (top + backTop) / 2, backZ - 3), MAT.wood()));
  }
  return g;
}

/** Cuốn đùi sau ngồi máy: đùi ngang trên ghế dưới con lăn giữ đùi, thân ngả 23° (tựa lưng 17°; hông gập bớt đúng 23° →
 *  hướng đùi trong không gian không đổi), con lăn sau cổ chân; gối gập 10°→90° (tham số). */
const LC = { seat: 52, recline: 23, backTilt: 17 }; // thân ngả hơn tấm tựa một chút: lưng cong áp đều cả mông lẫn lưng trên
const seatedLegCurl: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const SEAT = LC.seat;
  const hip = -90 + LC.recline;
  const pose: Pose = { pitch: -LC.recline, offset: new THREE.Vector3(), angles: { [LEG.L.up]: hip, [LEG.R.up]: hip, [LEG.L.knee]: 10, [LEG.R.knee]: 10 } };
  seatOn(rig, pose, SEAT);
  const hips = rig.pos(BONE.hips);
  const handles = {
    Left: new THREE.Vector3(31, SEAT + 14, hips.z + 4),
    Right: new THREE.Vector3(-31, SEAT + 14, hips.z + 4),
  } as Record<Side, THREE.Vector3>;
  const placeArms = () => {
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], handles[sd], S.clone().add(new THREE.Vector3(sx * 12, -10, -15)));
      orientHand(rig, sd, new THREE.Vector3(0, 0, 1), new THREE.Vector3(-sx, 0, 0)); // nắm tay cầm, ngón chĩa trước
    }
  };
  const frame = (t: number) => {
    const u = phased(t, 0.36, 0.48, 0.86);
    pose.angles[LEG.L.knee] = 10 + 80 * u;
    pose.angles[LEG.R.knee] = 10 + 80 * u;
    rig.apply(pose);
    placeArms();
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const m = legCurlMachine(rig);
    prop = propBundle(rig.root, [m.g], m.update);
  }
  return { clip: record(rig, "seated_leg_curl", 2.2, frame), prop };
};

/** Máy cuốn đùi sau ngồi (hình khối, hệ local của rig.root, cm; dựng ở khung 0 — chân duỗi): đế chữ X + trụ ghế, ghế
 *  đệm + tựa lưng ngả LC.backTilt, tay nắm chữ L hai bên; tháp tạ lệch trái phía trước chân (hộp đen, nắp bạc, khối đen);
 *  con lăn giữ đùi cố định (cần từ tháp xuống); cần đòn quay quanh trục ĐỒNG TRỤC KHỚP GỐI (ngoài chân, gắn tháp qua hộp
 *  trục) mang con lăn sau cổ chân; bánh cam đen tại trục quay theo cần; dây thép cam → ròng rọc đỉnh tháp → chồng tạ
 *  (khối trên nâng = bán kính cam × góc quay). */
function legCurlMachine(rig: ProceduralRig): { g: THREE.Group; update: () => void } {
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.5, metalness: 0.5 }); // khung đen/xám đậm
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xb9bfc7, roughness: 0.35, metalness: 0.7 }); // xám bạc
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.7 }); // đệm đen
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.6, metalness: 0.2 }); // tháp, khối tạ
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x8d939b, roughness: 0.3, metalness: 0.8 });
  const g = new THREE.Group();
  g.name = "prop_legcurl";
  const X = new THREE.Vector3(1, 0, 0);
  const L = (v: THREE.Vector3) => rig.root.worldToLocal(v);
  const rod = (name: string, r: number, a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material = frameMat) => {
    const sg = new Segment(new THREE.CylinderGeometry(r, r, 1, 14), mat, name);
    sg.set(a, b);
    g.add(sg.mesh);
    return sg;
  };
  const SEAT = LC.seat;
  const back = new SkinProbe(rig.root, (n) => /mixamorig(Hips|Spine1|Spine2)$/.test(n));
  const thigh = new SkinProbe(rig.root, (n) => /UpLeg$/.test(n));
  const knee0 = L(rig.pos(LEG.L.knee));
  const kneeZ = knee0.z;
  const hipsP = L(rig.pos(BONE.hips));
  // ── Ghế: tựa lưng nghiêng LC.backTilt (pháp tuyến ra trước – lên), mặt tựa ở da lưng sau cùng − 0,1
  const rec = THREE.MathUtils.degToRad(LC.backTilt);
  const nBk = new THREE.Vector3(0, Math.sin(rec), Math.cos(rec));
  const uBk = new THREE.Vector3(0, Math.cos(rec), -Math.sin(rec));
  const backD = back.min(nBk) - 0.1;
  const seatZ0 = (backD - SEAT * nBk.y) / nBk.z - 1; // mép sau mặt ghế gặp mặt tựa
  const seatZ1 = kneeZ - 16;
  g.add(box("legcurl_seat_pad", 44, 8, seatZ1 - seatZ0, new THREE.Vector3(0, SEAT - 4, (seatZ0 + seatZ1) / 2), padMat));
  g.add(box("legcurl_seat_frame", 30, 4, seatZ1 - seatZ0 - 4, new THREE.Vector3(0, SEAT - 10, (seatZ0 + seatZ1) / 2), frameMat));
  const backBase = new THREE.Vector3(0, SEAT, (backD - SEAT * nBk.y) / nBk.z); // giao mặt tựa với mặt ghế
  const backLen = 64;
  for (const [name, w, thick, n, mat] of [
    ["legcurl_back_pad", 42, 7, -3.5, padMat],
    ["legcurl_back_frame", 16, 4, -9, frameMat],
  ] as const) {
    const b = box(name, w, backLen, thick, backBase.clone().addScaledVector(uBk, backLen / 2 + 2).addScaledVector(nBk, n), mat);
    b.rotation.x = -rec;
    g.add(b);
  }
  const seatC = new THREE.Vector3(0, 0, (seatZ0 + seatZ1) / 2);
  rod("legcurl_seat_post", 4, seatC.clone().setY(4), seatC.clone().setY(SEAT - 12));
  // cột đứng sau tựa lưng (từ sàn lên giữa khung tựa): nằm sau lưng, không đi qua chỗ ngồi
  const backMid = backBase.clone().addScaledVector(uBk, backLen * 0.5).addScaledVector(nBk, -11);
  rod("legcurl_back_strut", 2.5, backMid.clone().setY(4), backMid);
  rod("legcurl_back_foot", 2.5, backMid.clone().setY(2.5), seatC.clone().setY(2.5));
  // ── Đế chữ X: hai thanh chéo sát sàn cắt nhau dưới trụ ghế, thanh nối sang tháp
  const XB = 40;
  for (const sx of [1, -1]) rod("legcurl_base_x", 2.5, new THREE.Vector3(-sx * XB, 2.5, seatC.z - XB), new THREE.Vector3(sx * XB, 2.5, seatC.z + XB));
  // ── Tay nắm chữ L hai bên mặt ghế (ngang hông): tay cầm đứng ngay phía trong lòng bàn tay, chân ngang vào khung ghế
  // tay cầm đứng ngay phía trong da bàn tay (lòng bàn tay hướng vào trong, khe 0,3), chân chữ L vòng ra ngoài bàn tay
  // rồi xuống khung ghế (không đi qua đùi)
  for (const [sd, sx] of SIDES) {
    const pm = L(palm(rig, sd));
    const handPts = new SkinProbe(rig.root, (n) => new RegExp(`^mixamorig${sd}Hand`).test(n)).points().map(L);
    const inner = Math.min(...handPts.map((p) => sx * p.x)); // mép trong của bàn tay (theo |x|)
    const outer = Math.max(...handPts.map((p) => sx * p.x));
    const low = Math.min(...handPts.map((p) => p.y));
    const gx = sx * (inner - 1.5 - 0.3);
    const ox = sx * (outer + 3);
    // đáy tay cầm: thấp hơn bàn tay nhưng trên da đùi ngay dưới tay cầm (bán kính 1,8 + khe 0,5)
    const thighBelow = Math.max(
      -Infinity,
      ...thigh
        .points()
        .map(L)
        .filter((p) => Math.abs(p.x - gx) < 4 && Math.abs(p.z - pm.z) < 4)
        .map((p) => p.y),
    );
    const yLow = Math.max(low - 4, thighBelow + 2.3);
    rod("legcurl_handle", 1.5, new THREE.Vector3(gx, yLow, pm.z), new THREE.Vector3(gx, pm.y + 7, pm.z), padMat);
    rod("legcurl_handle_arm", 1.8, new THREE.Vector3(gx, yLow, pm.z), new THREE.Vector3(ox, yLow, pm.z));
    rod("legcurl_handle_post", 1.8, new THREE.Vector3(ox, yLow, pm.z), new THREE.Vector3(ox, SEAT - 10, pm.z));
    rod("legcurl_handle_arm", 1.8, new THREE.Vector3(ox, SEAT - 10, pm.z), new THREE.Vector3(0, SEAT - 10, pm.z));
  }
  // ── Tháp tạ lệch trái, phía trước chân
  const T = { x0: 40, x1: 66, z0: 62, z1: 102, h: 165 };
  const tx = (T.x0 + T.x1) / 2;
  const tz = (T.z0 + T.z1) / 2;
  g.add(box("legcurl_tower_outer", 3, T.h, T.z1 - T.z0, new THREE.Vector3(T.x1 - 1.5, T.h / 2, tz), blackMat));
  for (const z of [T.z0 + 1.5, T.z1 - 1.5]) g.add(box("legcurl_tower_wall", T.x1 - T.x0, T.h, 3, new THREE.Vector3(tx, T.h / 2, z), blackMat));
  g.add(box("legcurl_tower_cap", T.x1 - T.x0 + 4, 5, T.z1 - T.z0 + 4, new THREE.Vector3(tx, T.h + 2.5, tz), silverMat));
  g.add(box("legcurl_tower_base", T.x1 - T.x0 + 8, 4, T.z1 - T.z0 + 8, new THREE.Vector3(tx, 2, tz), frameMat));
  g.add(box("legcurl_base_link", T.x0 - XB + 4, 4, 6, new THREE.Vector3((T.x0 + XB) / 2, 2, seatC.z + XB), frameMat));
  rod("legcurl_base_link2", 2.5, new THREE.Vector3(XB, 2.5, seatC.z + XB), new THREE.Vector3(T.x0, 2.5, T.z0 + 4));
  const ST = { n: 14, ph: 4, gap: 0.6, lifted: 4 };
  const lift = new THREE.Group();
  lift.name = "legcurl_stack_moving";
  for (let i = 0; i < ST.n; i++) {
    const y = 6 + ST.ph / 2 + i * (ST.ph + ST.gap);
    (i >= ST.n - ST.lifted ? lift : g).add(box("legcurl_weight_plate", T.x1 - T.x0 - 8, ST.ph, T.z1 - T.z0 - 12, new THREE.Vector3(tx, y, tz), blackMat));
  }
  g.add(lift);
  const stackTop = 6 + ST.n * (ST.ph + ST.gap);
  // ── Con lăn giữ đùi (bạc, đứng yên): trục thấp nhất để mọi đỉnh da đùi trong tầm con lăn cách ≥ 0,3
  const TR = 5.5;
  const padZ = kneeZ - 9;
  const clr = TR + 0.3;
  let padY = -Infinity;
  for (const p0 of thigh.points()) {
    const p = L(p0);
    const dz = p.z - padZ;
    if (Math.abs(p.x) > 23 || Math.abs(dz) >= clr) continue;
    padY = Math.max(padY, p.y + Math.sqrt(clr * clr - dz * dz));
  }
  const thighRoller = new THREE.Mesh(new THREE.CylinderGeometry(TR, TR, 46, 22), silverMat);
  thighRoller.name = "legcurl_thigh_roller";
  thighRoller.rotation.z = Math.PI / 2;
  thighRoller.position.set(0, padY, padZ);
  g.add(thighRoller);
  rod("legcurl_thigh_axle", 1.6, new THREE.Vector3(23, padY, padZ), new THREE.Vector3(30, padY, padZ), silverMat);
  rod("legcurl_thigh_arm", 2.5, new THREE.Vector3(30, padY, padZ), new THREE.Vector3(T.x0, padY + 30, T.z0 + 6));
  // ── Trục quay đồng trục gối (ngoài chân trái), hộp trục nối tháp; bánh cam + cần đòn + con lăn cổ chân
  const PV = new THREE.Vector3(0, knee0.y, kneeZ);
  const LEVER_X = 35;
  const CAM = { x: 43, r: 14 };
  rod("legcurl_pivot_axle", 2, PV.clone().setX(LEVER_X - 2), PV.clone().setX(T.x0 + 2), silverMat);
  g.add(box("legcurl_pivot_housing", 6, 14, T.z0 - kneeZ + 4, new THREE.Vector3(T.x0 + 3, PV.y, (kneeZ + T.z0) / 2 + 2), frameMat));
  const cam = new THREE.Mesh(new THREE.CylinderGeometry(CAM.r, CAM.r, 3, 32), blackMat);
  cam.name = "legcurl_cam";
  const camSpin = new THREE.Group();
  camSpin.position.copy(PV.clone().setX(CAM.x));
  cam.rotation.z = Math.PI / 2; // trục theo X
  camSpin.add(cam);
  const camMark = box("legcurl_cam_mark", 3.4, 3, 8, new THREE.Vector3(0, CAM.r - 4, 0), silverMat); // vạch để thấy cam quay
  camSpin.add(camMark);
  g.add(camSpin);
  // con lăn cổ chân: sau cổ chân 4 cm về phía gối, cách da bắp chân 0,2 (như bản trước); đi theo cẳng chân trái
  const calf = new SkinProbe(rig.root, (n) => /mixamorig(Left|Right)Leg$/.test(n));
  const shinFrame = () => {
    const k = L(rig.pos(LEG.L.knee));
    const a = L(rig.pos(LEG.L.foot));
    const d = a.clone().sub(k).normalize();
    const n = X.clone().cross(d).normalize(); // phía bắp chân
    return { a, d, n };
  };
  const f0 = shinFrame();
  const at0 = f0.a.clone().addScaledVector(f0.d, -4);
  const calfR = calf.maxNear(f0.n, at0, 7) - at0.dot(f0.n); // hệ local = hệ thế giới lúc dựng
  const AR = 5;
  const ankleRoller = bar("legcurl_ankle_roller", 46, AR, new THREE.Vector3());
  g.add(ankleRoller);
  const lever = rod("legcurl_lever", 2.2, new THREE.Vector3(), new THREE.Vector3(1, 0, 0));
  const stub = rod("legcurl_roller_axle", 1.4, new THREE.Vector3(), new THREE.Vector3(1, 0, 0));
  // dây: đỉnh cam → ròng rọc đỉnh tháp → khối tạ trên cùng
  const pulley = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 2.5, 20), silverMat);
  pulley.name = "legcurl_pulley";
  pulley.rotation.z = Math.PI / 2;
  const PU = new THREE.Vector3(CAM.x, T.h - 8, T.z0 + 6);
  pulley.position.copy(PU);
  g.add(pulley);
  const camTop = PV.clone().setX(CAM.x).add(new THREE.Vector3(0, CAM.r, 0));
  rod("legcurl_cable_cam", 0.35, camTop, PU.clone().add(new THREE.Vector3(0, 0, -5)), cableMat);
  const cStack = rod("legcurl_cable_stack", 0.35, new THREE.Vector3(), new THREE.Vector3(0, 1, 0), cableMat);
  const angleOf = (r: THREE.Vector3) => Math.atan2(r.y - PV.y, r.z - PV.z);
  let ang0 = 0;
  const update = () => {
    rig.root.updateMatrixWorld(true);
    const { a, d, n } = shinFrame();
    const r = a.addScaledVector(d, -4).addScaledVector(n, calfR + AR + 0.2).setX(0);
    ankleRoller.position.copy(r);
    lever.set(PV.clone().setX(LEVER_X), r.clone().setX(LEVER_X));
    stub.set(r.clone().setX(23), r.clone().setX(LEVER_X));
    const th = angleOf(r);
    camSpin.rotation.x = th - ang0; // cam quay cùng cần (quanh trục X)
    const up = CAM.r * Math.abs(th - ang0);
    lift.position.y = up;
    cStack.set(PU.clone().add(new THREE.Vector3(9, 0, 0)), new THREE.Vector3(tx, stackTop + up, tz));
  };
  update();
  ang0 = angleOf(ankleRoller.position);
  update();
  rig.root.add(g);
  return { g, update };
}

/** Kéo cáp lưng rộng: ngồi, đùi dưới đệm gối, bàn chân trên sàn; thanh kéo từ trên đầu xuống trước ngực trên. */
const latPulldown: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const feet = standingFeet(rig);
  const SEAT = 47;
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: { [LEG.L.up]: -85, [LEG.R.up]: -85, [LEG.L.knee]: 85, [LEG.R.knee]: 85 } };
  for (let it = 0; it < 2; it++) {
    seatOn(rig, pose, SEAT);
    for (const s of ["L", "R"] as const) {
      const k = rig.pos(LEG[s].knee);
      plantFoot(rig, pose, s, new THREE.Vector3(feet[s].ankle.x, feet[s].ankle.y, k.z + 2), feet[s].ballY, [-110, -50]);
    }
  }
  const chest = new SkinProbe(rig.root, (n) => /mixamorig(Spine1|Spine2)$/.test(n));
  const face = new SkinProbe(rig.root, (n) => /mixamorigHead$/.test(n));
  const front = Math.max(chest.max(new THREE.Vector3(0, 0, 1)), face.max(new THREE.Vector3(0, 0, 1)));
  const GRIP = 33;
  const zBar = front + 4; // thanh luôn trước mặt / ngực
  const tg = {} as Record<Side, { top: THREE.Vector3; bottom: THREE.Vector3 }>;
  for (const [sd, sx] of SIDES) {
    const S = rig.pos(arms[sd].arm.name);
    const L = (arms[sd].l1 + arms[sd].l2) * 0.95;
    const dx = GRIP - Math.abs(S.x);
    const dz = zBar - S.z;
    tg[sd] = {
      top: new THREE.Vector3(sx * GRIP, S.y + Math.sqrt(Math.max(L * L - dx * dx - dz * dz, 1)), zBar),
      bottom: new THREE.Vector3(sx * GRIP, S.y + 2, zBar),
    };
  }
  const frame = (t: number) => {
    const u = phased(t, 0.34, 0.47, 0.86);
    rig.apply(pose);
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], lerpV(tg[sd].top, tg[sd].bottom, u), S.clone().add(new THREE.Vector3(sx * 30, -15, -5)));
      orientHand(rig, sd, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const m = latMachine(rig, SEAT);
    prop = propBundle(rig.root, [m.group], m.update);
  }
  return { clip: record(rig, "lat_pulldown", 2.2, frame), prop };
};

/** Máy lat pulldown (hình khối đơn giản): đế khung, hai cột + vòm, tay đòn mang ròng rọc trên đầu, dây cáp xuống giữa
 *  thanh kéo (hai đầu cong xuống), dây sau xuống bộ tạ khối đen sau cột (khối trên nâng ngược chiều thanh), ghế đệm đen
 *  hơi nghiêng xuống trước, hai đệm trụ giữ đùi gắn vào cột qua thanh giằng. Gọi ở khung 0 (tay duỗi, thanh cao nhất). */
const LAT = { colX: 30, colZ: 88, colTop: 210, col: 8, pulleyR: 6, stackZ: 106, padR: 5, seatTilt: 3, grip: 38 };
function latMachine(rig: ProceduralRig, seatTop: number): { group: THREE.Group; update: () => void } {
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xb9bfc7, roughness: 0.35, metalness: 0.7 }); // xám bạc
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.7 }); // đệm đen
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x26272b, roughness: 0.5, metalness: 0.3 }); // khối tạ
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.5 });
  const g = new THREE.Group();
  g.name = "prop_lat_machine";
  const back = new SkinProbe(rig.root, (n) => /mixamorig(Hips|Spine1)$/.test(n));
  const thigh = new SkinProbe(rig.root, (n) => /UpLeg$/.test(n));
  const kneeZ = rig.pos(LEG.L.knee).z;
  const hipsZ = rig.pos(BONE.hips).z;
  const seatZ0 = back.min(new THREE.Vector3(0, 0, 1)) - 2;
  const seatZ1 = kneeZ - 10;
  // Ghế: đệm đen nghiêng xuống phía trước quanh điểm dưới mông (mặt ghế tại đó = seatTop), cột ghế gắn đế
  const seat = new THREE.Group();
  seat.name = "lat_seat";
  seat.position.set(0, seatTop, hipsZ);
  seat.rotation.x = THREE.MathUtils.degToRad(LAT.seatTilt); // +X: phía trước (z+) đi xuống
  seat.add(box("lat_seat_pad", 44, 8, seatZ1 - seatZ0, new THREE.Vector3(0, -4, (seatZ0 + seatZ1) / 2 - hipsZ), padMat));
  g.add(seat);
  g.add(box("lat_seat_post", 8, seatTop - 12, 8, new THREE.Vector3(0, (seatTop - 12) / 2 + 4, hipsZ), frameMat));
  // Đế khung sát sàn: dầm dọc (giữa hai bàn chân) từ ghế tới cột, dầm ngang dưới cột và dưới bộ tạ
  const z0 = seatZ0 + 4;
  const z1 = LAT.stackZ + 14;
  g.add(box("lat_base_long", 10, 4, z1 - z0, new THREE.Vector3(0, 2, (z0 + z1) / 2), frameMat));
  g.add(box("lat_base_cross", 2 * LAT.colX + 24, 4, 12, new THREE.Vector3(0, 2, LAT.colZ), frameMat));
  g.add(box("lat_base_rear", 44, 4, 26, new THREE.Vector3(0, 2, LAT.stackZ), frameMat));
  g.add(box("lat_base_seat", 30, 4, 10, new THREE.Vector3(0, 2, hipsZ), frameMat));
  // Hai cột + vòm nối đỉnh
  for (const sx of [1, -1]) g.add(box(sx > 0 ? "lat_column_L" : "lat_column_R", LAT.col, LAT.colTop, LAT.col, new THREE.Vector3(sx * LAT.colX, LAT.colTop / 2, LAT.colZ), frameMat));
  const arch = new THREE.Mesh(new THREE.TorusGeometry(LAT.colX, LAT.col / 2, 10, 32, Math.PI), frameMat);
  arch.name = "lat_arch";
  arch.position.set(0, LAT.colTop, LAT.colZ);
  arch.scale.set(1, 0.5, 1);
  g.add(arch);
  const apexY = LAT.colTop + LAT.colX * 0.5;
  // Ròng rọc trên đầu: ngay trên và hơi trước thanh kéo (thanh ở trước mặt) → dây thẳng đứng, không qua đầu
  const bar0 = palm(rig, "Left").add(palm(rig, "Right")).multiplyScalar(0.5);
  const pulleyY = LAT.colTop - 4;
  const pulleyZ = bar0.z + 2;
  const beam = new Segment(new THREE.CylinderGeometry(2.6, 2.6, 1, 10), frameMat, "lat_beam");
  beam.set(new THREE.Vector3(0, apexY, LAT.colZ), new THREE.Vector3(0, pulleyY + LAT.pulleyR + 5, pulleyZ - 4));
  g.add(beam.mesh);
  const hanger = box("lat_pulley_hanger", 4, 7, 4, new THREE.Vector3(0, pulleyY + LAT.pulleyR + 2.5, pulleyZ), frameMat);
  g.add(hanger);
  const wheel = (name: string, at: THREE.Vector3) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(LAT.pulleyR, LAT.pulleyR, 3, 20), plateMat);
    w.name = name;
    w.rotation.z = Math.PI / 2; // trục bánh xe theo X, bánh nằm trong mặt phẳng YZ
    w.position.copy(at);
    g.add(w);
  };
  wheel("lat_pulley", new THREE.Vector3(0, pulleyY, pulleyZ));
  // Bộ tạ sau cột: thanh dẫn, khối đen xếp chồng; 3 khối trên nâng lên đúng quãng thanh kéo đi xuống
  const stackPulley = new THREE.Vector3(0, apexY - 6, LAT.stackZ);
  const rearBeam = new Segment(new THREE.CylinderGeometry(2.2, 2.2, 1, 10), frameMat, "lat_rear_beam");
  rearBeam.set(new THREE.Vector3(0, apexY, LAT.colZ), stackPulley.clone().add(new THREE.Vector3(0, LAT.pulleyR + 2, 0)));
  g.add(rearBeam.mesh);
  wheel("lat_stack_pulley", stackPulley);
  for (const sx of [1, -1]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, apexY - 14, 8), frameMat);
    rod.name = "lat_guide_rod";
    rod.position.set(sx * 11, (apexY - 14) / 2 + 4, LAT.stackZ);
    g.add(rod);
  }
  const PLATE = { n: 12, h: 4, gap: 0.6, w: 30, d: 16, lifted: 3 };
  const lift = new THREE.Group();
  lift.name = "lat_stack_moving";
  for (let i = 0; i < PLATE.n; i++) {
    const y = 4 + PLATE.h / 2 + i * (PLATE.h + PLATE.gap);
    const pl = box("lat_weight_plate", PLATE.w, PLATE.h, PLATE.d, new THREE.Vector3(0, y, LAT.stackZ), plateMat);
    (i >= PLATE.n - PLATE.lifted ? lift : g).add(pl);
  }
  g.add(lift);
  const stackTopY = 4 + PLATE.n * (PLATE.h + PLATE.gap);
  // Thanh kéo: phần giữa thẳng, hai đầu cong xuống 25°; tay cầm trên phần thẳng gần chỗ cong
  const latBar = new THREE.Group();
  latBar.name = "lat_bar";
  const mid = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2 * LAT.grip, 12), frameMat);
  mid.name = "lat_bar_mid";
  mid.rotation.z = Math.PI / 2;
  latBar.add(mid);
  for (const sx of [1, -1]) {
    const end = new Segment(new THREE.CylinderGeometry(1.4, 1.4, 1, 12), frameMat, "lat_bar_end");
    const dir = new THREE.Vector3(sx * Math.cos(THREE.MathUtils.degToRad(25)), -Math.sin(THREE.MathUtils.degToRad(25)), 0);
    end.set(new THREE.Vector3(sx * LAT.grip, 0, 0), new THREE.Vector3(sx * LAT.grip, 0, 0).addScaledVector(dir, 22));
    latBar.add(end.mesh);
  }
  g.add(latBar);
  // Dây: ròng rọc → giữa thanh (cập nhật mỗi khung); ròng rọc → ròng rọc bộ tạ (cố định); ròng rọc bộ tạ → khối trên
  const cable = new Segment(new THREE.CylinderGeometry(0.4, 0.4, 1, 6), cableMat, "lat_cable");
  const cableTop = new Segment(new THREE.CylinderGeometry(0.4, 0.4, 1, 6), cableMat, "lat_cable_top");
  const cableStack = new Segment(new THREE.CylinderGeometry(0.4, 0.4, 1, 6), cableMat, "lat_cable_stack");
  cableTop.set(new THREE.Vector3(0, pulleyY + LAT.pulleyR, pulleyZ), stackPulley.clone().add(new THREE.Vector3(0, LAT.pulleyR, 0)));
  g.add(cable.mesh, cableTop.mesh, cableStack.mesh);
  // Đệm giữ đùi: hai trụ ngang ngay trên mặt đùi (khe ~0,3), trục nối + thanh giằng tới thanh ngang giữa hai cột
  const padZ = kneeZ - 8;
  // độ cao trục đệm thấp nhất mà mọi đỉnh da đùi trong tầm hai đệm (x 5–21 cm mỗi bên) cách mặt trụ ≥ 0,3 cm
  const clearR = LAT.padR + 0.3;
  let padY = -Infinity;
  for (const p of thigh.points()) {
    const dz = p.z - padZ;
    if (Math.abs(Math.abs(p.x) - 13) > 8 || Math.abs(dz) >= clearR) continue;
    padY = Math.max(padY, p.y + Math.sqrt(clearR * clearR - dz * dz));
  }
  for (const sx of [1, -1]) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(LAT.padR, LAT.padR, 16, 18), padMat);
    pad.name = "lat_thigh_pad";
    pad.rotation.z = Math.PI / 2;
    pad.position.set(sx * 13, padY, padZ);
    g.add(pad);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 10, 10), frameMat);
  axle.name = "lat_pad_axle";
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, padY, padZ);
  g.add(axle);
  const brace = new Segment(new THREE.CylinderGeometry(2, 2, 1, 10), frameMat, "lat_pad_brace");
  brace.set(new THREE.Vector3(0, padY, padZ), new THREE.Vector3(0, padY, LAT.colZ));
  g.add(brace.mesh);
  g.add(box("lat_pad_crossbar", 2 * LAT.colX, 5, 5, new THREE.Vector3(0, padY, LAT.colZ), frameMat));
  rig.root.add(g);
  const barTopY = bar0.y;
  // Mọi vị trí dụng cụ ở hệ LOCAL của rig.root (cm): viewer thu nhỏ nhân vật 0,01 SAU khi dựng, nên điểm thế giới
  // (rig.pos / palm) phải đổi về local trước khi gán (như barInHands).
  const update = () => {
    rig.root.updateMatrixWorld(true);
    const p = rig.root.worldToLocal(palm(rig, "Left").add(palm(rig, "Right")).multiplyScalar(0.5));
    latBar.position.copy(p);
    cable.set(new THREE.Vector3(0, pulleyY - LAT.pulleyR, pulleyZ), p.clone()); // dây nối đúng tâm thanh
    const up = Math.max(0, barTopY - p.y);
    lift.position.y = up;
    cableStack.set(stackPulley.clone().add(new THREE.Vector3(0, -LAT.pulleyR, 0)), new THREE.Vector3(0, stackTopY + up, LAT.stackZ));
  };
  update();
  return { group: g, update };
}

/** Đạp chân máy ngồi ngả (selectorized): tựa lưng ngả ~45°, ghế thấp; bàn đạp gần thẳng đứng trước bàn chân (mép trên
 *  ngả ra xa 12°), cần đạp trượt chếch lên 20°. Đầu chu kỳ ở điểm sâu (đùi – thân ~70°, gối gập ~95°), đạp ra tới góc trong
 *  của gối ~165° rồi về. Bàn chân GẮN CỨNG vào bàn đạp (vị trí + hướng giữ nguyên trong hệ bàn đạp), lòng bàn chân áp phẳng mặt
 *  bàn đạp ở tư thế sâu; IK hông + gối (2 góc cho 2 ràng buộc y, z) đưa cổ chân tới chỗ gắn mỗi khung. */
const LPX = { pitch: -45, hip: -107, knee: 84, kneeEnd: 165, buttY: 40, backN: 30, plateTilt: 12, pushUp: 20, seatTilt: 15 };
const legPress: Builder = (rig, _base, withProps) => {
  const rad = THREE.MathUtils.degToRad;
  const pose: Pose = { pitch: LPX.pitch, offset: new THREE.Vector3(), angles: {} };
  const nB = new THREE.Vector3(0, Math.SQRT1_2, Math.SQRT1_2); // pháp tuyến mặt tựa (ra trước – lên)
  const uB = new THREE.Vector3(0, Math.SQRT1_2, -Math.SQRT1_2); // dọc mặt tựa (lên – ra sau)
  for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].up]: LPX.hip, [LEG[s].knee]: LPX.knee, [LEG[s].foot]: 0 });
  rig.apply(pose);
  // lưng/mông tựa mặt phẳng nB·p = backN (da cách 0,1); trượt dọc mặt tựa để da mông thấp nhất ở độ cao buttY (ghế thấp)
  const backProbe = new SkinProbe(rig.root, (n) => /mixamorig(Hips|Spine1|Spine2)$/.test(n));
  const buttProbe = new SkinProbe(rig.root, (n) => /mixamorig(Hips|LeftUpLeg|RightUpLeg)$/.test(n));
  for (let i = 0; i < 3; i++) {
    pose.offset.addScaledVector(nB, LPX.backN + 0.1 - backProbe.min(nB));
    rig.apply(pose);
    pose.offset.addScaledVector(uB, (LPX.buttY - buttProbe.min()) / uB.y);
    rig.apply(pose);
  }
  // Bàn đạp: pháp tuyến ra xa người nP (mép trên ngả ra xa plateTilt), cần đạp trượt theo push (chếch lên pushUp)
  const Qp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rad(LPX.plateTilt)); // z cục bộ → nP
  const nP = new THREE.Vector3(0, 0, 1).applyQuaternion(Qp);
  const plateUp = new THREE.Vector3(0, 1, 0).applyQuaternion(Qp);
  const push = new THREE.Vector3(0, Math.sin(rad(LPX.pushUp)), Math.cos(rad(LPX.pushUp)));
  // lòng bàn chân phẳng trên bàn đạp: gót và đầu ngón (cùng độ cao khi đứng) cách đều mặt bàn đạp
  for (const s of ["L", "R"] as const) {
    solve(rig, pose, [{ bone: LEG[s].foot, min: -50, max: 50 }], () => [
      rig.heel(s).sub(rig.pos(s === "L" ? BONE.lToeEnd : BONE.rToeEnd)).dot(nP),
    ]);
  }
  const soleProbe = new SkinProbe(rig.root, (n) => /(Foot|Toe)/.test(n));
  const plane0 = soleProbe.max(nP) + 0.1;
  const ankleMid0 = rig.pos(LEG.L.foot).add(rig.pos(LEG.R.foot)).multiplyScalar(0.5);
  // tâm khối bàn đạp (dày 4): mặt trước tại plane0, dời lên dọc mặt bàn đạp 8 cm để phủ cả bàn chân
  const C0 = ankleMid0.clone().addScaledVector(nP, plane0 - ankleMid0.dot(nP) + 2).addScaledVector(plateUp, 8);
  const QpInv = Qp.clone().invert();
  const attach = {} as Record<"L" | "R", { pos: THREE.Vector3; quat: THREE.Quaternion }>;
  for (const s of ["L", "R"] as const) {
    attach[s] = {
      pos: rig.pos(LEG[s].foot).sub(C0).applyQuaternion(QpInv),
      quat: QpInv.clone().multiply(rig.bone(LEG[s].foot).getWorldQuaternion(new THREE.Quaternion())),
    };
  }
  const footAt = (s: "L" | "R", C: THREE.Vector3) => ({
    pos: attach[s].pos.clone().applyQuaternion(Qp).add(C),
    quat: Qp.clone().multiply(attach[s].quat),
  });
  const placeLegs = (shift: number): number => {
    const C = C0.clone().addScaledVector(push, shift);
    let err = 0;
    for (const s of ["L", "R"] as const) {
      const tgt = footAt(s, C);
      solve(
        rig,
        pose,
        [
          { bone: LEG[s].up, min: -135, max: 10 },
          { bone: LEG[s].knee, min: -20, max: 130 }, // gốc đã gập gối: góc tham số âm vẫn chưa duỗi hết (dừng ở 165°)
        ],
        () => {
          const a = rig.pos(LEG[s].foot);
          return [a.y - tgt.pos.y, a.z - tgt.pos.z];
        },
      );
      err = Math.max(err, rig.pos(LEG[s].foot).distanceTo(tgt.pos));
    }
    for (const s of ["L", "R"] as const) {
      const f = rig.bone(LEG[s].foot);
      const pq = f.parent!.getWorldQuaternion(new THREE.Quaternion());
      f.quaternion.copy(pq.invert().multiply(footAt(s, C).quat));
      f.updateMatrixWorld(true);
    }
    return err;
  };
  const deep = () => {
    for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].up]: LPX.hip, [LEG[s].knee]: LPX.knee });
  };
  // hành trình: đạp ra tới khi góc trong của gối (đo trên xương) đạt kneeEnd (IK vẫn đạt). Góc tham số khác góc giải
  // phẫu vì tư thế gốc (khung đầu air squat) đã gập gối sẵn.
  const kneeInner = (s: "L" | "R") =>
    THREE.MathUtils.radToDeg(rig.pos(LEG[s].up).sub(rig.pos(LEG[s].knee)).angleTo(rig.pos(LEG[s].foot).sub(rig.pos(LEG[s].knee))));
  let lo = 0;
  let hi = 80;
  for (let k = 0; k < 16; k++) {
    const m = (lo + hi) / 2;
    deep();
    rig.apply(pose);
    const e = placeLegs(m);
    if (e < 0.2 && kneeInner("L") < LPX.kneeEnd && kneeInner("R") < LPX.kneeEnd) lo = m;
    else hi = m;
  }
  const travel = lo;
  deep();
  const frame = (t: number) => {
    rig.apply(pose);
    placeLegs(travel * phased(t, 0.34, 0.47, 0.86)); // sâu → đạp ra (duỗi) → về sâu
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    // mặt ghế nghiêng (trước cao): đặt dưới da mông/đùi gần hông với khe 0,1 ở mọi điểm của hành trình
    const nS = new THREE.Vector3(0, Math.cos(rad(LPX.seatTilt)), -Math.sin(rad(LPX.seatTilt)));
    const hipZ = rig.pos(BONE.hips).z;
    const seatZ: [number, number] = [hipZ - 16, hipZ + 16];
    let seatD = Infinity;
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      frame(0);
      placeLegs(travel * u);
      for (const p of buttProbe.points()) if (p.z > seatZ[0] && p.z < seatZ[1] && Math.abs(p.x) < 23) seatD = Math.min(seatD, p.dot(nS));
    }
    seatD -= 0.1;
    frame(0);
    const m = legPressMachine(rig, { Qp, nB, uB, nS, seatD, seatZ, push, C0, attachL: attach.L.pos, travel });
    prop = Object.assign(propBundle(rig.root, [m.g], m.update), { plate: m.plate });
  }
  return { clip: record(rig, "leg_press", 2.4, frame), prop };
};

interface LegPressFrame {
  Qp: THREE.Quaternion;
  nB: THREE.Vector3;
  uB: THREE.Vector3;
  nS: THREE.Vector3;
  seatD: number;
  seatZ: [number, number];
  push: THREE.Vector3;
  C0: THREE.Vector3;
  attachL: THREE.Vector3;
  travel: number;
}

/** Máy leg press ngồi ngả (hình khối, hệ local của rig.root, cm): ghế đệm nghiêng + tựa lưng ngả, tay nắm chữ L hai bên;
 *  bàn đạp trên cần đạp/xe trượt chạy trên hai ray chếch lên sau bàn đạp; cột tạ BÊN HÔNG (bên trái người tập, giữa ghế
 *  và bàn đạp) có khối đen; dây thép: đỉnh chồng tạ → ròng rọc đỉnh cột → ròng rọc thấp → tay đòn bên của xe trượt (bàn
 *  đạp đi ra → dây dài ra phía cần đạp → khối trên nâng lên); đế khung nối ghế, ray và cột tạ. */
function legPressMachine(rig: ProceduralRig, f: LegPressFrame): { g: THREE.Group; plate: THREE.Mesh; update: () => void } {
  const { Qp, nB, uB, nS, seatD, seatZ, push, C0, attachL, travel } = f;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xb9bfc7, roughness: 0.35, metalness: 0.7 }); // xám bạc
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.7 }); // đệm đen
  const stackMat = new THREE.MeshStandardMaterial({ color: 0x4a4e56, roughness: 0.5, metalness: 0.4 }); // xám đậm
  const weightMat = new THREE.MeshStandardMaterial({ color: 0x1f2023, roughness: 0.5, metalness: 0.3 }); // khối tạ đen
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x8d939b, roughness: 0.3, metalness: 0.8 }); // dây thép
  const g = new THREE.Group();
  g.name = "prop_legpress";
  const X = new THREE.Vector3(1, 0, 0);
  const rotX = (deg: number) => new THREE.Quaternion().setFromAxisAngle(X, THREE.MathUtils.degToRad(deg));
  const oriented = (name: string, w: number, h: number, d: number, c: THREE.Vector3, q: THREE.Quaternion, mat: THREE.Material) => {
    const b = box(name, w, h, d, c, mat);
    b.quaternion.copy(q);
    g.add(b);
    return b;
  };
  const rod = (name: string, r: number, a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material = frameMat) => {
    const sg = new Segment(new THREE.CylinderGeometry(r, r, 1, 12), mat, name);
    sg.set(a, b);
    g.add(sg.mesh);
    return sg;
  };
  const wheel = (name: string, at: THREE.Vector3, axis: "x" | "z") => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 2.5, 20), stackMat);
    w.name = name;
    if (axis === "x") w.rotation.z = Math.PI / 2;
    else w.rotation.x = Math.PI / 2;
    w.position.copy(at);
    g.add(w);
  };
  const PAD = 6;
  // ── Ghế: đệm ngồi nghiêng (mặt nS·p = seatD), tựa lưng trên mặt nB·p = 30 nghiêng riêng cho áp lưng cong
  const seatMid = (seatZ[0] + seatZ[1]) / 2;
  const onSeat = (z: number, n: number) => new THREE.Vector3(0, (seatD + nS.z * -z) / nS.y, z).addScaledVector(nS, n);
  const seatLen = (seatZ[1] - seatZ[0]) / nS.y;
  const Qs = rotX(-LPX.seatTilt);
  oriented("legpress_seat_pad", 44, PAD, seatLen, onSeat(seatMid, -PAD / 2), Qs, padMat);
  oriented("legpress_seat_frame", 16, 4, seatLen, onSeat(seatMid, -PAD - 2), Qs, frameMat);
  // tựa lưng: từ giao tuyến với mặt ghế lên quá đỉnh đầu; xoay quanh mép dưới tới khi da phía trên cách 0,3
  const aOf = (p: THREE.Vector3) => p.dot(uB);
  const backPtsAll = new SkinProbe(rig.root, (n) => /mixamorig(Hips|Spine\d?|Neck|Head|LeftArm|RightArm|LeftShoulder|RightShoulder)$/.test(n))
    .points()
    .map((p) => rig.root.worldToLocal(p));
  const a0 = aOf(onSeat(seatZ[0], 0)) + 4;
  const a1 = Math.max(...backPtsAll.map(aOf)) + 4;
  const pivot = uB.clone().multiplyScalar(a0).addScaledVector(nB, 30);
  const backPts = backPtsAll.filter((p) => aOf(p) > a0 && Math.abs(p.x) < 22);
  const backGap = (deg: number) => {
    const n = nB.clone().applyQuaternion(rotX(deg));
    return Math.min(...backPts.map((p) => p.clone().sub(pivot).dot(n)));
  };
  const dir = backGap(1) < backGap(-1) ? 1 : -1;
  let lo = 0;
  let hi = 20;
  for (let i = 0; i < 30; i++) {
    const mm = (lo + hi) / 2;
    if (backGap(dir * mm) > 0.3) lo = mm;
    else hi = mm;
  }
  const Qb = rotX(dir * lo).multiply(rotX(-45));
  const ub = new THREE.Vector3(0, 1, 0).applyQuaternion(Qb);
  const nb = new THREE.Vector3(0, 0, 1).applyQuaternion(Qb);
  const backLen = a1 - a0;
  const onBack = (a: number, n: number) => pivot.clone().addScaledVector(ub, a).addScaledVector(nb, n);
  oriented("legpress_back_pad", 42, backLen, PAD, onBack(backLen / 2, -PAD / 2), Qb, padMat);
  oriented("legpress_back_frame", 16, backLen, 4, onBack(backLen / 2, -PAD - 2), Qb, frameMat);
  // ── Đế khung: hai thanh dọc sát sàn (x ±22) từ sau tựa lưng tới cuối ray; thanh ngang hai đầu + thanh sang cột tạ
  const railOff = new THREE.Vector3(0, 0, 0).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(Qp), -20).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(Qp), 7);
  const railAt = (s: number, x: number) => C0.clone().add(railOff).addScaledVector(push, s).setX(x);
  const sEnd = travel + 22;
  const zBack = onBack(backLen, -PAD - 4).z - 6;
  const zFront = railAt(sEnd, 0).z + 6;
  for (const sx of [1, -1]) g.add(box("legpress_base_long", 6, 4, zFront - zBack, new THREE.Vector3(sx * 22, 2, (zBack + zFront) / 2), frameMat));
  g.add(box("legpress_base_cross", 50, 4, 6, new THREE.Vector3(0, 2, zBack + 3), frameMat));
  g.add(box("legpress_base_cross", 50, 4, 6, new THREE.Vector3(0, 2, zFront - 3), frameMat));
  // cột ghế + thanh chống tựa lưng
  const seatUnder = onSeat(seatMid, -PAD - 4);
  rod("legpress_seat_post", 3.5, seatUnder.clone().setY(4), seatUnder);
  rod("legpress_back_strut", 3, new THREE.Vector3(0, 4, zBack + 6), onBack(backLen * 0.55, -PAD - 4));
  // tay nắm chữ L hai bên mặt ghế, ngang hông
  const hip = rig.root.worldToLocal(rig.pos(BONE.hips));
  const hipW = Math.max(rig.pos(LEG.L.up).x, -rig.pos(LEG.R.up).x);
  for (const sx of [1, -1]) {
    const x = sx * (hipW + 27);
    const top = new THREE.Vector3(x, hip.y - 10, hip.z + 6);
    const back = top.clone().setZ(top.z - 18);
    rod("legpress_handle", 1.6, back, top, padMat);
    rod("legpress_handle_post", 1.8, back, new THREE.Vector3(x, seatUnder.y, seatUnder.z));
    rod("legpress_handle_arm", 1.8, new THREE.Vector3(x, seatUnder.y, seatUnder.z), seatUnder.clone().setX(0));
  }
  // ── Ray chếch lên sau bàn đạp (hai thanh x ±18), cột đỡ hai đầu xuống đế
  const sStart = -4;
  for (const sx of [1, -1]) {
    const p0 = railAt(sStart, sx * 18);
    const p1 = railAt(sEnd, sx * 18);
    rod("legpress_rail", 2.2, p0, p1);
    rod("legpress_rail_post", 2.2, p0.clone().setY(4), p0);
    rod("legpress_rail_post", 2.2, p1.clone().setY(4), p1);
  }
  // ── Cần đạp / xe trượt: bàn đạp + gân sau + khối trượt trên ray + tay đòn bên nối dây
  const sled = new THREE.Group();
  sled.name = "legpress_sled";
  const plate = box("legpress_plate", 60, 50, 4, new THREE.Vector3(), weightMat);
  plate.quaternion.copy(Qp);
  sled.add(plate);
  const rib = box("legpress_plate_back", 50, 40, 3, new THREE.Vector3(0, 0, 3.5).applyQuaternion(Qp), frameMat);
  rib.quaternion.copy(Qp);
  sled.add(rib);
  const Qr = rotX(-LPX.pushUp); // z cục bộ → push
  for (const sx of [1, -1]) {
    const blk = box("legpress_sled_block", 8, 7, 16, railOff.clone().setX(sx * 18), frameMat);
    blk.quaternion.copy(Qr);
    sled.add(blk);
  }
  const CABLE_X = 42;
  const sideArm = box("legpress_sled_side_arm", CABLE_X - 18, 4, 4, railOff.clone().setX((CABLE_X + 18) / 2), frameMat);
  sled.add(sideArm);
  g.add(sled);
  // ── Cột tạ bên hông trái (x +), giữa ghế và bàn đạp
  const ST = { x: 62, w: 22, d: 30, h: 175, n: 14, ph: 4, gap: 0.6, lifted: 4 };
  const stackZ = (hip.z + C0.z) / 2;
  for (const dz of [-1, 1]) g.add(box("legpress_stack_post", ST.w + 6, ST.h, 3, new THREE.Vector3(ST.x, ST.h / 2 + 4, stackZ + dz * (ST.d / 2 + 1.5)), stackMat));
  g.add(box("legpress_stack_back", 3, ST.h, ST.d + 6, new THREE.Vector3(ST.x + ST.w / 2 + 1.5, ST.h / 2 + 4, stackZ), stackMat));
  g.add(box("legpress_stack_top", ST.w + 6, 4, ST.d + 6, new THREE.Vector3(ST.x, ST.h + 6, stackZ), stackMat));
  g.add(box("legpress_stack_base", ST.w + 10, 4, ST.d + 10, new THREE.Vector3(ST.x, 2, stackZ), frameMat));
  g.add(box("legpress_base_side", ST.x - 22, 4, 6, new THREE.Vector3((ST.x + 22) / 2, 2, stackZ), frameMat));
  for (const sx of [1, -1]) {
    const gr = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, ST.h - 8, 8), frameMat);
    gr.name = "legpress_guide_rod";
    gr.position.set(ST.x, (ST.h - 8) / 2 + 4, stackZ + sx * 8);
    g.add(gr);
  }
  const lift = new THREE.Group();
  lift.name = "legpress_stack_moving";
  for (let i = 0; i < ST.n; i++) {
    const y = 4 + ST.ph / 2 + i * (ST.ph + ST.gap);
    (i >= ST.n - ST.lifted ? lift : g).add(box("legpress_weight_plate", ST.w - 4, ST.ph, ST.d - 8, new THREE.Vector3(ST.x, y, stackZ), weightMat));
  }
  g.add(lift);
  const stackTopY = 4 + ST.n * (ST.ph + ST.gap);
  // ── Dây thép: chồng tạ → ròng rọc đỉnh cột (P1) → ròng rọc thấp (P2, phía trong cột) → tay đòn bên xe trượt
  const P1 = new THREE.Vector3(ST.x, ST.h - 2, stackZ);
  const attach0 = C0.clone().add(railOff).setX(CABLE_X);
  const P2 = new THREE.Vector3(CABLE_X, attach0.y, stackZ);
  wheel("legpress_pulley_top", P1, "z");
  wheel("legpress_pulley_low", P2, "x");
  rod("legpress_pulley_bracket", 1.5, P2.clone().setY(4), P2.clone().setY(P2.y - 5));
  const cUp = rod("legpress_cable_stack", 0.35, new THREE.Vector3(), new THREE.Vector3(0, 1, 0), cableMat);
  rod("legpress_cable_mid", 0.35, P1.clone().add(new THREE.Vector3(-5, 0, 0)), P2.clone().add(new THREE.Vector3(0, 5, 0)), cableMat);
  const cSled = rod("legpress_cable_sled", 0.35, new THREE.Vector3(), new THREE.Vector3(0, 1, 0), cableMat);
  const len0 = attach0.distanceTo(P2);
  const update = () => {
    rig.root.updateMatrixWorld(true);
    const C = rig.root.worldToLocal(rig.pos(LEG.L.foot)).sub(attachL.clone().applyQuaternion(Qp));
    sled.position.copy(C).sub(C0);
    const att = C.clone().add(railOff).setX(CABLE_X);
    const up = Math.max(0, att.distanceTo(P2) - len0); // dây dài ra phía cần đạp → khối trên nâng lên bấy nhiêu
    lift.position.y = up;
    cUp.set(new THREE.Vector3(ST.x, stackTopY + up, stackZ), P1.clone().add(new THREE.Vector3(0, -5, 0)).setX(ST.x + 5 - 5));
    cSled.set(P2.clone().add(new THREE.Vector3(0, 0, 5)), att);
  };
  sled.position.set(0, 0, 0);
  // các khối của xe trượt dựng quanh C0 → dời về hệ quanh C0
  for (const c of sled.children) c.position.add(C0);
  rig.root.add(g);
  update();
  return { g, plate, update };
}

/** Đẩy tay sau với ghế: hai tay chống mép ghế phía sau, bàn chân phẳng trên sàn phía trước; hạ hông rồi đẩy lên. */
const benchDip: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const feet = standingFeet(rig);
  const top = BENCH.top;
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const buttock = new SkinProbe(rig.root, (n) => /mixamorig(Hips|LeftUpLeg|RightUpLeg|Spine1)$/.test(n));
  const zEdge = 0; // mép trước ghế
  const hands = { Left: new THREE.Vector3(19, top + 4, zEdge - 7), Right: new THREE.Vector3(-19, top + 4, zEdge - 7) } as Record<Side, THREE.Vector3>;
  const feetT = { L: feet.L.ankle.clone(), R: feet.R.ankle.clone() };
  const setBody = (dy: number) => {
    pose.offset.set(0, dy, 0);
    rig.apply(pose);
    // mông/lưng ngay trước mép ghế (da sau cùng cách mặt ghế 1,5 cm)
    pose.offset.z += zEdge + 1.5 - buttock.min(new THREE.Vector3(0, 0, 1));
    rig.apply(pose);
    for (const s of ["L", "R"] as const) {
      feetT[s].z = rig.pos(LEG[s].up).z + 52;
      plantFoot(rig, pose, s, feetT[s], feet[s].ballY, [-120, 20]);
    }
  };
  const reachAll = () => {
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], hands[sd], S.clone().add(new THREE.Vector3(sx * 4, 0, -25)));
      orientHand(rig, sd, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
    }
  };
  // độ cao trên: tay gần thẳng; dưới: hạ 20 cm
  for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].up]: -80, [LEG[s].knee]: 80 });
  let lo = -60;
  let hi = 10;
  const L = (arms.Left.l1 + arms.Left.l2) * 0.95;
  for (let k = 0; k < 14; k++) {
    const m = (lo + hi) / 2;
    setBody(m);
    if (rig.pos(arms.Left.arm.name).distanceTo(hands.Left) > L) hi = m;
    else lo = m;
  }
  const dyTop = lo;
  const dyBot = dyTop - 20;
  const frame = (t: number) => {
    setBody(dyTop + (dyBot - dyTop) * phased(t, 0.4, 0.52, 0.88));
    reachAll();
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const bench = flatBench(zEdge - 40, zEdge);
    rig.root.add(bench);
    prop = propBundle(rig.root, [bench]);
  }
  return { clip: record(rig, "bench_dip", 2.2, frame), prop };
};

/** Inverted row: nằm nghiêng ngửa dưới xà thấp, gót chạm sàn (làm trục), thân thẳng; kéo ngực lên xà. */
const invertedRow: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const heelProbe = new SkinProbe(rig.root, (n) => /(Foot|Toe)/.test(n));
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const heel0 = new THREE.Vector3(0, 0, 0);
  const lean = (a: number) => {
    pose.pitch = -90 + a;
    pose.offset.set(0, 0, 0);
    rig.apply(pose);
    const h = rig.heel("L").add(rig.heel("R")).multiplyScalar(0.5);
    pose.offset.copy(heel0.clone().sub(h));
    rig.apply(pose);
  };
  const A0 = 28;
  lean(A0);
  heel0.y += 0.2 - heelProbe.min(); // da gót chạm sàn
  lean(A0);
  const n = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-90 + A0)); // phía ngực
  const GRIP = 25;
  const hands = {} as Record<Side, THREE.Vector3>;
  for (const [sd, sx] of SIDES) {
    const S = rig.pos(arms[sd].arm.name);
    const L = (arms[sd].l1 + arms[sd].l2) * 0.95;
    const dx = GRIP - Math.abs(S.x);
    hands[sd] = S.clone().addScaledVector(n, Math.sqrt(L * L - dx * dx)).setX(sx * GRIP);
  }
  // góc trên: vai cách cổ tay ~0,45 tầm tay (khuỷu gập)
  let lo = A0;
  let hi = 70;
  for (let k = 0; k < 14; k++) {
    const m = (lo + hi) / 2;
    lean(m);
    if (rig.pos(arms.Left.arm.name).distanceTo(hands.Left) > (arms.Left.l1 + arms.Left.l2) * 0.45) lo = m;
    else hi = m;
  }
  const A1 = lo;
  const frame = (t: number) => {
    lean(A0 + (A1 - A0) * phased(t, 0.34, 0.47, 0.86));
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], hands[sd], S.clone().add(new THREE.Vector3(sx * 20, -8, -10)));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const p = palm(rig, "Left").add(palm(rig, "Right")).multiplyScalar(0.5);
    const xa = bar("row_bar", 130, 1.6, p);
    const posts = [-62, 62].map((x) => box("row_post", 5, p.y + 5, 5, new THREE.Vector3(x, (p.y + 5) / 2, p.z), MAT.metal()));
    [xa, ...posts].forEach((o) => rig.root.add(o));
    prop = propBundle(rig.root, [xa, ...posts]);
  }
  return { clip: record(rig, "band_pullup_row", 2.4, frame), prop };
};

/** Kéo xà đơn: treo (chân co, không chạm sàn), tay nắm rộng cố định trên xà trước mặt; kéo tới khi cằm qua xà. */
const pullUp: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: { [LEG.L.up]: -15, [LEG.R.up]: -15, [LEG.L.knee]: 55, [LEG.R.knee]: 55 } };
  const chin = new SkinProbe(rig.root, (n) => /mixamorigHead$/.test(n));
  rig.apply(pose);
  const faceZ = chin.max(new THREE.Vector3(0, 0, 1));
  const GRIP = 30;
  const BAR_R = 1.6;
  const zBar = faceZ + BAR_R + 3;
  const L = (arms.Left.l1 + arms.Left.l2) * 0.95;
  // độ cao xà: ở đáy (tay gần thẳng) vai cách cổ tay L; cổ tay dưới tâm xà 4 cm
  const S0 = rig.pos(arms.Left.arm.name);
  const dx = GRIP - Math.abs(S0.x);
  const dyBot = 12;
  const wristY = S0.y + dyBot + Math.sqrt(L * L - dx * dx - (zBar - S0.z) ** 2);
  const barY = wristY + 4;
  const hands = { Left: new THREE.Vector3(GRIP, wristY, zBar), Right: new THREE.Vector3(-GRIP, wristY, zBar) } as Record<Side, THREE.Vector3>;
  // đỉnh: da cằm (đỉnh thấp nhất của đầu phía trước) cao hơn mặt trên xà 2 cm
  let lo = dyBot;
  let hi = dyBot + 80;
  for (let k = 0; k < 14; k++) {
    const m = (lo + hi) / 2;
    pose.offset.set(0, m, 0);
    rig.apply(pose);
    if (chin.min() < barY + BAR_R + 2) lo = m;
    else hi = m;
  }
  const dyTop = hi;
  const frame = (t: number) => {
    pose.offset.set(0, dyBot + (dyTop - dyBot) * phased(t, 0.4, 0.52, 0.88), 0);
    rig.apply(pose);
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], hands[sd], S.clone().add(new THREE.Vector3(sx * 25, -10, 5)));
      orientHand(rig, sd, new THREE.Vector3(0, 1, 0.3), new THREE.Vector3(0, 0, 1));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    const xa = bar("pullup_bar", 140, BAR_R, new THREE.Vector3(0, barY, zBar));
    const posts = [-68, 68].map((x) => box("pullup_post", 6, barY + 6, 6, new THREE.Vector3(x, (barY + 6) / 2, zBar), MAT.metal()));
    [xa, ...posts].forEach((o) => rig.root.add(o));
    prop = propBundle(rig.root, [xa, ...posts]);
  }
  return { clip: record(rig, "pull_up", 2.6, frame), prop };
};

/** Đẩy xà kép: chống trên hai xà song song ngoài thân, gối co (không chạm sàn); hạ người tới khuỷu ~90° rồi đẩy lên. */
const parallelDip: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const pose: Pose = { pitch: 6, offset: new THREE.Vector3(), angles: { [LEG.L.up]: -20, [LEG.R.up]: -20, [LEG.L.knee]: 75, [LEG.R.knee]: 75 } };
  rig.apply(pose);
  const BAR_X = 26;
  const BAR_R = 2;
  const S0 = rig.pos(arms.Left.arm.name);
  const L = (arms.Left.l1 + arms.Left.l2) * 0.95;
  const dx = BAR_X - Math.abs(S0.x);
  const barY = 118;
  const wristY = barY + 4;
  const zH = S0.z + 2;
  const hands = { Left: new THREE.Vector3(BAR_X, wristY, zH), Right: new THREE.Vector3(-BAR_X, wristY, zH) } as Record<Side, THREE.Vector3>;
  const dyTop = wristY + Math.sqrt(L * L - dx * dx) - S0.y;
  const dyBot = dyTop - 24;
  const frame = (t: number) => {
    const u = phased(t, 0.4, 0.52, 0.88);
    pose.pitch = 6 + 10 * u;
    pose.offset.set(0, dyTop + (dyBot - dyTop) * u, 0);
    rig.apply(pose);
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], hands[sd], S.clone().add(new THREE.Vector3(sx * 6, 0, -25)));
      orientHand(rig, sd, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    const objs: THREE.Object3D[] = [];
    for (const x of [-BAR_X, BAR_X]) {
      objs.push(bar("dip_bar", 150, BAR_R, new THREE.Vector3(x, barY, zH), "z"));
      // cột chống xa thân (chân co ra sau không chạm cột)
      for (const z of [zH - 72, zH + 72]) objs.push(box("dip_post", 5, barY, 5, new THREE.Vector3(x, barY / 2, z), MAT.metal()));
    }
    objs.forEach((o) => rig.root.add(o));
    prop = propBundle(rig.root, objs);
  }
  return { clip: record(rig, "dip", 2.4, frame), prop };
};

// ── Bài hướng dẫn từng bước (trang Tập luyện, GuidedStep3D) — chỉ THÊM, dùng lại hàm sẵn có, không sửa hàm chung ──

/** 0 → 1 → 0 liền mạch trong chu kỳ (nhịp thở khi giữ tư thế). */
const breathe = (t: number) => 0.5 - 0.5 * Math.cos(2 * Math.PI * t);

/** Mèo – Bò chậm (8 s, "1 hít – 1 thở"), bốn điểm chống chuẩn: đùi thẳng đứng (hông ngay trên gối, gối ~90°), cổ tay
 *  ngay dưới vai, tay gần duỗi thẳng (vai – cổ tay = GCC.reach × chiều dài tay ở tư thế trung tính).
 *  0–4 s Bò (hít vào): cột sống duỗi (bụng võng, ngực nâng, xương chậu nghiêng ra trước), cổ ngửa (mặt ngẩng);
 *  4–8 s Mèo (thở ra): cột sống gập (lưng cong lên trần), cổ gập (thu cằm); hai thì đối xứng quanh trung tính,
 *  smoothstep có giữ ngắn ở đỉnh. Mỗi khung: khớp háng cố định (gối không trượt, đùi thẳng đứng), góc nghiêng khung chậu
 *  được giải để khoảng cách vai – cổ tay KHÔNG ĐỔI (tay giữ thẳng, cột sống cong quanh hai điểm tựa), bàn tay úp cố định.
 *  Không dùng quadrupedPose / không đổi bài cat_cow. */
// Ghi chú: tay 56 cm, đùi 44 cm → khi tay thẳng (khuỷu ≥ 170°, cổ tay dưới vai) và đùi thẳng đứng, khớp vai cao hơn
// khớp háng ~12,5 cm: đường khớp háng – vai dốc ~16°, mặt da lưng dốc ~11° (lồng ngực dày hơn khung chậu). Đưa bả
// vai ra trước 25° chỉ giảm độ dốc da lưng ~1° nên không dùng.
// flex: gập (Mèo) / duỗi (Bò) của Spine, Spine1, Spine2 — dồn nhiều vào lưng dưới để khung chậu cuộn vào / nghiêng ra rõ
const GCC = { dur: 8, flex: [15, 13, 12] as const, neck: 30, reach: 0.996, handOut: 2, shinSkin: 0.2 };
const guidedCatCow: Builder = (rig) => {
  const arms = armBones(rig);
  const pose: Pose = { pitch: 90, offset: new THREE.Vector3(), angles: {} };
  const shin = new SkinProbe(rig.root, (n) => /mixamorig(Left|Right)(Leg|Foot|Toe)/.test(n) && !/UpLeg/.test(n));
  const upMid = () => rig.pos(LEG.L.up).add(rig.pos(LEG.R.up)).multiplyScalar(0.5);
  // bù độ chéo sẵn có của đùi / độ gập sẵn có của gối ở tư thế gốc (đo bên dưới) để đùi thẳng đứng, gối đúng 90°
  let dUp = 0;
  let dKnee = 0;
  /** Thân nghiêng `pitch`, đùi thẳng đứng, gối 90°, mu bàn chân trên sàn; cột sống / cổ theo v (+1 Mèo, −1 Bò). */
  const setBody = (pitch: number, v: number) => {
    pose.pitch = pitch;
    pose.angles = {
      [BONE.spine]: GCC.flex[0] * v,
      [BONE.spine1]: GCC.flex[1] * v,
      [BONE.spine2]: GCC.flex[2] * v,
      [BONE.neck]: GCC.neck * v,
    };
    for (const s of ["L", "R"] as const)
      Object.assign(pose.angles, { [LEG[s].up]: -pitch + dUp, [LEG[s].knee]: 90 + dKnee, [LEG[s].foot]: 75 });
    rig.apply(pose);
  };
  // khớp háng (giữa hai UpLeg) cố định ở vị trí trung tính; da cẳng chân chạm sàn 0,2
  let U0: THREE.Vector3 | null = null;
  const place = (pitch: number, v: number) => {
    setBody(pitch, v);
    if (U0) {
      pose.offset.add(U0.clone().sub(upMid()));
      rig.apply(pose);
    }
  };
  setBody(90, 0);
  {
    const th = rig.pos(LEG.L.knee).sub(rig.pos(LEG.L.up)); // đùi trái: lệch khỏi phương thẳng đứng (mặt phẳng y–z)
    dUp = THREE.MathUtils.radToDeg(Math.atan2(th.z, -th.y));
    setBody(90, 0);
    const k = rig.pos(LEG.L.knee);
    const inner = THREE.MathUtils.radToDeg(rig.pos(LEG.L.up).sub(k).angleTo(rig.pos(LEG.L.foot).sub(k)));
    dKnee = inner - 90; // góc trong nhỏ hơn 90 → gập quá → giảm tham số gối
    setBody(90, 0);
  }
  pose.offset.y += GCC.shinSkin - shin.min();
  rig.apply(pose);
  U0 = upMid();
  // độ cao cổ tay khi lòng bàn tay úp sát sàn: đặt thử PalmDown rồi đọc lại
  const tgt = (sd: Side, sx: number, y: number) => {
    const S = rig.pos(arms[sd].arm.name);
    return new THREE.Vector3(S.x + sx * GCC.handOut, y, S.z);
  };
  const probe = { Left: tgt("Left", 1, 6), Right: tgt("Right", -1, 6) } as Record<Side, THREE.Vector3>;
  new PalmDown(rig, arms, probe, ["Left", "Right"], 0);
  const wristY = probe.Left.y;
  // góc thân trung tính P0: vai cao đúng wristY + reach × chiều dài tay (cổ tay ngay dưới vai, tay gần thẳng)
  const armLen = arms.Left.l1 + arms.Left.l2;
  let lo = 55;
  let hi = 100;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    place(m, 0);
    if (rig.pos(arms.Left.arm.name).y - wristY > GCC.reach * armLen) lo = m;
    else hi = m;
  }
  const P0 = (lo + hi) / 2;
  place(P0, 0);
  const tg = { Left: tgt("Left", 1, wristY), Right: tgt("Right", -1, wristY) } as Record<Side, THREE.Vector3>;
  const palms = new PalmDown(rig, arms, tg, ["Left", "Right"], 0);
  const d0 = rig.pos(arms.Left.arm.name).distanceTo(tg.Left);
  /** Góc nghiêng khung chậu (cộng vào P0) để vai – cổ tay = d0 khi cột sống ở v. */
  const pitchFor = (v: number) => {
    if (v === 0) return P0;
    const f = (a: number) => {
      place(P0 + a, v);
      return rig.pos(arms.Left.arm.name).distanceTo(tg.Left) - d0;
    };
    let a0 = -30;
    let a1 = 30;
    let f0 = f(a0);
    for (let i = 0; i < 40; i++) {
      const m = (a0 + a1) / 2;
      const fm = f(m);
      if (Math.sign(fm) === Math.sign(f0)) {
        a0 = m;
        f0 = fm;
      } else a1 = m;
    }
    return P0 + (a0 + a1) / 2;
  };
  /** 0 → 1 → 0 trong s ∈ [0, 1]: lên smoothstep 40%, giữ 20%, về smoothstep 40%. */
  const bump = (s: number) => (s < 0.4 ? smoothstep(s / 0.4) : s < 0.6 ? 1 : smoothstep((1 - s) / 0.4));
  const frame = (t: number) => {
    const v = t < 0.5 ? -bump(t * 2) : bump((t - 0.5) * 2); // Bò (−) rồi Mèo (+)
    place(pitchFor(v), v);
    palms.place();
  };
  return { clip: record(rig, "guided_cat_cow", GCC.dur, frame), prop: null };
};

/** Đan tay vươn cao mở ngực — clip 30 s = đúng thời lượng bước, chạy theo đồng hồ của bước:
 *  A 0–3 s: hai lòng bàn tay áp nhau trước ngực (ngón duỗi phẳng, xấp xỉ "đan tay"), khuỷu gập, đứng thẳng;
 *  B 3–6 s: xoay cổ tay → lòng bàn tay hướng ra trước, hai bàn tay cạnh nhau trước ngực (đầu ngón gần chạm);
 *  C 6–10 s: vươn thẳng tay lên qua đầu (smoothstep), lòng bàn tay hướng lên; vai nâng nhẹ, ngực hơi ưỡn (kéo dài lườn);
 *  D 10–29 s: giữ, 3 nhịp thở (~6,3 s): hít vào tay nâng thêm OHR.lift cm, ngực ưỡn thêm OHR.chestBreath°;
 *  29–30 s: về tư thế A (khung cuối = khung đầu). Các đoạn chuyển tách hai tay ra / đưa ra trước một chút để bàn tay
 *  không quét qua nhau hay qua mặt. Khe giữa hai bàn tay đo trên da khi dựng (mỗi tay chỉnh riêng). Chân giữ nguyên. */
const OHR = {
  dur: 30, tA: 3, tB: 6, tC: 10, tBack: 29,
  chestDown: 15, chestFwd: 9, frontFwd: 20, fwd: 9, palmGap: 0.6, fingerGap: 0.8,
  lift: 1.5, reach: 0.99, clav: 6, chest: 2, chestBreath: 1.2, sep: 3, bulge: 8,
};
const guidedOverheadReach: Builder = (rig) => {
  const arms = armBones(rig);
  const X = new THREE.Vector3(1, 0, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const hand = { Left: new SkinProbe(rig.root, (n) => /^mixamorigLeftHand/.test(n)), Right: new SkinProbe(rig.root, (n) => /^mixamorigRightHand/.test(n)) };
  rig.apply(zeroPose());
  const chestFront = new SkinProbe(rig.root, (n) => /mixamorig(Spine1|Spine2)$/.test(n)).max(zAxis);
  type Spec = { wrist: Record<Side, THREE.Vector3>; fingers: Record<Side, THREE.Vector3>; palm: Record<Side, THREE.Vector3>; pole: Record<Side, THREE.Vector3> };
  /** Đặt tư thế: vai nâng `clavU`, ngực ưỡn `chestDeg`, hai tay theo spec (IK cổ tay + hướng bàn tay + duỗi ngón). */
  const place = (sp: Spec, clavU: number, chestDeg: number) => {
    rig.apply(zeroPose());
    rig.rotate(BONE.spine2, -chestDeg); // âm = ưỡn ra sau (mở ngực)
    for (const [sd, sx] of SIDES) rig.rotateAxis(`mixamorig${sd}Shoulder`, zAxis, sx * OHR.clav * clavU);
    for (const [sd] of SIDES) {
      reach(rig, arms[sd], sp.wrist[sd], sp.pole[sd]);
      orientHand(rig, sd, sp.fingers[sd], sp.palm[sd]);
      flattenFingers(rig, sd);
    }
  };
  /** Dời cổ tay theo x cho tới khi da phía trong của mỗi bàn tay cách mặt phẳng giữa (x = 0) đúng gap / 2. */
  const fitGap = (sp: Spec, gap: number, clavU: number, chestDeg: number) => {
    for (let it = 0; it < 6; it++) {
      place(sp, clavU, chestDeg);
      sp.wrist.Left.x += gap / 2 - hand.Left.min(X);
      sp.wrist.Right.x += -gap / 2 - hand.Right.max(X);
    }
  };
  const S0 = { Left: rig.pos(arms.Left.arm.name), Right: rig.pos(arms.Right.arm.name) };
  const both = (f: (sd: Side, sx: number) => THREE.Vector3) => ({ Left: f("Left", 1), Right: f("Right", -1) });
  // A: lòng bàn tay áp nhau trước ngực, ngón chĩa ra trước – lên nhẹ, khuỷu ra ngoài – xuống
  const A: Spec = {
    wrist: both((sd, sx) => new THREE.Vector3(sx * 6, S0[sd].y - OHR.chestDown, chestFront + OHR.chestFwd)),
    fingers: both(() => new THREE.Vector3(0, 0.35, 1).normalize()),
    palm: both((_, sx) => new THREE.Vector3(-sx, 0, 0)),
    pole: both((sd, sx) => S0[sd].clone().add(new THREE.Vector3(sx * 25, -15, -5))),
  };
  fitGap(A, OHR.palmGap, 0, 0);
  // B: lòng bàn tay hướng ra trước, ngón chĩa vào nhau, hai tay cạnh nhau trước ngực
  const B: Spec = {
    wrist: both((sd, sx) => new THREE.Vector3(sx * 12, S0[sd].y - OHR.chestDown + 2, chestFront + OHR.frontFwd)),
    fingers: both((_, sx) => new THREE.Vector3(-sx, 0, 0)),
    palm: both(() => new THREE.Vector3(0, 0, 1)),
    pole: both((sd, sx) => S0[sd].clone().add(new THREE.Vector3(sx * 22, -12, -5))),
  };
  fitGap(B, OHR.fingerGap, 0, 0);
  // C: vươn qua đầu (vai nâng, ngực ưỡn), lòng bàn tay hướng lên, cổ tay trước mặt OHR.fwd cm, tay gần duỗi thẳng
  place(A, 1, OHR.chest);
  const S1 = { Left: rig.pos(arms.Left.arm.name), Right: rig.pos(arms.Right.arm.name) };
  const L = Math.min(arms.Left.l1 + arms.Left.l2, arms.Right.l1 + arms.Right.l2) * OHR.reach;
  const C: Spec = {
    wrist: both((sd, sx) => new THREE.Vector3(sx * 12, S1[sd].y + 50, S1[sd].z + OHR.fwd)),
    fingers: both((_, sx) => new THREE.Vector3(-sx, 0, 0)),
    palm: both(() => new THREE.Vector3(0, 1, 0)),
    pole: both((sd, sx) => S1[sd].clone().add(new THREE.Vector3(sx * 20, 0, -10))),
  };
  for (let it = 0; it < 6; it++) {
    for (const [sd] of SIDES) {
      const w = C.wrist[sd];
      const dx = w.x - S1[sd].x;
      w.set(w.x, S1[sd].y + Math.sqrt(Math.max(L * L - dx * dx - OHR.fwd * OHR.fwd, 1)), S1[sd].z + OHR.fwd);
    }
    place(C, 1, OHR.chest);
    C.wrist.Left.x += OHR.fingerGap / 2 - hand.Left.min(X);
    C.wrist.Right.x += -OHR.fingerGap / 2 - hand.Right.max(X);
  }
  const nl = (a: THREE.Vector3, b: THREE.Vector3, u: number) => a.clone().lerp(b, u).normalize();
  /** Trộn hai tư thế (u: 0 → 1); `apart` tách hai tay theo x, `fwd` đưa ra trước (cm) ở giữa đoạn chuyển. */
  const mix = (p: Spec, q: Spec, u: number, apart: number, fwd: number): Spec => {
    const bump = Math.sin(Math.PI * u);
    return {
      wrist: both((sd, sx) => p.wrist[sd].clone().lerp(q.wrist[sd], u).add(new THREE.Vector3(sx * apart * bump, 0, fwd * bump))),
      fingers: both((sd) => nl(p.fingers[sd], q.fingers[sd], u)),
      palm: both((sd) => nl(p.palm[sd], q.palm[sd], u)),
      pole: both((sd) => p.pole[sd].clone().lerp(q.pole[sd], u)),
    };
  };
  const frame = (t: number) => {
    const ts = t * OHR.dur;
    if (ts < OHR.tA) return place(A, 0, 0);
    if (ts < OHR.tB) return place(mix(A, B, smoothstep((ts - OHR.tA) / (OHR.tB - OHR.tA)), OHR.sep, 0), 0, 0);
    if (ts < OHR.tC) {
      const u = smoothstep((ts - OHR.tB) / (OHR.tC - OHR.tB));
      return place(mix(B, C, u, 0, OHR.bulge), u, OHR.chest * u);
    }
    if (ts < OHR.tBack) {
      const b = breathe(((ts - OHR.tC) / (OHR.tBack - OHR.tC)) * 3);
      const held: Spec = { ...C, wrist: both((sd) => C.wrist[sd].clone().setY(C.wrist[sd].y + OHR.lift * b)) };
      return place(held, 1, OHR.chest + OHR.chestBreath * b);
    }
    const u = smoothstep((ts - OHR.tBack) / (OHR.dur - OHR.tBack));
    return place(mix(C, A, u, OHR.sep, OHR.bulge), 1 - u, OHR.chest * (1 - u));
  };
  return { clip: record(rig, "guided_overhead_reach", OHR.dur, frame), prop: null };
};

/** Da đầu (đỉnh có xương chi phối chính là Head) + pháp tuyến ngoài lấy ở tư thế gốc, đi cứng theo xương Head.
 *  `signedMin(points)`: khoảng cách CÓ DẤU nhỏ nhất từ các điểm tới da đầu gần nhất (âm = lọt vào trong da đầu), tra
 *  bằng lưới băm 3 cm. Phải dựng khi rig ở tư thế gốc. Dùng cho bài nghiêng cổ (tay đặt trên đầu). */
class HeadSurface {
  private readonly mesh: THREE.SkinnedMesh;
  private readonly idx: number[];
  private readonly nLocal: THREE.Vector3[]; // pháp tuyến trong hệ xương Head
  private readonly head: THREE.Object3D;
  constructor(rig: ProceduralRig) {
    const b = bodyVertices(rig.root, (n) => n === "mixamorigHead");
    this.mesh = b.mesh;
    this.idx = b.idx;
    this.head = rig.bone("mixamorigHead");
    this.mesh.updateMatrixWorld(true);
    const nm = new THREE.Matrix3().getNormalMatrix(this.mesh.matrixWorld);
    const qInv = this.head.getWorldQuaternion(new THREE.Quaternion()).invert();
    const na = this.mesh.geometry.attributes.normal;
    this.nLocal = this.idx.map((i) => new THREE.Vector3(na.getX(i), na.getY(i), na.getZ(i)).applyMatrix3(nm).normalize().applyQuaternion(qInv));
  }
  /** Đỉnh da đầu (thế giới) và pháp tuyến ngoài (thế giới) ở tư thế hiện tại. */
  surface(): { p: THREE.Vector3[]; n: THREE.Vector3[] } {
    this.mesh.updateMatrixWorld(true);
    const q = this.head.getWorldQuaternion(new THREE.Quaternion());
    return {
      p: this.idx.map((i) => this.mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(this.mesh.matrixWorld)),
      n: this.nLocal.map((n) => n.clone().applyQuaternion(q)),
    };
  }
  /** Chỉ mục tra cứu của da đầu ở tư thế hiện tại (đỉnh, pháp tuyến, lưới băm 3 cm) — dựng một lần, tra nhiều lần.
   *  Khoá ô là số nguyên (không tạo chuỗi) để tra nhanh. */
  index(): { p: THREE.Vector3[]; n: THREE.Vector3[]; grid: Map<number, number[]> } {
    const { p, n } = this.surface();
    const grid = new Map<number, number[]>();
    p.forEach((q, k) => {
      const kk = HeadSurface.cell(Math.floor(q.x / 3), Math.floor(q.y / 3), Math.floor(q.z / 3));
      const c = grid.get(kk);
      if (c) c.push(k);
      else grid.set(kk, [k]);
    });
    return { p, n, grid };
  }
  private static cell(x: number, y: number, z: number): number {
    return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  }
  signedMin(points: THREE.Vector3[], idx: ReturnType<HeadSurface["index"]> = this.index()): number {
    const { p, n, grid } = idx;
    let m = Infinity;
    for (const pt of points) {
      const cx = Math.floor(pt.x / 3);
      const cy = Math.floor(pt.y / 3);
      const cz = Math.floor(pt.z / 3);
      let best = Infinity;
      let bk = -1;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const c = grid.get(HeadSurface.cell(cx + dx, cy + dy, cz + dz));
            if (c) for (const k of c) {
              const q = p[k];
              const ex = pt.x - q.x;
              const ey = pt.y - q.y;
              const ez = pt.z - q.z;
              const d = ex * ex + ey * ey + ez * ez;
              if (d < best) {
                best = d;
                bk = k;
              }
            }
          }
      if (bk >= 0) {
        const q = p[bk];
        const nn = n[bk];
        m = Math.min(m, (pt.x - q.x) * nn.x + (pt.y - q.y) * nn.y + (pt.z - q.z) * nn.z);
      }
    }
    return m;
  }
}

/** Duỗi thẳng các ngón của bàn tay `side`: mỗi đốt xoay cho thẳng hàng với đốt trước (ngón cái giữ gốc, duỗi hai đốt
 *  ngoài) — để áp phẳng lòng bàn tay (ngón nhân vật gập sẵn sẽ cắm vào bề mặt). */
function flattenFingers(rig: ProceduralRig, side: Side): void {
  const P = (n: string) => rig.pos(`mixamorig${side}${n}`);
  const align = (bone: string, from: THREE.Vector3, to: THREE.Vector3) => {
    const axis = new THREE.Vector3().crossVectors(from, to);
    if (axis.lengthSq() < 1e-10) return;
    rig.rotateAxis(`mixamorig${side}${bone}`, axis, THREE.MathUtils.radToDeg(from.angleTo(to)));
  };
  for (const f of ["Index", "Middle", "Ring", "Pinky"]) {
    align(`Hand${f}1`, P(`Hand${f}2`).sub(P(`Hand${f}1`)), P(`Hand${f}1`).sub(P("Hand")));
    for (const k of [2, 3]) align(`Hand${f}${k}`, P(`Hand${f}${k + 1}`).sub(P(`Hand${f}${k}`)), P(`Hand${f}${k}`).sub(P(`Hand${f}${k - 1}`)));
  }
  for (const k of [2, 3]) align(`HandThumb${k}`, P(`HandThumb${k + 1}`).sub(P(`HandThumb${k}`)), P(`HandThumb${k}`).sub(P(`HandThumb${k - 1}`)));
}

const smoothstep = (u: number) => u * u * (3 - 2 * u);

/** Nghiêng cổ giãn cơ thang về bên `side` ("R": tai phải về vai phải), mỗi clip 15 s = đúng một bên của bước:
 *  vào tư thế 2 s (smoothstep) → giữ 11 s (2 nhịp thở rất nhỏ ±NT.breath°) → về tư thế trung tính 2 s (đầu = cuối).
 *  Tư thế giữ: cổ + đầu nghiêng NT.tilt°; tay cùng bên vòng QUA PHÍA TRÊN đầu, khuỷu cao hướng ra ngoài, lòng bàn tay
 *  (ngón duỗi phẳng) đặt hờ lên thái dương đối diện, gắn cứng theo đầu (không trượt khi giữ); vai đối diện hạ nhẹ;
 *  tay kia buông (dang 5°). Vị trí khuỷu chọn bằng quét góc quanh trục vai – cổ tay sao cho bàn tay, cẳng tay, cánh tay
 *  đều KHÔNG lọt vào da đầu (đo có dấu theo pháp tuyến da đầu) và khe cẳng tay – đầu gần NT.forearmGap. */
const NT = {
  dur: 15, tIn: 2, tOut: 2, tilt: 32, breath: 1.5, neckShare: 0.6,
  // palmGap/lift/templeUp chọn bằng quét tham số trên lưới da: bàn tay, cẳng tay, cánh tay đều không lọt vào da đầu
  palmGap: 0.8, forearmGap: 0.25, depress: 6, freeArmOut: 8, lift: 38,
  // dải độ cao (cm, trên khớp Head) để chọn đỉnh da đặt lòng bàn tay: phía trên bên đầu (đỉnh – thái dương), để cổ tay
  // nằm ngang đỉnh đầu và cẳng tay vắt QUA PHÍA TRÊN đầu (đặt thấp ở thái dương thì khuỷu không lên cao được)
  templeUp: [17, 22] as const,
  handOnHead: true,
};
const guidedNeckTilt = (side: "L" | "R"): Builder => (rig) => {
  const arms = armBones(rig);
  const sx = side === "R" ? -1 : 1; // hướng x của vai phía nghiêng (phải = −x); thái dương đặt tay ở phía −sx
  const hs: Side = side === "R" ? "Right" : "Left"; // tay đặt lên đầu
  const os: Side = side === "R" ? "Left" : "Right"; // tay buông, vai hạ
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tiltSign = side === "R" ? 1 : -1; // quanh +Z: đỉnh đầu sang −x
  rig.apply(zeroPose());
  const head = rig.bone("mixamorigHead");
  const surf = new HeadSurface(rig);
  // đỉnh da thái dương đối diện (tư thế gốc): xa nhất về phía −sx trong dải độ cao templeUp, gần mặt phẳng giữa trước–sau
  const headC = rig.pos("mixamorigHead");
  const s0 = surf.surface();
  let ti = -1;
  for (let k = 0; k < s0.p.length; k++) {
    const q = s0.p[k];
    if (q.y < headC.y + NT.templeUp[0] || q.y > headC.y + NT.templeUp[1] || Math.abs(q.z - headC.z - 1) > 3) continue;
    if (ti < 0 || -sx * q.x > -sx * s0.p[ti].x) ti = k;
  }
  if (ti < 0) throw new Error("Không tìm thấy đỉnh da đầu để đặt tay (dải templeUp)");
  head.updateWorldMatrix(true, false);
  const qh0Inv = head.getWorldQuaternion(new THREE.Quaternion()).invert();
  const templeL = head.worldToLocal(s0.p[ti].clone()); // điểm da (hệ Head)
  const normalL = s0.n[ti].clone().applyQuaternion(qh0Inv); // pháp tuyến ngoài (hệ Head)
  const fingersL = new THREE.Vector3(0, -1, -0.3).normalize().applyQuaternion(qh0Inv); // ngón chĩa xuống phía thái dương
  const handBones = [
    `mixamorig${hs}Arm`, `mixamorig${hs}ForeArm`, `mixamorig${hs}Hand`,
    ...["Thumb", "Index", "Middle", "Ring", "Pinky"].flatMap((f) => [1, 2, 3].map((k) => `mixamorig${hs}Hand${f}${k}`)),
  ];
  const a = arms[hs];
  const handProbe = new SkinProbe(rig.root, (n) => new RegExp(`^mixamorig${hs}Hand`).test(n));
  const foreProbe = new SkinProbe(rig.root, (n) => n === `mixamorig${hs}ForeArm`);
  const upperProbe = new SkinProbe(rig.root, (n) => n === `mixamorig${hs}Arm`);

  /** Tư thế không có tay đặt lên đầu: cổ/đầu nghiêng `deg`, vai đối diện hạ theo u, hai tay buông dang 5°. */
  const basePose = (deg: number, u: number) => {
    rig.apply(zeroPose());
    rig.rotateAxis(BONE.neck, zAxis, tiltSign * deg * NT.neckShare);
    rig.rotateAxis("mixamorigHead", zAxis, tiltSign * deg * (1 - NT.neckShare));
    rig.rotateAxis(`mixamorig${os}Shoulder`, zAxis, (os === "Left" ? -1 : 1) * NT.depress * u);
    // xương đòn bên tay đặt lên đầu nâng lên (khuỷu lên cao được)
    rig.rotateAxis(`mixamorig${hs}Shoulder`, zAxis, (hs === "Left" ? 1 : -1) * NT.lift * u);
    // tay buông dang nhẹ; tay phía vai hạ dang thêm đúng góc hạ vai (vai hạ không kéo cánh tay ép vào sườn)
    for (const fs of ["Left", "Right"] as const)
      rig.rotateAxis(`mixamorig${fs}Arm`, zAxis, (fs === "Left" ? 1 : -1) * (NT.freeArmOut + (fs === os ? NT.depress * u : 0)));
  };
  // độ dày phía lòng bàn tay (từ tâm lòng bàn tay tới da xa nhất về phía lòng bàn tay), đo khi ngón đã duỗi
  let palmDepth = 0;
  /** Đặt tay lên đầu ở tư thế đầu hiện tại; khuỷu theo góc `phi` (0 = lên trên, dương = ra phía ngoài vai). */
  const handOnHead = (phi: number) => {
    head.updateWorldMatrix(true, false);
    const qh = head.getWorldQuaternion(new THREE.Quaternion());
    const n = normalL.clone().applyQuaternion(qh);
    const f = fingersL.clone().applyQuaternion(qh);
    const palmAt = head.localToWorld(templeL.clone()).addScaledVector(n, palmDepth + NT.palmGap);
    const wrist = palmAt.clone().addScaledVector(f.clone().sub(n.clone().multiplyScalar(f.dot(n))).normalize(), -4.7);
    const S = rig.pos(a.arm.name);
    const ax = wrist.clone().sub(S).normalize();
    const up = new THREE.Vector3(0, 1, 0).sub(ax.clone().multiplyScalar(ax.y)).normalize();
    // ra phía vai nghiêng (x = sx), chiếu lên mặt phẳng vuông góc trục vai – cổ tay và vuông góc `up`
    const out = new THREE.Vector3(sx, 0, 0).addScaledVector(ax, -ax.x * sx);
    out.addScaledVector(up, -out.dot(up)).normalize();
    const pole = S.clone().lerp(wrist, 0.5).addScaledVector(up, 40 * Math.cos(phi)).addScaledVector(out, 40 * Math.sin(phi));
    reach(rig, a, wrist, pole);
    orientHand(rig, hs, f, n.clone().negate());
    flattenFingers(rig, hs);
  };
  // độ dày lòng bàn tay: đặt thử ở tư thế giữ rồi đo
  basePose(NT.tilt, 1);
  handOnHead(0);
  {
    const c = rig.pos(`mixamorig${hs}Hand`).add(rig.pos(`mixamorig${hs}HandMiddle1`)).multiplyScalar(0.5);
    const toHead = normalL.clone().applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion())).negate();
    palmDepth = Math.max(...handProbe.points().map((p) => p.clone().sub(c).dot(toHead)));
  }
  // quét góc khuỷu ở hai đầu nhịp thở; chọn góc mọi khe ≥ 0 và khe cẳng tay gần forearmGap
  // Tư thế đầu chỉ phụ thuộc mức thở, không phụ thuộc góc khuỷu → chỉ mục da đầu dựng một lần cho mỗi mức thở
  // (chỉ để nhanh; kết quả như tính lại mỗi lần).
  const headIndex = new Map<number, ReturnType<HeadSurface["index"]>>();
  const gapsAt = (phi: number) => {
    let g = { hand: Infinity, fore: Infinity, upper: Infinity };
    for (const extra of [0, NT.breath]) {
      basePose(NT.tilt + extra, 1);
      handOnHead(phi);
      let hi = headIndex.get(extra);
      if (!hi) {
        hi = surf.index();
        headIndex.set(extra, hi);
      }
      g = {
        hand: Math.min(g.hand, surf.signedMin(handProbe.points(), hi)),
        fore: Math.min(g.fore, surf.signedMin(foreProbe.points(), hi)),
        upper: Math.min(g.upper, surf.signedMin(upperProbe.points(), hi)),
      };
    }
    return g;
  };
  let phi = 0;
  let bestScore = Infinity;
  for (let deg = -70; deg <= 70; deg += 5) {
    const r = deg * (Math.PI / 180);
    const g = gapsAt(r);
    const worst = Math.min(g.hand, g.fore, g.upper);
    const score = worst < 0 ? 1000 - worst : Math.abs(g.fore - NT.forearmGap);
    if (score < bestScore) {
      bestScore = score;
      phi = r;
    }
  }
  const frame = (t: number) => {
    const ts = t * NT.dur;
    const u = ts < NT.tIn ? smoothstep(ts / NT.tIn) : ts > NT.dur - NT.tOut ? smoothstep((NT.dur - ts) / NT.tOut) : 1;
    const hold = NT.dur - NT.tIn - NT.tOut;
    const b = ts >= NT.tIn && ts <= NT.dur - NT.tOut ? breathe(((ts - NT.tIn) / hold) * 2) : 0;
    basePose(NT.tilt * u + NT.breath * b, u);
    if (!NT.handOnHead || u <= 0) return;
    const rest = handBones.map((n) => rig.bone(n).quaternion.clone());
    handOnHead(phi);
    if (u < 1) {
      handBones.forEach((n, k) => rig.bone(n).quaternion.copy(rest[k].slerp(rig.bone(n).quaternion, u)));
      rig.root.updateMatrixWorld(true);
    }
  };
  return { clip: record(rig, `guided_neck_tilt_${side.toLowerCase()}`, NT.dur, frame), prop: null };
};

// ── Bài hướng dẫn từng bước — đợt 2 + 3 (khởi động khớp, Tư thế Em bé). Chỉ THÊM, dùng lại hàm sẵn có ──

/** Dang hai tay buông `deg` độ (cánh tay không ép vào sườn). */
function armsOut(rig: ProceduralRig, deg: number): void {
  rig.rotateAxis(BONE.lArm, new THREE.Vector3(0, 0, 1), deg);
  rig.rotateAxis(BONE.rArm, new THREE.Vector3(0, 0, 1), -deg);
}

/** Hai lòng bàn tay áp nhau trước ngực (ngón duỗi, chĩa ra trước – lên), khe `gap` đo trên da; vị trí cổ tay gắn theo
 *  xương Spine2 (đi theo thân khi cúi). Dựng ở tư thế hiện tại của rig (đứng thẳng); trả về hàm đặt tay mỗi khung. */
function palmsAtChest(rig: ProceduralRig, gap: number): () => void {
  const arms = armBones(rig);
  const X = new THREE.Vector3(1, 0, 0);
  const chestBone = rig.bone(BONE.spine2);
  const hand = { Left: new SkinProbe(rig.root, (n) => /^mixamorigLeftHand/.test(n)), Right: new SkinProbe(rig.root, (n) => /^mixamorigRightHand/.test(n)) };
  const front = new SkinProbe(rig.root, (n) => /mixamorig(Spine1|Spine2)$/.test(n)).max(new THREE.Vector3(0, 0, 1));
  const S = { Left: rig.pos(arms.Left.arm.name), Right: rig.pos(arms.Right.arm.name) };
  const wrist = { Left: new THREE.Vector3(6, S.Left.y - 15, front + 9), Right: new THREE.Vector3(-6, S.Right.y - 15, front + 9) };
  const place = (w: Record<Side, THREE.Vector3>) => {
    for (const [sd, sx] of SIDES) {
      const Sw = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], w[sd], Sw.clone().add(new THREE.Vector3(sx * 25, -15, -5)));
      orientHand(rig, sd, new THREE.Vector3(0, 0.35, 1).normalize(), new THREE.Vector3(-sx, 0, 0));
      flattenFingers(rig, sd);
    }
  };
  for (let it = 0; it < 6; it++) {
    place(wrist);
    wrist.Left.x += gap / 2 - hand.Left.min(X);
    wrist.Right.x += -gap / 2 - hand.Right.max(X);
  }
  chestBone.updateWorldMatrix(true, false);
  const local = { Left: chestBone.worldToLocal(wrist.Left.clone()), Right: chestBone.worldToLocal(wrist.Right.clone()) };
  const q0 = chestBone.getWorldQuaternion(new THREE.Quaternion());
  return () => {
    chestBone.updateWorldMatrix(true, false);
    const dq = chestBone.getWorldQuaternion(new THREE.Quaternion()).multiply(q0.clone().invert());
    for (const [sd, sx] of SIDES) {
      const w = chestBone.localToWorld(local[sd].clone());
      const Sw = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], w, Sw.clone().add(new THREE.Vector3(sx * 25, -15, -5)));
      orientHand(rig, sd, new THREE.Vector3(0, 0.35, 1).normalize().applyQuaternion(dq), new THREE.Vector3(-sx, 0, 0).applyQuaternion(dq));
      flattenFingers(rig, sd);
    }
  };
}

/** Khởi động 4 — Gập duỗi khớp gối nhẹ (bước 40 s, lặp nhịp 4 s = 10 lần): hít vào chùng gối hạ hông KB.drop cm (thân
 *  hơi cúi, hông lùi nhẹ như sắp ngồi ghế), dừng ngắn, thở ra đứng thẳng. Bàn chân giữ cố định (plantFoot), hai lòng
 *  bàn tay áp nhau trước ngực (lời hướng dẫn: "tay đặt nhẹ lên đùi hoặc trước ngực"). */
const KB = { dur: 4, drop: 12, back: 5, lean: 12, gap: 0.6 };
const guidedKneeBend: Builder = (rig) => {
  const feet = standingFeet(rig);
  rig.apply(zeroPose());
  const hands = palmsAtChest(rig, KB.gap);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const frame = (t: number) => {
    const u = phased(t, 0.42, 0.55, 0.95);
    pose.pitch = KB.lean * u;
    pose.offset.set(0, -KB.drop * u, -KB.back * u);
    pose.angles = {};
    rig.apply(pose);
    for (const s of ["L", "R"] as const) plantFoot(rig, pose, s, feet[s].ankle, feet[s].ballY, [-100, 10]);
    hands();
  };
  return { clip: record(rig, "guided_knee_bend", KB.dur, frame), prop: null };
};

/** Giãn cơ 4 — Tư thế Em bé (bước 30 s): 0–4 s từ ngồi quỳ trên gót (thân thẳng, hai tay đặt trên đùi) gập người về
 *  trước, hai tay vươn ra trước đặt úp xuống sàn, trán xuống gần sàn (CP.forehead cm); 4–27 s giữ, 4 nhịp thở (hít: lưng
 *  nhô nhẹ); 27–30 s về ngồi quỳ (đầu = cuối). Cẳng chân nằm ngang trên sàn, đùi đứng yên suốt clip (khớp háng cố định,
 *  chỉ thân + góc háng đổi) → gối, bàn chân không trượt; hai gối mở CP.knees° mỗi bên (thân nằm giữa hai đùi).
 *  Xấp xỉ: không dựng hai ngón chân cái chạm nhau; gối gập CP.knee° (mông cách gót một chút, không ngồi hẳn lên gót). */
const CP = { dur: 30, tIn: 4, tOut: 3, knee: 140, knees: 18, flex: [14, 10, 8] as const, neck: 18, forehead: 1.5, breath: 3, reachFwd: 0.92 };
const guidedChildPose: Builder = (rig) => {
  const arms = armBones(rig);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const shin = new SkinProbe(rig.root, (n) => /mixamorig(Left|Right)(Leg|Foot|Toe)/.test(n) && !/UpLeg/.test(n));
  const headSkin = new SkinProbe(rig.root, (n) => n === "mixamorigHead");
  const thighSkin = { Left: new SkinProbe(rig.root, (n) => n === "mixamorigLeftUpLeg"), Right: new SkinProbe(rig.root, (n) => n === "mixamorigRightUpLeg") };
  const Y = new THREE.Vector3(0, 1, 0);
  const thigh = 90 - CP.knee; // góc đùi (thế giới) để cẳng chân nằm ngang ra sau
  const upMid = () => rig.pos(LEG.L.up).add(rig.pos(LEG.R.up)).multiplyScalar(0.5);
  let U0: THREE.Vector3 | null = null;
  /** Thân nghiêng `pitch`, cột sống gập theo `k`, cổ theo `neckK`, thở `b`; đùi cố định trong không gian. */
  const set = (pitch: number, k: number, neckK: number, b = 0) => {
    const go = () => {
      pose.pitch = pitch;
      pose.angles = {
        [BONE.spine]: CP.flex[0] * k,
        [BONE.spine1]: CP.flex[1] * k + CP.breath * b, // hít vào: lưng nhô
        [BONE.spine2]: CP.flex[2] * k,
        [BONE.neck]: CP.neck * neckK - CP.breath * b, // cổ bù để trán không chúi xuống
      };
      for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].up]: thigh - pitch, [LEG[s].knee]: CP.knee, [LEG[s].foot]: 60 });
      rig.apply(pose);
      rig.rotateAxis(LEG.L.up, Y, CP.knees);
      rig.rotateAxis(LEG.R.up, Y, -CP.knees);
    };
    go();
    if (U0) {
      pose.offset.add(U0.clone().sub(upMid()));
      go();
    }
  };
  set(0, 0, 0);
  pose.offset.y += 0.2 - shin.min();
  set(0, 0, 0);
  U0 = upMid();
  // tay lúc ngồi: lòng bàn tay úp lên mặt đùi (cách da CP.handGap), giữa đùi
  const onThigh = {} as Record<Side, THREE.Vector3>;
  for (const [sd, sx] of SIDES) {
    const s = sx > 0 ? "L" : "R";
    const mid = rig.pos(LEG[s].up).lerp(rig.pos(LEG[s].knee), 0.6);
    onThigh[sd] = mid.clone().setY(thighSkin[sd].maxNear(Y, mid, 9) + 3.5);
  }
  // góc gập thân để trán (da đầu thấp nhất) cách sàn CP.forehead — xét cả lúc thở (cổ bù)
  let lo = 40;
  let hi = 130;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    set(m, 1, 1);
    const a0 = headSkin.min();
    set(m, 1, 1, 1);
    if (Math.min(a0, headSkin.min()) > CP.forehead) lo = m;
    else hi = m;
  }
  const P1 = lo;
  // tay vươn trước: cổ tay trên sàn, trước vai sao cho vai – cổ tay = reachFwd × chiều dài tay
  set(P1, 1, 1);
  const L = (arms.Left.l1 + arms.Left.l2) * CP.reachFwd;
  const tgt = {} as Record<Side, THREE.Vector3>;
  for (const [sd, sx] of SIDES) {
    const S = rig.pos(arms[sd].arm.name);
    const h = S.y - 6;
    tgt[sd] = new THREE.Vector3(S.x + sx * 4, 6, S.z + Math.sqrt(Math.max(L * L - h * h, 1)));
  }
  const palms = new PalmDown(rig, arms, tgt, ["Left", "Right"], 0);
  const frame = (t: number) => {
    const ts = t * CP.dur;
    const u = ts < CP.tIn ? smoothstep(ts / CP.tIn) : ts > CP.dur - CP.tOut ? smoothstep((CP.dur - ts) / CP.tOut) : 1;
    const hold = CP.dur - CP.tIn - CP.tOut;
    const b = ts >= CP.tIn && ts <= CP.dur - CP.tOut ? breathe(((ts - CP.tIn) / hold) * 4) : 0;
    set(P1 * u, u, u, b);
    if (u >= 1) {
      palms.place();
      return;
    }
    // tay đi từ mặt đùi lên trước rồi xuống sàn (vồng lên trên đường thẳng để không quét qua đùi / gối)
    for (const [sd, sx] of SIDES) {
      const w = onThigh[sd].clone().lerp(palms.target[sd], u).add(new THREE.Vector3(0, 14 * Math.sin(Math.PI * u), 0));
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], w, S.clone().add(new THREE.Vector3(sx * 15, 10, -10)));
      orientHand(rig, sd, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)); // ngón chĩa ngang: không chúi xuống sàn khi đáp
    }
  };
  return { clip: record(rig, "guided_child_pose", CP.dur, frame), prop: null };
};

/** Khởi động 5 — Kiễng gót & xoay cổ chân (bước 40 s, HAI clip đổi ở giây 20 — clip 40 s chỉ có 48 khung khoá, quá thưa
 *  cho nhịp nhón 2 s):
 *  - guided_ankle_raise (2 s, lặp 10 lần trong 0–20 s): nhón hai gót 1 giây rồi hạ êm (nhịp như calf_raise: mũi bàn chân
 *    cố định).
 *  - guided_ankle_circle (20 s, chạy một lần trong 20–40 s): nhấc nhẹ chân phải (háng, gối gập) xoay tròn cổ chân 2 vòng,
 *    hạ; rồi chân trái. Xấp xỉ: xoay cổ chân = gập / duỗi (trục X) + nghiêng trong / ngoài (trục Z) lệch pha; không dồn
 *    trọng tâm sang chân trụ. */
const AR = { raise: 28, lift: 22, liftKnee: 45, circle: 15, circles: 2 };
const guidedAnkleRaise: Builder = (rig) => {
  rig.apply(zeroPose());
  const ballL0 = rig.pos(BONE.lToe);
  const ballR0 = rig.pos(BONE.rToe);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const frame = (t: number) => {
    const a = AR.raise * phased(t, 0.35, 0.5, 0.85);
    pose.angles = { [BONE.lFoot]: a, [BONE.rFoot]: a, [BONE.lToe]: -a, [BONE.rToe]: -a };
    pose.offset.set(0, 0, 0);
    rig.apply(pose);
    pose.offset = ballL0.clone().sub(rig.pos(BONE.lToe)).add(ballR0.clone().sub(rig.pos(BONE.rToe))).multiplyScalar(0.5);
    rig.apply(pose);
    armsOut(rig, 6);
  };
  return { clip: record(rig, "guided_ankle_raise", 2, frame), prop: null };
};
const guidedAnkleCircle: Builder = (rig) => {
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const frame = (t: number) => {
    const ts = t * 20;
    const s = ts < 10 ? "R" : "L";
    const tl = ts % 10;
    const lu = tl < 1 ? smoothstep(tl) : tl > 9 ? smoothstep(10 - tl) : 1; // nhấc / hạ chân 1 s
    const c = tl > 1.5 && tl < 8.5 ? smoothstep(Math.min(1, (tl - 1.5) / 0.5, (8.5 - tl) / 0.5)) : 0; // biên độ vào / ra mượt
    const ph = ((tl - 1.5) / 7) * AR.circles * 2 * Math.PI;
    // mũi chân hếch nhẹ (−8°) khi nhấc / hạ để không chạm sàn trước gót
    pose.angles = { [LEG[s].up]: -AR.lift * lu, [LEG[s].knee]: AR.liftKnee * lu, [LEG[s].foot]: -8 * lu * (1 - c) + AR.circle * c * Math.sin(ph) };
    rig.apply(pose);
    rig.rotateAxis(LEG[s].foot, new THREE.Vector3(0, 0, 1), (s === "R" ? -1 : 1) * AR.circle * c * Math.cos(ph));
    armsOut(rig, 6);
  };
  return { clip: record(rig, "guided_ankle_circle", 20, frame), prop: null };
};

/** Khởi động 1 — Xoay cổ nửa vòng trước (hình chữ U, 6 s một lượt trái → phải → trái, lặp 5 lượt trong 30 s): cằm cúi về
 *  ngực ở giữa, lăn đầu sang vai trái rồi vai phải; không ngửa cổ ra sau. Vai giữ yên, tay buông. */
const NR = { dur: 6, side: 32, flex: 12, sideFlex: 6, neckShare: 0.6 }; // flex 24 / 18 / 14 → cằm lún vào ngực 0,9 / 0,7 / 0,53 cm
const guidedNeckRoll: Builder = (rig) => {
  const X = new THREE.Vector3(1, 0, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const frame = (t: number) => {
    const sw = Math.sin(2 * Math.PI * t); // −1 vai phải … +1 vai trái
    const lat = NR.side * sw; // + = về vai trái (đỉnh đầu sang +x)
    const flex = NR.sideFlex + (NR.flex - NR.sideFlex) * (1 - sw * sw); // giữa: cúi sâu nhất
    rig.apply(zeroPose());
    armsOut(rig, 6);
    for (const [b, share] of [[BONE.neck, NR.neckShare], ["mixamorigHead", 1 - NR.neckShare]] as const) {
      rig.rotateAxis(b, X, flex * share);
      rig.rotateAxis(b, Z, -lat * share);
    }
  };
  return { clip: record(rig, "guided_neck_roll", NR.dur, frame), prop: null };
};

/** Khởi động 2 — Xoay vai mở lồng ngực, đầu ngón tay đặt lên mỏm vai (5 s một vòng, lặp 3 vòng / 15 s; hai clip chiều
 *  thuận / ngược đổi ở giây 15 — 15 chia hết cho 5 nên lúc đổi, clip 1 ở đúng khung đầu = điểm xuất phát clip 2).
 *  Khuỷu chạy trên mặt cầu quanh khớp vai (bán kính = cánh tay), qua 4 điểm: hạ bên sườn → nâng lên trước (khuỷu
 *  trước ngực ngang vai, ngang cằm/ngực — không khép sát hơn: cánh tay chéo vào ngực bị ép vào thân) → lên cao (chếch ra ngoài, cẳng tay không sát tai) → kéo ra sau (mở ngực, bả vai
 *  khép SR.retract°) → hạ. Bàn tay (ngón duỗi phẳng) chĩa về mỏm vai; khuỷu gập trong [SR.flexMin, SR.flexMax] (gập hết
 *  làm cẳng tay / bàn tay xuyên cánh tay): mỗi khung chia đôi góc gập để đầu ngón cách mỏm vai SR.gap, ngoài khoảng thì
 *  kẹp góc → bàn tay lơ lửng xa hơn. Cẳng tay gập về phía mỏm vai. Không quét tham số nặng. */
const SR = {
  // nới sau 4 lần chỉnh (ưu tiên không xuyên): gập 120–140° + khe 1 cm → bàn tay / cẳng tay đè vào cánh tay 3,6–3,8 cm
  dur: 5, gap: 2.0, retract: 8, flexMin: 110, flexMax: 128, outBias: 8,
  // hướng cánh tay (từ khớp vai tới khuỷu) ở 4 điểm, x tính về phía ngoài vai (nhân sx)
  down: [0.58, -0.81, 0.0], front: [-0.1, 0.22, 0.97], up: [0.45, 0.88, 0.15], back: [0.72, 0.15, -0.68],
};
const guidedShoulderRoll = (dir: 1 | -1): Builder => (rig) => {
  const arms = armBones(rig);
  const Y = new THREE.Vector3(0, 1, 0);
  rig.apply(zeroPose());
  // mỏm vai: đỉnh da cao nhất của vùng vai (Shoulder / Arm) gần khớp vai, ghi trong hệ xương đòn (đi theo khi khép vai)
  const acro = {} as Record<Side, { bone: THREE.Object3D; local: THREE.Vector3 }>;
  const handLen = {} as Record<Side, number>;
  for (const [sd] of SIDES) {
    const S = rig.pos(arms[sd].arm.name);
    const sk = new SkinProbe(rig.root, (n) => n === `mixamorig${sd}Shoulder` || n === `mixamorig${sd}Arm`);
    const top = sk.maxNear(Y, S.clone().add(new THREE.Vector3(0, 4, 0)), 7);
    const bone = rig.bone(`mixamorig${sd}Shoulder`);
    bone.updateWorldMatrix(true, false);
    acro[sd] = { bone, local: bone.worldToLocal(new THREE.Vector3(S.x, top, S.z)) };
    // chiều dài bàn tay khi duỗi ngón: cổ tay → đầu ngón giữa (+ 1 cm da đầu ngón)
    flattenFingers(rig, sd);
    handLen[sd] = rig.pos(`mixamorig${sd}Hand`).distanceTo(rig.pos(`mixamorig${sd}HandMiddle4`)) + 1;
  }
  const v3 = (a: number[], sx: number) => new THREE.Vector3(a[0] * sx, a[1], a[2]);
  const frame = (t: number) => {
    const ph = 2 * Math.PI * t * dir; // dir = 1: hạ → trước → cao → sau → hạ
    const c = Math.cos(ph);
    const sn = Math.sin(ph);
    const back = Math.max(0, -sn); // 0 → 1 ở pha ra sau
    rig.apply(zeroPose());
    for (const [sd, sx] of SIDES) rig.rotateAxis(`mixamorig${sd}Shoulder`, Y, sx * SR.retract * back); // khép bả vai
    for (const [sd, sx] of SIDES) {
      const P = [SR.down, SR.front, SR.up, SR.back].map((d) => v3(d, sx));
      const A = P[0].clone().add(P[1]).add(P[2]).add(P[3]).multiplyScalar(0.25);
      const B = P[0].clone().sub(P[2]).multiplyScalar(0.5);
      const C = P[1].clone().sub(P[3]).multiplyScalar(0.5);
      const d = A.add(B.multiplyScalar(c)).add(C.multiplyScalar(sn)).normalize(); // ph đã mang chiều dir
      const a = arms[sd];
      const S = rig.pos(a.arm.name);
      const E = S.clone().addScaledVector(d, a.l1);
      aim(a.arm, a.fore, E);
      // cẳng tay gập trong mặt phẳng (khuỷu → vai, khuỷu → mỏm vai); góc gập chia đôi để đầu ngón cách mỏm vai SR.gap
      acro[sd].bone.updateWorldMatrix(true, false);
      const ac = acro[sd].bone.localToWorld(acro[sd].local.clone());
      const u = S.clone().sub(E).normalize();
      // hướng gập: phần vuông góc trục khuỷu → vai của (mỏm vai − khuỷu) + thiên hướng ra ngoài (x = sx·SR.outBias):
      // thiếu thiên hướng thì ở pha lên cao cẳng tay gập vào trong, bàn tay qua đầu. (x không bao giờ song song trục vì
      // cánh tay không dang ngang hẳn → hướng gập liên tục, không đổi chiều)
      let v = ac.clone().sub(E).add(new THREE.Vector3(sx * SR.outBias, 0, 0));
      v.addScaledVector(u, -v.dot(u));
      if (v.lengthSq() < 1e-6) v = new THREE.Vector3(sx, 0, 0).addScaledVector(u, -u.x * sx);
      v.normalize();
      const wristAt = (flex: number) => {
        const al = THREE.MathUtils.degToRad(180 - flex); // góc trong ở khuỷu
        return E.clone().addScaledVector(u, a.l2 * Math.cos(al)).addScaledVector(v, a.l2 * Math.sin(al));
      };
      const need = (flex: number) => wristAt(flex).distanceTo(ac) - (handLen[sd] + SR.gap); // > 0: còn xa → gập thêm
      let lo = SR.flexMin;
      let hi = SR.flexMax;
      if (need(lo) <= 0) hi = lo;
      else if (need(hi) >= 0) lo = hi;
      else
        for (let i = 0; i < 20; i++) {
          const m = (lo + hi) / 2;
          if (need(m) > 0) lo = m;
          else hi = m;
        }
      const W = wristAt((lo + hi) / 2);
      aim(a.fore, a.hand, W);
      const f = ac.clone().sub(W).normalize();
      orientHand(rig, sd, f, new THREE.Vector3(0, -1, 0).sub(f.clone().multiplyScalar(-f.y)).normalize());
      flattenFingers(rig, sd);
    }
  };
  return { clip: record(rig, dir > 0 ? "guided_shoulder_roll_a" : "guided_shoulder_roll_b", SR.dur, frame), prop: null };
};

/** Khởi động 3 — Xoay hông vòng tròn, tay chống hông (3 s một vòng, lặp 5 vòng / 15 s; hai clip chiều kim đồng hồ /
 *  ngược nhìn từ trên xuống, đổi ở giây 15).
 *  - Đứng: cổ chân cách nhau 2·HC.stance cm (≈ bề rộng vai), mũi chân hướng thẳng trước; bàn chân cố định suốt clip
 *    (IK hai đoạn bằng `reach` đưa cổ chân về chỗ, hướng bàn chân giữ nguyên). Hông hạ HC.drop (tự tính để chân với tới
 *    bàn chân ở mọi điểm của vòng) → gối hơi chùng.
 *  - Khung chậu dịch theo vòng tròn ngang bán kính HC.r cm; cột sống nghiêng bù HC.comp phần để vai, đầu tương đối yên.
 *  - Tay chống hông: lòng bàn tay áp hai bên eo (khe HC.gap đo trên da), bốn ngón chĩa trước – xuống, ngón cái xoay ra
 *    sau, khuỷu chĩa ra hai bên; bàn tay gắn theo xương Hips (đi theo hông, không trượt). */
// gap: khe giữa điểm trong cùng của bàn tay và da eo. Ngón cái xoay ra sau nên gap 0 không xuyên; lòng bàn tay (phẳng) vẫn
// cách eo (cong) ~2 cm. stance 20 → cổ chân cách nhau 40 cm (khớp vai 30, da vai ~44).
const HC = { dur: 3, r: 13, stance: 20, comp: 0.6, gap: 0, reach: 0.985, elbowOut: 34 };
const guidedHipCircle = (dir: 1 | -1): Builder => (rig) => {
  const arms = armBones(rig);
  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  rig.apply(zeroPose());
  // chân: cổ chân đặt ở ±HC.stance, bàn chân xoay cho mũi chân hướng trước (giữ nguyên độ cao / chiều trước – sau)
  const legs = (["L", "R"] as const).map((s) => {
    const up = rig.bone(LEG[s].up);
    const kn = rig.bone(LEG[s].knee);
    const ft = rig.bone(LEG[s].foot);
    const sx = s === "L" ? 1 : -1;
    const ankle0 = rig.pos(ft.name);
    const toe = rig.pos(s === "L" ? BONE.lToe : BONE.rToe);
    const yaw = -Math.atan2(toe.x - ankle0.x, toe.z - ankle0.z); // xoay quanh Y để mũi chân hướng +Z
    const q = new THREE.Quaternion().setFromAxisAngle(Y, yaw).multiply(ft.getWorldQuaternion(new THREE.Quaternion()));
    const a = { arm: up, fore: kn, hand: ft, l1: rig.pos(up.name).distanceTo(rig.pos(kn.name)), l2: rig.pos(kn.name).distanceTo(ankle0) };
    return { s, sx, a, ankle: ankle0.clone().setX(sx * HC.stance), q, hip0: rig.pos(up.name) };
  });
  // hạ hông vừa đủ để khớp háng → cổ chân ≤ reach × chiều dài chân ở mọi điểm của vòng (giải trực tiếp, không quét)
  let drop = 0;
  for (let k = 0; k < 16; k++) {
    const ph = (k / 16) * 2 * Math.PI;
    const off = new THREE.Vector3(HC.r * Math.sin(ph), 0, HC.r * Math.cos(ph)); // cùng vòng với frame (tâm = tư thế gốc)
    for (const g of legs) {
      const h = g.hip0.clone().add(off);
      const L = (g.a.l1 + g.a.l2) * HC.reach;
      const dxz = Math.hypot(h.x - g.ankle.x, h.z - g.ankle.z);
      const need = h.y - g.ankle.y - Math.sqrt(Math.max(L * L - dxz * dxz, 0));
      drop = Math.max(drop, need);
    }
  }
  // tay chống hông: điểm da eo hai bên (cao hơn khớp háng 10 cm)
  const hips = rig.bone(BONE.hips);
  const torso = new SkinProbe(rig.root, (n) => /mixamorig(Hips|Spine|Spine1)$/.test(n));
  const handProbe = { Left: new SkinProbe(rig.root, (n) => /^mixamorigLeftHand/.test(n)), Right: new SkinProbe(rig.root, (n) => /^mixamorigRightHand/.test(n)) };
  const waistY = rig.pos(LEG.L.up).y + 10;
  const waistZ = rig.pos(BONE.hips).z;
  const fingers = new THREE.Vector3(0, -0.45, 1).normalize();
  /** Ngón cái xoay ra sau – xuống (thẳng hàng hai đốt ngoài theo hướng `to`). */
  const thumbBack = (sd: Side) => {
    const P = (n: string) => rig.pos(`mixamorig${sd}${n}`);
    const to = new THREE.Vector3(0, -0.5, -1).normalize();
    const cur = P("HandThumb2").sub(P("HandThumb1")).normalize();
    const axis = new THREE.Vector3().crossVectors(cur, to);
    if (axis.lengthSq() > 1e-8) rig.rotateAxis(`mixamorig${sd}HandThumb1`, axis, THREE.MathUtils.radToDeg(cur.angleTo(to)));
  };
  const placeHands = (w: Record<Side, THREE.Vector3>) => {
    for (const [sd, sx] of SIDES) {
      const S = rig.pos(arms[sd].arm.name);
      reach(rig, arms[sd], w[sd], S.clone().add(new THREE.Vector3(sx * HC.elbowOut, -12, -12)));
      orientHand(rig, sd, fingers, new THREE.Vector3(-sx, 0, 0));
      flattenFingers(rig, sd);
      thumbBack(sd);
    }
  };
  const wrist = {} as Record<Side, THREE.Vector3>;
  for (const [sd, sx] of SIDES) {
    const edge = torso.maxNear(new THREE.Vector3(sx, 0, 0), new THREE.Vector3(sx * 15, waistY, waistZ), 6);
    wrist[sd] = new THREE.Vector3(sx * (edge + 2), waistY, waistZ).addScaledVector(fingers, -4.7);
  }
  for (let it = 0; it < 5; it++) {
    placeHands(wrist);
    for (const [sd, sx] of SIDES) {
      const inner = sx > 0 ? handProbe.Left.min(X) : -handProbe.Right.max(X);
      const edge = torso.maxNear(new THREE.Vector3(sx, 0, 0), new THREE.Vector3(sx * inner, waistY, waistZ), 8);
      wrist[sd].x += sx * (edge + HC.gap - inner);
    }
  }
  hips.updateWorldMatrix(true, false);
  const local = { Left: hips.worldToLocal(wrist.Left.clone()), Right: hips.worldToLocal(wrist.Right.clone()) };
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const trunk = rig.pos(BONE.neck).distanceTo(rig.pos(BONE.hips));
  const frame = (t: number) => {
    // (x, z) = r·(sin, cos): góc tăng là quay dương quanh +Y = NGƯỢC chiều kim đồng hồ nhìn từ trên xuống → dir = 1 (chiều
    // kim đồng hồ) dùng góc giảm
    const ph = -2 * Math.PI * t * dir;
    const ox = HC.r * Math.sin(ph);
    const oz = HC.r * Math.cos(ph);
    pose.offset.set(ox, -drop, oz);
    pose.angles = {};
    rig.apply(pose);
    // cột sống nghiêng bù (chia đều 3 đốt) để vai / đầu ít dịch theo hông
    const side = THREE.MathUtils.radToDeg(Math.atan2(ox, trunk)) * HC.comp;
    const fwd = THREE.MathUtils.radToDeg(Math.atan2(oz, trunk)) * HC.comp;
    for (const b of [BONE.spine, BONE.spine1, BONE.spine2]) {
      rig.rotateAxis(b, Z, side / 3); // hông sang +x → thân nghiêng về −x (quanh +Z: đỉnh sang −x)
      rig.rotateAxis(b, X, -fwd / 3); // hông ra trước → thân ngả ra sau
    }
    for (const g of legs) {
      const knee = rig.pos(g.a.fore.name);
      reach(rig, g.a, g.ankle, knee.clone().add(new THREE.Vector3(g.sx * 6, 0, 30)));
      const f = g.a.hand;
      f.quaternion.copy(f.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(g.q));
      f.updateMatrixWorld(true);
    }
    hips.updateWorldMatrix(true, false);
    placeHands({ Left: hips.localToWorld(local.Left.clone()), Right: hips.localToWorld(local.Right.clone()) });
  };
  return { clip: record(rig, dir > 0 ? "guided_hip_circle_cw" : "guided_hip_circle_ccw", HC.dur, frame), prop: null };
};

const MOVES: Record<MoveId, Builder> = {
  db_curl: dbCurl,
  band_row: bandRow,
  band_chest_press: bandChestPress,
  db_rdl: dbRdl,
  jump_squat: jumpSquat,
  overhead_triceps_ext: overheadTriceps,
  dead_bug: deadBug,
  db_floor_press: dbFloorPress,
  bench_db_press: benchDbPress,
  barbell_bench_press: barbellBenchPress,
  deadlift,
  wall_pushup: wallPushup,
  cat_cow: catCow,
  bird_dog: birdDog,
  db_row_supported: dbRowSupported,
  kb_swing: kbSwing,
  seated_leg_curl: seatedLegCurl,
  lat_pulldown: latPulldown,
  leg_press: legPress,
  bench_dip: benchDip,
  band_pullup_row: invertedRow,
  pull_up: pullUp,
  dip: parallelDip,
  guided_cat_cow: guidedCatCow,
  guided_overhead_reach: guidedOverheadReach,
  guided_neck_tilt_r: guidedNeckTilt("R"),
  guided_neck_tilt_l: guidedNeckTilt("L"),
  guided_knee_bend: guidedKneeBend,
  guided_child_pose: guidedChildPose,
  guided_ankle_raise: guidedAnkleRaise,
  guided_ankle_circle: guidedAnkleCircle,
  guided_neck_roll: guidedNeckRoll,
  guided_shoulder_roll_a: guidedShoulderRoll(1),
  guided_shoulder_roll_b: guidedShoulderRoll(-1),
  guided_hip_circle_cw: guidedHipCircle(1),
  guided_hip_circle_ccw: guidedHipCircle(-1),
};

export const MOVE_IDS = Object.keys(MOVES) as MoveId[];

export function isMoveId(id: string): id is MoveId {
  return Object.prototype.hasOwnProperty.call(MOVES, id);
}

/** Dựng clip (+ dụng cụ nếu withProps) cho bài `id`; nhân vật phải ở ma trận đơn vị. */
export function buildMove(
  id: MoveId,
  character: THREE.Object3D,
  baseClip: THREE.AnimationClip,
  withProps: boolean,
): MoveResult {
  const rig = new ProceduralRig(character, baseClip);
  const res = MOVES[id](rig, baseClip, withProps);
  if (res.prop) res.prop.clip = res.clip;
  return res;
}
