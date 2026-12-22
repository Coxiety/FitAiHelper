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
  | "wall_pushup";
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
const move = (id: MoveId, enabled: boolean, props?: boolean): Exercise3DEntry => ({
  kind: "procedural",
  procedural: id,
  enabled,
  note: MOVE_NOTE,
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
  // TẮT: đo trên lưới da, tạ xuyên đầu/cổ (1–2,4 cm) và cánh tay lấn vào đầu ở mọi cách đặt khuỷu đã thử
  overhead_triceps_ext: move("overhead_triceps_ext", false, true),

  // Đợt 2 (nằm ngửa, tạ đòn, tựa tường)
  dead_bug: move("dead_bug", true),
  db_floor_press: move("db_floor_press", true, true),
  bench_db_press: move("bench_db_press", true, true),
  barbell_bench_press: move("barbell_bench_press", true, true),
  // TẮT: sau 3 lần chỉnh, IK chân ở tư thế đầu vẫn sai (cổ chân dưới sàn tới 8,7 cm, đùi xuyên bụng 1,7 cm,
  // thanh xuyên ống chân 1,3 cm)
  deadlift: move("deadlift", false, true),
  // TẮT: sau 3 lần chỉnh, bàn tay vẫn lún trong tường (~14.900 đỉnh da mỗi khung); nghi chiều gập cổ tay chưa đúng
  wall_pushup: move("wall_pushup", false, true),
};

/** Mục 3D của bài, hoặc null nếu bài không có mô hình hoặc mục tự dựng đang bị tắt. */
export function exercise3dEntry(exerciseId: string): Exercise3DEntry | null {
  if (!Object.prototype.hasOwnProperty.call(EXERCISE_3D, exerciseId)) return null;
  const entry = EXERCISE_3D[exerciseId];
  if (entry.kind === "procedural" && !entry.enabled) return null;
  return entry;
}
