/**
 * Bảng bài tập có mô hình 3D làm mẫu (nhân vật + hoạt ảnh Mixamo, file FBX trong public/models/exercises,
 * không commit — xem .gitignore). File này KHÔNG import three để trang tập luyện không phải tải thư viện 3D;
 * viewer (Exercise3DViewer) và bộ dựng hoạt ảnh tự tạo (exercise3dProcedural) được nạp động khi mở modal.
 *
 * Hai loại mục:
 * - "fbx": hoạt ảnh lấy từ file FBX (Mixamo).
 * - "procedural": hoạt ảnh dựng bằng code trên cùng nhân vật (không tải thêm file). `enabled: false` → ẩn nút
 *   "Xem mô hình 3D" của bài đó mà không phải sửa chỗ khác.
 * - `props` (chỉ mục "fbx"): dụng cụ minh họa dựng bằng hình khối three (exercise3dProps.ts). Bật → hiện
 *   `props.note`; `enabled: false` → bài trở về squat thường (không dụng cụ, không đổi clip, hiện `note`).
 */
const MODEL_DIR = "/models/exercises";

/** Nhân vật dùng chung (air_squat.fbx có cả lưới nhân vật lẫn hoạt ảnh squat; các file khác chỉ có hoạt ảnh). */
export const CHARACTER_MODEL_URL = `${MODEL_DIR}/air_squat.fbx`;

/** Bài tự dựng đợt đầu (exercise3dProcedural.ts) và các bài dựng theo đợt sau (exercise3dMoves.ts). */
export type BasicProceduralId = "lunge" | "calf_raise" | "glute_bridge" | "march_in_place";
export type MoveId =
  | "db_curl"
  | "band_row"
  | "band_chest_press"
  | "db_rdl"
  | "jump_squat"
  | "overhead_triceps_ext"
  | "dead_bug"
  | "db_floor_press"
  | "bench_db_press"
  | "barbell_bench_press"
  | "deadlift"
  | "wall_pushup"
  | "cat_cow"
  | "bird_dog"
  | "db_row_supported"
  | "kb_swing"
  | "seated_leg_curl"
  | "lat_pulldown"
  | "leg_press"
  | "bench_dip"
  | "band_pullup_row"
  | "pull_up"
  | "dip"
  | GuidedMoveId;
/** Động tác của bài hướng dẫn từng bước (trang Tập luyện) — KHÔNG có trong EXERCISE_3D, chỉ dùng qua GUIDED_STEP_3D. */
export type GuidedMoveId =
  | "guided_cat_cow"
  | "guided_overhead_reach"
  | "guided_neck_tilt_r"
  | "guided_neck_tilt_l"
  | "guided_knee_bend"
  | "guided_child_pose"
  | "guided_ankle_raise"
  | "guided_ankle_circle"
  | "guided_neck_roll"
  | "guided_shoulder_roll_a"
  | "guided_shoulder_roll_b"
  | "guided_hip_circle_cw"
  | "guided_hip_circle_ccw";
export type ProceduralId = BasicProceduralId | MoveId;
export type PropKind = "chair" | "goblet" | "band";

export type Exercise3DEntry =
  | { kind: "fbx"; animationUrl: string; note?: string; props?: { kind: PropKind; enabled: boolean; note: string } }
  | {
      kind: "procedural";
      procedural: ProceduralId;
      enabled: boolean;
      note: string;
      /** Dụng cụ minh họa của bài tự dựng (exercise3dMoves.ts); enabled: false → chỉ nhân vật. */
      props?: { enabled: boolean };
    };

const PROCEDURAL_NOTE = "Mô phỏng động tác, không phải video thật. Hãy xem thêm video hướng dẫn.";
const MOVE_NOTE = "Mô phỏng động tác, dụng cụ chỉ là minh họa đơn giản, hãy xem thêm video hướng dẫn.";
/** Bài dựng theo đợt (exercise3dMoves.ts): enabled = có nút 3D; props = bật dụng cụ của bài (nếu bài có dụng cụ). */
const move = (id: MoveId, enabled: boolean, props?: boolean, note: string = MOVE_NOTE): Exercise3DEntry => ({
  kind: "procedural",
  procedural: id,
  enabled,
  note,
  ...(props === undefined ? {} : { props: { enabled: props } }),
});
const squatNote = (detail: string) =>
  `Mô phỏng động tác squat cơ bản. ${detail}, hãy xem thêm video hướng dẫn.`;
const propNote = (detail: string) =>
  `Mô phỏng động tác squat. ${detail} trong khung chỉ là minh họa đơn giản, hãy xem thêm video hướng dẫn.`;

