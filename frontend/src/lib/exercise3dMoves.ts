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
      const H = S.clone().add(new THREE.Vector3(0, -(a.l1 + a.l2) * 0.96, 15)); // buông gần thẳng, tạ trước đùi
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

const MOVES: Record<MoveId, Builder> = {
  db_curl: dbCurl,
  band_row: bandRow,
  band_chest_press: bandChestPress,
  db_rdl: dbRdl,
  jump_squat: jumpSquat,
  overhead_triceps_ext: overheadTriceps,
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
