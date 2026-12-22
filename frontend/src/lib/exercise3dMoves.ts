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

/** Duỗi tay sau qua đầu: khuỷu cố định trên vai cạnh đầu, cẳng tay hạ ra sau đầu 5°→80° rồi duỗi lên; hai tay cầm một tạ. */
const overheadTriceps: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  rig.apply(zeroPose());
  const geo = {} as Record<Side, { E: THREE.Vector3; dxIn: number; r: number; sx: number }>;
  for (const [side, sx] of SIDES) {
    const a = arms[side];
    const S = rig.pos(a.arm.name);
    const E = S.clone().add(new THREE.Vector3(sx * 0.4, 1, 0.4).normalize().multiplyScalar(a.l1)); // cánh tay dựng, mở và ra trước đầu
    const dxIn = Math.abs(E.x) - 4.5; // hai cổ tay gặp nhau quanh tạ (x ±4,5)
    geo[side] = { E, dxIn, r: Math.sqrt(Math.max(a.l2 * a.l2 - dxIn * dxIn, 1)), sx };
  }
  const handAt = (side: Side, phiDeg: number) => {
    const { E, dxIn, r, sx } = geo[side];
    const phi = THREE.MathUtils.degToRad(phiDeg);
    return E.clone().add(new THREE.Vector3(-sx * dxIn, r * Math.cos(phi), -r * Math.sin(phi)));
  };
  const frame = (t: number) => {
    const phi = 5 + 75 * phased(t, 0.4, 0.52, 0.88);
    rig.apply(zeroPose());
    for (const [side] of SIDES) {
      const H = handAt(side, phi);
      const S = rig.pos(arms[side].arm.name);
      const pole = geo[side].E.clone().add(geo[side].E.clone().sub(S.clone().add(H).multiplyScalar(0.5)));
      reach(rig, arms[side], H, pole);
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    const hMid = palm(rig, "Left").add(palm(rig, "Right")).multiplyScalar(0.5);
    const eMid = geo.Left.E.clone().add(geo.Right.E).multiplyScalar(0.5);
    const f = hMid.clone().sub(eMid).normalize(); // hướng cẳng tay (khuỷu → tay)
    const topHead = hMid.clone().addScaledVector(f, 2);
    const center = topHead.clone().addScaledVector(f, -(DB.handleLen / 2 + DB.headLen / 2));
    const d = dumbbell("dumbbell_overhead");
    attachAt(rig.bone("mixamorigLeftHand"), d, center, f);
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
function plantFoot(rig: ProceduralRig, pose: Pose, side: "L" | "R", ankle: THREE.Vector3, ballY: number, hipRange: [number, number]): void {
  const b = LEG[side];
  solve(
    rig,
    pose,
    [
      { bone: b.up, min: hipRange[0], max: hipRange[1] },
      { bone: b.knee, min: 0, max: 125 },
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

/** Deadlift: thanh từ sàn (bánh tạ chạm sàn) lên ngang đùi; bàn chân cố định (IK); tay thẳng nắm thanh ngoài gối. */
const deadlift: Builder = (rig, _base, withProps) => {
  const arms = armBones(rig);
  const feet = standingFeet(rig);
  const pose: Pose = { pitch: 0, offset: new THREE.Vector3(), angles: {} };
  const zBar0 = (feet.L.ankle.z + rig.pos(BONE.lToe).z) / 2 + 1; // trên giữa bàn chân
  const GRIP = 27;
  const legsAt = (dy: number, dz: number, pitch: number, seed = false) => {
    pose.pitch = pitch;
    pose.offset.set(0, dy, dz);
    if (seed) {
      // khởi đầu gần nghiệm: gập hông ngược góc nghiêng thân, gối gập
      for (const s of ["L", "R"] as const) {
        pose.angles[LEG[s].up] = -pitch - 35;
        pose.angles[LEG[s].knee] = 60;
        pose.angles[LEG[s].foot] = 15;
      }
    }
    plantFoot(rig, pose, "L", feet.L.ankle, feet.L.ballY, [-120, 30]);
    plantFoot(rig, pose, "R", feet.R.ankle, feet.R.ballY, [-120, 30]);
  };
  // Tư thế đầu (dựng theo hình học chân thật): cẳng chân nghiêng 15° tới trước, đùi nghiêng φ so với phương ngang
  // đi lùi lên tới khớp hông; tìm φ và độ nghiêng thân sao cho vai ngay trên thanh và tay thẳng chạm thanh ở sàn.
  const shoulder = () => rig.pos("mixamorigLeftArm").add(rig.pos("mixamorigRightArm")).multiplyScalar(0.5);
  const L = (arms.Left.l1 + arms.Left.l2) * 0.97;
  rig.apply(zeroPose());
  const up0 = rig.pos(BONE.lUpLeg);
  const knee0 = rig.pos(BONE.lLeg);
  const ankle0 = feet.L.ankle;
  const shinLen = knee0.distanceTo(ankle0);
  const thighLen = up0.distanceTo(knee0);
  const SHIN_DEG = 15;
  const kneeAt = ankle0.clone().add(
    new THREE.Vector3(0, Math.cos(THREE.MathUtils.degToRad(SHIN_DEG)), Math.sin(THREE.MathUtils.degToRad(SHIN_DEG))).multiplyScalar(shinLen),
  );
  const offsetFor = (phiDeg: number, pitch: number) => {
    const phi = THREE.MathUtils.degToRad(phiDeg);
    const hipAt = kneeAt.clone().add(new THREE.Vector3(0, Math.sin(phi), -Math.cos(phi)).multiplyScalar(thighLen));
    pose.pitch = pitch;
    pose.offset.set(0, 0, 0);
    rig.apply(pose);
    const u = rig.pos(BONE.lUpLeg);
    return new THREE.Vector3(0, hipAt.y - u.y, hipAt.z - u.z);
  };
  const setStart = (phiDeg: number, pitch: number) => {
    const off = offsetFor(phiDeg, pitch);
    legsAt(off.y, off.z, pitch, true);
    return off;
  };
  const shoulderY = 22.5 + Math.sqrt(Math.max(L * L - (GRIP - 15) ** 2 - 9, 1));
  let phi = 30;
  let pitch = 50;
  let lo = 0;
  let hi = 75;
  for (let k = 0; k < 12; k++) {
    phi = (lo + hi) / 2;
    // pitch: vai ở z = thanh + 3
    let plo = 10;
    let phi2 = 88;
    for (let j = 0; j < 12; j++) {
      pitch = (plo + phi2) / 2;
      setStart(phi, pitch);
      if (shoulder().z < zBar0 + 3) plo = pitch;
      else phi2 = pitch;
    }
    if (shoulder().y < shoulderY) lo = phi; // vai thấp quá → nâng hông (đùi dốc hơn)
    else hi = phi;
  }
  const off0 = setStart(phi, pitch);
  const start = { dy: off0.y, dz: off0.z, pitch };
  rig.apply(zeroPose());
  const lockY = shoulder().y - Math.sqrt(L * L - (GRIP - 15) ** 2) + 1;
  const zLock = zBar0 + 9;
  const frame = (t: number) => {
    const u = phased(t, 0.38, 0.5, 0.88);
    const a = steep(Math.min(1, u / 0.7)); // chân duỗi trước
    const b = steep(Math.max(0, (u - 0.15) / 0.85)); // thân dựng sau
    legsAt(start.dy * (1 - a), start.dz * (1 - a), start.pitch * (1 - b), t === 0);
    const bar = new THREE.Vector3(0, 22.5 + (lockY - 22.5) * u, zBar0 + (zLock - zBar0) * u);
    for (const [side, sx] of SIDES) {
      const S = rig.pos(arms[side].arm.name);
      reach(rig, arms[side], new THREE.Vector3(sx * GRIP, bar.y, bar.z), S.clone().add(new THREE.Vector3(sx * 8, -arms[side].l1, -8)));
    }
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    frame(0);
    prop = barInHands(rig);
  }
  return { clip: record(rig, "deadlift", 2.6, frame), prop };
};

/** Chống đẩy tựa tường: thân thẳng nghiêng quanh cổ chân 25°→34°, tay cố định trên tường; bàn chân phẳng cố định. */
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
    const Lr = (arms[side].l1 + arms[side].l2) * 0.96;
    const dx = 22 - Math.abs(S.x);
    const dyH = -5;
    hands[side] = new THREE.Vector3(sx * 22, S.y + dyH, S.z + Math.sqrt(Math.max(Lr * Lr - dx * dx - dyH * dyH, 1)));
  }
  // mặt tường: ngay trước lòng bàn tay ở tư thế đầu (lòng bàn tay áp tường)
  const wristUp = () => {
    // gập cổ tay ra sau ~80°: lòng bàn tay áp tường, ngón tay chĩa lên
    for (const [side] of SIDES) rotateWorld(rig.bone(`mixamorig${side}Hand`), new THREE.Vector3(1, 0, 0), -80);
  };
  for (const [side, sx] of SIDES) reach(rig, arms[side], hands[side], rig.pos(arms[side].arm.name).add(new THREE.Vector3(sx * 18, -22, 0)));
  wristUp();
  // hướng bàn tay (thế giới) ở tư thế đầu: giữ nguyên mọi khung → lòng bàn tay luôn song song mặt tường
  const handQ = {} as Record<Side, THREE.Quaternion>;
  for (const [side] of SIDES) handQ[side] = rig.bone(`mixamorig${side}Hand`).getWorldQuaternion(new THREE.Quaternion());
  const holdHands = () => {
    for (const [side] of SIDES) {
      const h = rig.bone(`mixamorig${side}Hand`);
      const pq = h.parent!.getWorldQuaternion(new THREE.Quaternion());
      h.quaternion.copy(pq.invert().multiply(handQ[side]));
      h.updateMatrixWorld(true);
    }
  };
  const wallZ = palm(rig, "Left").z + 3.5;
  const frame = (t: number) => {
    const u = phased(t, 0.38, 0.5, 0.88);
    lean(A0 + (A1 - A0) * u);
    for (const [side, sx] of SIDES) {
      const S = rig.pos(arms[side].arm.name);
      reach(rig, arms[side], hands[side], S.clone().add(new THREE.Vector3(sx * 18, -22, 0)));
    }
    holdHands();
  };
  let prop: ExerciseProp | null = null;
  if (withProps) {
    const wall = box("wall", 160, 220, 10, new THREE.Vector3(0, 110, wallZ + 5), MAT.wood());
    rig.root.add(wall);
    prop = propBundle(rig.root, [wall]);
  }
  return { clip: record(rig, "wall_pushup", 2.2, frame), prop };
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