/** id bài (CURATED_EXERCISES phía backend) → mô hình. Chỉ bài có trong bảng (và không bị tắt) mới hiện nút 3D. */
export const EXERCISE_3D: Readonly<Record<string, Exercise3DEntry>> = {
  // Hoạt ảnh Mixamo gốc (giữ nguyên hành vi)
  bw_squat: { kind: "fbx", animationUrl: `${MODEL_DIR}/air_squat.fbx` },
  pushup: { kind: "fbx", animationUrl: `${MODEL_DIR}/push_up.fbx` },
  plank: { kind: "fbx", animationUrl: `${MODEL_DIR}/plank.fbx` },

  // Cùng họ squat: dùng chung hoạt ảnh Air Squat + dụng cụ minh họa. Đổi props.enabled thành false để tắt dụng cụ
  // (bài quay về squat thường với ghi chú `note`).
  chair_squat: {
    kind: "fbx",
    animationUrl: `${MODEL_DIR}/air_squat.fbx`,
    note: squatNote("Bài này ngồi xuống ghế"),
    props: { kind: "chair", enabled: true, note: propNote("Ngồi chạm ghế cao 45 cm rồi đứng lên; ghế") },
  },
  goblet_squat: {
    kind: "fbx",
    animationUrl: `${MODEL_DIR}/air_squat.fbx`,
    note: squatNote("Bài này ôm tạ đơn/tạ ấm trước ngực"),
    props: { kind: "goblet", enabled: true, note: propNote("Ôm tạ ấm sát trước ngực; quả tạ") },
  },
  band_squat: {
    kind: "fbx",
    animationUrl: `${MODEL_DIR}/air_squat.fbx`,
    note: squatNote("Bài này có dây kháng lực"),
    props: {
      kind: "band",
      enabled: true,
      note:
        "Mô phỏng động tác squat với dây kháng lực có tay cầm: đứng lên dây, hai tay cầm tay cầm ngang vai. " +
        "Dây trong khung chỉ là minh họa đơn giản, hãy xem thêm video hướng dẫn.",
    },
  },

  // Hoạt ảnh tự dựng bằng code (exercise3dProcedural.ts) — đổi enabled thành false để tắt riêng từng bài
  lunge: { kind: "procedural", procedural: "lunge", enabled: true, note: PROCEDURAL_NOTE },
  calf_raise: { kind: "procedural", procedural: "calf_raise", enabled: true, note: PROCEDURAL_NOTE },
  glute_bridge: { kind: "procedural", procedural: "glute_bridge", enabled: true, note: PROCEDURAL_NOTE },
  march_in_place: { kind: "procedural", procedural: "march_in_place", enabled: true, note: PROCEDURAL_NOTE },

  // Đợt 1 (đứng) — move(id, bật bài, bật dụng cụ)
  db_curl: move("db_curl", true, true),
  band_row: move("band_row", true, true),
  band_chest_press: move("band_chest_press", true, true),
  db_rdl: move("db_rdl", true, true),
  jump_squat: move("jump_squat", true),
  // Phiên bản MỘT TAY (tạ hạ bên ngoài đầu, không ra sau gáy): đo trên lưới da không xuyên cơ thể/đầu
  overhead_triceps_ext: move(
    "overhead_triceps_ext",
    true,
    true,
    "Mô phỏng phiên bản một tay (tay trái duỗi tạ qua đầu, tay phải chống hông); dụng cụ chỉ là minh họa đơn giản, " +
      "hãy xem thêm video hướng dẫn.",
  ),

  // Đợt 2 (nằm ngửa, tạ đòn, chống gối)
  dead_bug: move("dead_bug", true),
  db_floor_press: move("db_floor_press", true, true),
  bench_db_press: move("bench_db_press", true, true),
  barbell_bench_press: move("barbell_bench_press", true, true),
  // TẮT: dạng block pull (thanh kê cao 40 cm) sau 4 lần chỉnh vẫn chưa đạt: bàn chân trượt 1,5 cm, lún sàn 0,77 cm,
  // cánh tay xuyên thân 0,64 cm
  deadlift: move(
    "deadlift",
    true,
    true,
    "Mô phỏng nâng tạ từ vị trí thanh tạ nâng cao (kê trên khối đỡ); dụng cụ chỉ là minh họa đơn giản, " +
      "hãy xem thêm video hướng dẫn.",
  ),
  // Chống đẩy CHỐNG GỐI trên sàn (giữ id): gối + bàn tay cố định, thân thẳng xoay quanh đường nối hai gối, chân bắt chéo
  wall_pushup: move("wall_pushup", true, undefined, "Mô phỏng động tác chống đẩy chống gối; hãy xem thêm video hướng dẫn."),

  // Đợt 3 (bò, vung tạ, ngồi máy)
  cat_cow: move("cat_cow", true),
  bird_dog: move("bird_dog", true),
  db_row_supported: move("db_row_supported", true, true),
  kb_swing: move("kb_swing", true, true),
  seated_leg_curl: move("seated_leg_curl", true, true),
  lat_pulldown: move("lat_pulldown", true, true),

  // Đợt 4 (ngồi ngả, chống, treo, tổng hợp)
  // Bàn chân gắn cứng vào bàn đạp, IK hông + gối theo bàn đạp: trượt trên bàn đạp 0 cm
  leg_press: move("leg_press", true, true),
  bench_dip: move("bench_dip", true, true),
  band_pullup_row: move("band_pullup_row", true, true),
  pull_up: move("pull_up", true, true),
  dip: move("dip", true, true),
  // Clip Mixamo (burpee.fbx), cùng bộ xương; tại chỗ (hông không trôi), lặp liền mạch
  burpee: { kind: "fbx", animationUrl: `${MODEL_DIR}/burpee.fbx` },
};

