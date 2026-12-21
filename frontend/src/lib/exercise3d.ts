/**
 * Bảng bài tập có mô hình 3D làm mẫu (nhân vật + hoạt ảnh Mixamo, file FBX trong public/models/exercises,
 * không commit — xem .gitignore). File này KHÔNG import three để trang tập luyện không phải tải thư viện 3D;
 * viewer (Exercise3DViewer) được nạp động khi người dùng mở modal.
 */
const MODEL_DIR = "/models/exercises";

/** Nhân vật dùng chung (air_squat.fbx có cả lưới nhân vật lẫn hoạt ảnh squat; các file khác chỉ có hoạt ảnh). */
export const CHARACTER_MODEL_URL = `${MODEL_DIR}/air_squat.fbx`;

/** id bài (CURATED_EXERCISES phía backend) → file hoạt ảnh. Chỉ bài có trong bảng mới hiện nút "Xem mô hình 3D". */
export const EXERCISE_3D_ANIMATIONS: Readonly<Record<string, string>> = {
  bw_squat: `${MODEL_DIR}/air_squat.fbx`,
  pushup: `${MODEL_DIR}/push_up.fbx`,
  plank: `${MODEL_DIR}/plank.fbx`,
};

export function exercise3dAnimationUrl(exerciseId: string): string | null {
  return Object.prototype.hasOwnProperty.call(EXERCISE_3D_ANIMATIONS, exerciseId)
    ? EXERCISE_3D_ANIMATIONS[exerciseId]
    : null;
}
