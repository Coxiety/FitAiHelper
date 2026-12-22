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

// ── Đợt 2: nằm ngửa, tạ đòn, tựa tường ───────────────────────────────────────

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

/** Chống đẩy tựa tường: thân thẳng nghiêng quanh cổ chân 25°→34°, bàn tay áp phẳng tường (ngón chĩa lên, lòng bàn tay
 *  hướng tường), cổ tay cố định; mặt tường đặt tại đỉnh da lòng bàn tay xa nhất (đo trên lưới da); bàn chân phẳng cố định. */
const wallPushup: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const feet = standingFeet(rig);
  const ankle0 = feet.L.ankle.clone().add(feet.R.ankle).multiplyScalar(0.5);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const lean = (deg: number) => {
    pose.pitch = deg;
    pose.angles = { [BONE.lFoot]: -deg, [BONE.rFoot]: -deg, [BONE.lToe]: 0, [BONE.rToe]: 0 };
    pose.offset.set(0, 0, 0);
    rig.apply(pose);
    const a = rig.pos(BONE.lFoot).add(rig.pos(BONE.rFoot)).multiplyScalar(0.5);
    pose.offset.copy(ankle0.clone().sub(a));
    rig.apply(pose);
  };
  const A0 = 25;
  const A1 = 34;
  lean(A0);
  const hands = {} as Record<Side, THREE.Vector3>;
  for (const [side, sx] of SIDES) {
    const S = rig.pos(arms[side].arm.name);
    const Lr = (arms[side].l1 + arms[side].l2) * 0.95;
    const dx = 22 - Math.abs(S.x);
    const dyH = -5;
    hands[side] = new THREE.Vector3(sx * 22, S.y + dyH, S.z + Math.sqrt(Math.max(Lr * Lr - dx * dx - dyH * dyH, 1)));
  }
  const place = () => {
    for (const [side, sx] of SIDES) {
      const S = rig.pos(arms[side].arm.name);
      reach(rig, arms[side], hands[side], S.clone().add(new THREE.Vector3(sx * 18, -22, 0)));
      orientHand(rig, side, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1));
    }
  };
  place();
  // Mặt tường = đỉnh da bàn tay (kể cả ngón) xa nhất theo hướng tường ở tư thế đầu
  const { mesh, idx } = bodyVertices(rig.root, (n) => /Hand/.test(n));
  mesh.updateMatrixWorld(true);
  let wallZ = -Infinity;
  const v = new THREE.Vector3();
  for (const i of idx) wallZ = Math.max(wallZ, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).z);
  wallZ += 0.05;
  const frame = (t: number) => {
    lean(A0 + (A1 - A0) * phased(t, 0.38, 0.5, 0.88));
    place();
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    const wall = box("wall", 160, 220, 10, new THREE.Vector3(0, 110, wallZ + 5), MAT.wood());
    rig.root.add(wall);
    prop = propBundle(rig.root, [wall]);
  }
  return { clip: record(rig, "wall_pushup", 2.2, frame), prop };
};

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