/** Mục 3D của bài, hoặc null nếu bài không có mô hình hoặc mục tự dựng đang bị tắt. */
export function exercise3dEntry(exerciseId: string): Exercise3DEntry | null {
  if (!Object.prototype.hasOwnProperty.call(EXERCISE_3D, exerciseId)) return null;
  const entry = EXERCISE_3D[exerciseId];
  if (entry.kind === "procedural" && !entry.enabled) return null;
  return entry;
}

/** Mô hình 3D cho một bước của bài hướng dẫn từng bước (GuidedStep3D trong trình phát bài khởi động / giãn cơ).
 *  - `clips`: 1 clip, hoặc 2 clip đổi ở giây `switchAtSec` của đồng hồ bước (đổi bên trái/phải, đổi chiều xoay).
 *  - `framing`: góc máy (đứng / tư thế trên sàn).
 *  - `enabled: false` → bước đó dùng lại hình người que (PoseIllustration), không phải sửa chỗ khác. */
export interface Guided3DEntry {
  enabled: boolean;
  clips: readonly [GuidedMoveId] | readonly [GuidedMoveId, GuidedMoveId];
  switchAtSec?: number;
  framing: "standing" | "floor";
}

/** Khoá = `pose` của bước (frontend/src/data/guidedRoutines.ts). Bước không có trong bảng → người que. */
export const GUIDED_STEP_3D: Readonly<Record<string, Guided3DEntry>> = {
  // Giãn cơ cổ – vai – lưng (đợt 1)
  neck_tilt: { enabled: true, clips: ["guided_neck_tilt_r", "guided_neck_tilt_l"], switchAtSec: 15, framing: "standing" },
  overhead_reach: { enabled: true, clips: ["guided_overhead_reach"], framing: "standing" },
  cat_cow: { enabled: true, clips: ["guided_cat_cow"], framing: "floor" },
  // Bật theo quyết định của người dùng sau khi xem bằng mắt; có lún nhẹ bắp chân-đùi do giới hạn skinning: bắp chân lún
  // vào đùi 3,4–3,7 cm (đo có dấu theo pháp tuyến da đùi; lõi con nhộng: 1,6–1,7). Cùng phép đo cho Mèo – Bò (gối 90°)
  // 2,7–2,8 và seated_leg_curl 3,1 → da khoeo móp khi gập gối, sâu hơn ~0,5 cm. Các số khác đạt (trán cách sàn 1,5; da
  // thấp nhất 0,04; gối không trượt khi giữ).
  child_pose: { enabled: true, clips: ["guided_child_pose"], framing: "floor" },
  // Khởi động khớp cơ bản toàn thân (đợt 2 + 3)
  neck_roll: { enabled: true, clips: ["guided_neck_roll"], framing: "standing" },
  shoulder_roll: { enabled: true, clips: ["guided_shoulder_roll_a", "guided_shoulder_roll_b"], switchAtSec: 15, framing: "standing" },
  hip_circle: { enabled: true, clips: ["guided_hip_circle_cw", "guided_hip_circle_ccw"], switchAtSec: 15, framing: "standing" },
  knee_bend: { enabled: true, clips: ["guided_knee_bend"], framing: "standing" },
  ankle_raise: { enabled: true, clips: ["guided_ankle_raise", "guided_ankle_circle"], switchAtSec: 20, framing: "standing" },
};

/** Mục 3D đang bật của bước, hoặc null (không có hoặc đã tắt). */
export function guided3dEntry(pose: string): Guided3DEntry | null {
  if (!Object.prototype.hasOwnProperty.call(GUIDED_STEP_3D, pose)) return null;
  const entry = GUIDED_STEP_3D[pose];
  return entry.enabled ? entry : null;
}