/** Cuốn đùi sau ngồi máy: đùi ngang trên ghế, đệm chặn trên đùi gần gối, con lăn sau cổ chân; gối gập 10°→100°. */
const seatedLegCurl: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const SEAT = 52;
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: { [LEG.L.up]: -90, [LEG.R.up]: -90, [LEG.L.knee]: 10, [LEG.R.knee]: 10 } };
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
    const back = new SkinProbe(rig.root, (n) => /mixamorig(Hips|Spine1|Spine2)$/.test(n));
    const thighTop = new SkinProbe(rig.root, (n) => /UpLeg$/.test(n));
    const kneeZ = rig.pos(LEG.L.knee).z;
    const backZ = back.min(new THREE.Vector3(0, 0, 1)) - 0.1;
    const seat = seatBox(backZ - 2, kneeZ - 16, SEAT, backZ, SEAT + 62);
    const padY = thighTop.max(UP) + 0.3;
    seat.add(box("legcurl_thighpad", 46, 6, 10, new THREE.Vector3(0, padY + 3, kneeZ - 8), MAT.wood()));
    rig.root.add(seat);
    // con lăn sau cổ chân, đi theo cẳng chân (cánh tay đòn quay quanh gối)
    const calf = new SkinProbe(rig.root, (n) => /mixamorig(Left|Right)Leg$/.test(n));
    const roller = bar("legcurl_roller", 46, 5, new THREE.Vector3());
    rig.root.add(roller);
    // theo cẳng chân trái (hai chân đối xứng); con lăn đặt giữa hai chân (x = 0)
    const shinFrame = () => {
      const k = rig.pos(LEG.L.knee);
      const a = rig.pos(LEG.L.foot);
      const d = a.clone().sub(k).normalize();
      const n = new THREE.Vector3(1, 0, 0).cross(d).normalize(); // phía bắp chân
      return { a, d, n };
    };
    const { a: a0, d: d0, n: n0 } = shinFrame();
    // bán kính phía sau cẳng chân tại chỗ con lăn (cách cổ chân 4 cm về phía gối), chỉ xét đỉnh quanh đó
    const at0 = a0.clone().addScaledVector(d0, -4);
    const calfR = calf.maxNear(n0, at0, 7) - at0.dot(n0);
    const update = () => {
      rig.root.updateMatrixWorld(true);
      const { a, d, n } = shinFrame();
      roller.position.copy(a.addScaledVector(d, -4).addScaledVector(n, calfR + 5.2).setX(0));
    };
    update();
    prop = propBundle(rig.root, [seat, roller], update);
  }
  return { clip: record(rig, "seated_leg_curl", 2.2, frame), prop };
};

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
    const back = new SkinProbe(rig.root, (n) => /mixamorig(Hips|Spine1)$/.test(n));
    const thigh = new SkinProbe(rig.root, (n) => /UpLeg$/.test(n));
    const kneeZ = rig.pos(LEG.L.knee).z;
    const seat = seatBox(back.min(new THREE.Vector3(0, 0, 1)) - 2, kneeZ - 10, SEAT);
    seat.add(box("lat_kneepad", 46, 6, 10, new THREE.Vector3(0, thigh.max(UP) + 3.3, kneeZ - 8), MAT.wood()));
    rig.root.add(seat);
    const latBar = barbellNoPlates();
    rig.root.add(latBar);
    const cable = new Segment(new THREE.CylinderGeometry(0.4, 0.4, 1, 6), MAT.metal(), "lat_cable");
    rig.root.add(cable.mesh);
    const update = () => {
      rig.root.updateMatrixWorld(true);
      const p = palm(rig, "Left").add(palm(rig, "Right")).multiplyScalar(0.5);
      latBar.position.copy(p);
      cable.set(p.clone().add(new THREE.Vector3(0, 1.5, 0)), new THREE.Vector3(0, 240, p.z));
    };
    update();
    prop = propBundle(rig.root, [seat, latBar, cable.mesh], update);
  }
  return { clip: record(rig, "lat_pulldown", 2.2, frame), prop };
};

function barbellNoPlates(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 120, 12), MAT.metal());
  m.name = "lat_bar";
  m.rotation.z = Math.PI / 2;
  return m;
}

/** Đạp chân máy 45°: tựa lưng ngả, bàn đạp trượt theo ray 45°; bàn chân cố định trên bàn đạp (IK theo mặt bàn đạp). */
const legPress: Builder = (rig, _base, withProps) => {
  const pose: Pose = { pitch: -45, offset: new THREE.Vector3(), angles: {} };
  rig.apply(pose);
  const rail = new THREE.Vector3(0, 1, 1).normalize();
  // tư thế sâu: hông gập 90° so với thân, gối 90°
  for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].up]: -90, [LEG[s].knee]: 90, [LEG[s].foot]: 0 });
  rig.apply(pose);
  // lưng/mông tựa lên mặt phẳng ngả (pháp tuyến ra trước-lên)
  const nBack = new THREE.Vector3(0, 1, 1).normalize().applyAxisAngle(new THREE.Vector3(1, 0, 0), 0); // pháp tuyến tựa lưng
  const nB = new THREE.Vector3(0, Math.sin(THREE.MathUtils.degToRad(45)), Math.cos(THREE.MathUtils.degToRad(45)));
  void nBack;
  const backProbe = new SkinProbe(rig.root, (n) => /mixamorig(Hips|Spine1|Spine2)$/.test(n));
  // mặt tựa đi qua điểm O (gốc), pháp tuyến nB: đặt da lưng thấp nhất theo nB ở 0,1 trên mặt tựa
  pose.offset.addScaledVector(nB, 30 + 0.1 - backProbe.min(nB));
  rig.apply(pose);
  // bàn đạp: mặt phẳng pháp tuyến −rail, đi qua lòng bàn chân ở tư thế sâu
  const soleProbe = new SkinProbe(rig.root, (n) => /(Foot|Toe)/.test(n));
  const plane0 = soleProbe.max(rail) + 0.1; // vị trí mặt bàn đạp theo hướng rail
  const targets = {} as Record<"L" | "R", { ankle: THREE.Vector3; ballD: number; heelD: number }>;
  for (const s of ["L", "R"] as const) {
    const side = s === "L" ? "L" : "R";
    targets[s] = {
      ankle: rig.pos(LEG[s].foot),
      ballD: plane0 - rig.pos(LEG[s].toe).dot(rail),
      heelD: plane0 - rig.heel(side).dot(rail),
    };
  }
  const solveLegs = (shift: number) => {
    for (const s of ["L", "R"] as const) {
      const tA = targets[s].ankle.clone().addScaledVector(rail, shift);
      solve(
        rig,
        pose,
        [
          { bone: LEG[s].up, min: -130, max: 10 },
          { bone: LEG[s].knee, min: 0, max: 120 },
          { bone: LEG[s].foot, min: -45, max: 45 },
        ],
        () => {
          const a = rig.pos(LEG[s].foot);
          return [
            a.y - tA.y,
            a.z - tA.z,
            plane0 + shift - rig.pos(LEG[s].toe).dot(rail) - targets[s].ballD,
            plane0 + shift - rig.heel(s).dot(rail) - targets[s].heelD, // gót cũng giữ trên bàn đạp → bàn chân không xoay trượt
          ];
        },
      );
    }
  };
  // hành trình: tới khi gối còn gập ~12°
  let lo = 0;
  let hi = 60;
  for (let k = 0; k < 14; k++) {
    const m = (lo + hi) / 2;
    solveLegs(m);
    const ok = (pose.angles[LEG.L.knee] ?? 0) > 12 && rig.pos(LEG.L.foot).distanceTo(targets.L.ankle.clone().addScaledVector(rail, m)) < 0.3;
    if (ok) lo = m;
    else hi = m;
  }
  const travel = lo;
  for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].up]: -90, [LEG[s].knee]: 90, [LEG[s].foot]: 0 });
  let shift = 0;
  const frame = (t: number) => {
    shift = travel * (1 - phased(t, 0.34, 0.47, 0.86)); // đạp ra (duỗi) rồi về sâu
    solveLegs(shift);
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const g = new THREE.Group();
    g.name = "prop_legpress";
    const backrest = box("legpress_back", 50, 70, 6, new THREE.Vector3(), MAT.wood());
    backrest.rotation.x = THREE.MathUtils.degToRad(-45);
    // mặt trước tựa lưng nằm trên mặt phẳng nB·p = 30
    const backCenter = rig.pos(BONE.spine1).clone();
    backCenter.addScaledVector(nB, 30 - backCenter.dot(nB) - 3);
    backrest.position.copy(backCenter);
    g.add(backrest);
    const plate = box("legpress_plate", 60, 50, 4, new THREE.Vector3(), MAT.metal());
    plate.rotation.x = THREE.MathUtils.degToRad(-45);
    g.add(plate);
    rig.root.add(g);
    // bàn chân gắn liền bàn đạp → tâm bàn đạp = giữa hai cổ chân hiện tại + độ lệch cố định (đo ở tư thế đầu)
    const ankleMid = () => rig.pos(LEG.L.foot).add(rig.pos(LEG.R.foot)).multiplyScalar(0.5);
    const mid0 = ankleMid();
    const c0 = mid0.clone().addScaledVector(rail, plane0 + shift - mid0.dot(rail) + 2);
    const rel = c0.clone().sub(mid0);
    // khung đỡ dưới tựa lưng (máy không lơ lửng)
    const lowBack = backrest.position.clone();
    g.add(box("legpress_base", 40, Math.max(lowBack.y - 25, 5), 40, new THREE.Vector3(0, Math.max(lowBack.y - 25, 5) / 2, lowBack.z - 10), MAT.metal()));
    const update = () => {
      rig.root.updateMatrixWorld(true);
      plate.position.copy(ankleMid().add(rel));
    };
    update();
    const prop0 = propBundle(rig.root, [g], update);
    prop = Object.assign(prop0, { plate });
  }
  return { clip: record(rig, "leg_press", 2.4, frame), prop };
};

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

/** Burpee: đứng → ngồi xổm đặt tay xuống sàn → bật chân ra sau thành plank → bật chân về → đứng dậy → bật nhảy. */
const burpee: Builder = (rig, base) => {
  const arms = armBones(rig);
  const feet = standingFeet(rig);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const legsPlant = (feetT: { L: THREE.Vector3; R: THREE.Vector3 }, ballY: { L: number; R: number }) => {
    plantFoot(rig, pose, "L", feetT.L, ballY.L, [-135, 30], 145);
    plantFoot(rig, pose, "R", feetT.R, ballY.R, [-135, 30], 145);
  };
  // P1: ngồi xổm sâu, thân nghiêng 65° → vai đủ thấp để tay thẳng chạm sàn trước mũi chân
  const P1 = { pitch: 62, dy: -50, dz: -12 };
  pose.pitch = P1.pitch;
  pose.offset.set(0, P1.dy, P1.dz);
  for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].up]: -100, [LEG[s].knee]: 110, [LEG[s].foot]: -20 });
  legsPlant({ L: feet.L.ankle, R: feet.R.ankle }, { L: feet.L.ballY, R: feet.R.ballY });
  const p1Angles = { ...pose.angles };
  const toeZ = rig.pos(BONE.lToe).z;
  const handT = {} as Record<Side, THREE.Vector3>;
  for (const [sd, sx] of SIDES) handT[sd] = new THREE.Vector3(sx * 20, 6, toeZ + 34); // xa mũi chân: tay không chạm đùi
  const palms = new PalmDown(rig, arms, handT, ["Left", "Right"], 0);
  // P2: plank — thân thẳng, vai trên tay, mũi chân chạm sàn
  const plankAt = (pitch: number) => {
    pose.pitch = pitch;
    for (const s of ["L", "R"] as const) Object.assign(pose.angles, { [LEG[s].up]: 0, [LEG[s].knee]: 0, [LEG[s].foot]: -pitch + 90 - 20 });
    pose.offset.set(0, 0, 0);
    rig.apply(pose);
    const S = rig.pos(arms.Left.arm.name).add(rig.pos(arms.Right.arm.name)).multiplyScalar(0.5);
    const L = (arms.Left.l1 + arms.Left.l2) * 0.95;
    pose.offset.set(0, palms.target.Left.y + L - S.y, palms.target.Left.z - S.z);
    rig.apply(pose);
  };
  let lo = 50;
  let hi = 89;
  for (let k = 0; k < 14; k++) {
    const m = (lo + hi) / 2;
    plankAt(m);
    // nghiêng nhiều hơn (pitch lớn) thì mũi chân cao hơn: tìm pitch để mũi chân vừa chạm sàn
    if (Math.min(rig.pos(BONE.lToe).y, rig.pos(BONE.lToeEnd).y) > 1.5) hi = m;
    else lo = m;
  }
  plankAt(hi);
  for (const s of ["L", "R"] as const) {
    solve(rig, pose, [{ bone: LEG[s].foot, min: -60, max: 60 }], () => [Math.min(rig.pos(LEG[s].toe).y, rig.pos(s === "L" ? BONE.lToeEnd : BONE.rToeEnd).y) - 1]);
  }
  const P2 = { pitch: hi, dy: pose.offset.y, dz: pose.offset.z, angles: { ...pose.angles } };
  const mixAngles = (a: Record<string, number | undefined>, b: Record<string, number | undefined>, w: number) => {
    const out: Record<string, number> = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = (a[k] ?? 0) * (1 - w) + (b[k] ?? 0) * w;
    return out;
  };
  const end = base.duration * 0.9999;
  const frame = (t: number) => {
    const seg = (a: number, b: number) => steep(Math.min(1, Math.max(0, (t - a) / (b - a))));
    if (t < 0.18 || (t >= 0.58 && t < 0.72)) {
      // đứng ↔ ngồi xổm (bàn chân cố định), tay hạ xuống sàn / rời sàn
      const w = t < 0.18 ? seg(0, 0.18) : 1 - seg(0.58, 0.72);
      pose.pitch = P1.pitch * w;
      pose.offset.set(0, P1.dy * w, P1.dz * w);
      pose.angles = mixAngles({}, p1Angles, w);
      legsPlant({ L: feet.L.ankle, R: feet.R.ankle }, { L: feet.L.ballY, R: feet.R.ballY });
      const hang = w < 1;
      for (const [sd, sx] of SIDES) {
        const S = rig.pos(arms[sd].arm.name);
        const hangT = S.clone().add(new THREE.Vector3(sx * 2, -(arms[sd].l1 + arms[sd].l2) * 0.9, 8));
        reach(rig, arms[sd], hang ? lerpV(hangT, palms.target[sd], w) : palms.target[sd], S.clone().add(new THREE.Vector3(sx * 6, 0, -12)));
        if (w > 0.85) orientHand(rig, sd, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
      }
      return;
    }
    if (t < 0.58) {
      // ngồi xổm ↔ plank (tay cố định); khi chuyển, bàn chân bật khỏi sàn theo cung
      const w = t < 0.24 ? 0 : t < 0.36 ? seg(0.24, 0.36) : t < 0.46 ? 1 : 1 - seg(0.46, 0.58);
      const air = (t > 0.24 && t < 0.36) || (t > 0.46 && t < 0.58) ? Math.sin(Math.PI * (t < 0.36 ? (t - 0.24) / 0.12 : (t - 0.46) / 0.12)) : 0;
      pose.pitch = P1.pitch + (P2.pitch - P1.pitch) * w;
      pose.offset.set(0, P1.dy + (P2.dy - P1.dy) * w + 8 * air, P1.dz + (P2.dz - P1.dz) * w);
      pose.angles = mixAngles(p1Angles, P2.angles, w);
      rig.apply(pose);
      if (w === 0) legsPlant({ L: feet.L.ankle, R: feet.R.ankle }, { L: feet.L.ballY, R: feet.R.ballY });
      palms.place();
      return;
    }
    // đứng dậy xong → bật nhảy (pha bay như jump_squat) → tiếp đất đứng
    const fly = t >= 0.72 && t < 0.88 ? (t - 0.72) / 0.16 : 0;
    rig.applyClip(base, end, new THREE.Vector3(0, fly > 0 ? 4 * 20 * fly * (1 - fly) : 0, 0));
    if (fly > 0) {
      rig.rotate(BONE.lFoot, 30 * Math.sin(Math.PI * fly));
      rig.rotate(BONE.rFoot, 30 * Math.sin(Math.PI * fly));
    }
  };
  return { clip: record(rig, "burpee", 3.2, frame), prop: null };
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
  burpee,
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
