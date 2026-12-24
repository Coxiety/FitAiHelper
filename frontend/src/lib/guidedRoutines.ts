/**
 * Bài thở và giãn cơ có hướng dẫn (trang Tập luyện, dưới danh sách chương trình).
 *
 * Nguồn gốc: chép tay và chỉnh từ Coxiety/FitAiHelper@f097112 (Hai Dong Nguyen),
 * frontend/src/data/guidedRoutines.ts. Khác bản gốc:
 * - Bỏ logMinutes (không lưu buổi tập: chưa có nhật ký tập tự do), bỏ badge và accentColor (dùng màu sẵn có).
 * - Câu khẳng định sức khỏe không nguồn (subtitle, benefit) viết lại thành câu trung tính; benefit đổi tên useWhen.
 * - Giữ nguyên safetyTip, instructions, breathingCue, setupSteps (trừ một câu nói "chuyển sang bước kế tiếp" ở bài
 *   4-7-8 đổi thành "bấm Tạm dừng" vì bài thở không có nút bỏ qua).
 * - Thêm các hàm thuần cho bộ đếm (breathingTick, stepTick) để không gọi setState lồng nhau.
 * Nguồn số chu kỳ bài thở (ghi cạnh từng bài): thở hộp 8 chu kỳ (~2 phút) — các hướng dẫn nêu từ 3 chu kỳ (NJ Department
 * of Education) đến 3 phút (Dana-Farber Zakim Center) và 5 phút (Science of People), số chu kỳ cụ thể là lựa chọn thiết
 * kế của nhóm; thở 4-7-8 bốn chu kỳ cho người mới — Dr. Andrew Weil (không quá 4 hơi thở một lần trong tháng đầu, sau đó
 * có thể tăng lên 8) và WebMD (bắt đầu 4 chu kỳ, tối đa 8). Khởi động khớp (~3 phút): ACSM khuyến nghị khởi động
 * 5–10 phút (qua University of Houston, Applied Exercise) và Mayo Clinic — bài này là phần khởi động khớp nhanh.
 * Giãn cơ cổ – vai – lưng: ACSM stretching guidelines (giữ giãn tĩnh 10–30 giây, 30–60 giây với người lớn tuổi),
 * Healthline, Vanderbilt Health. Thời lượng từng bước của hai bài này là lựa chọn của nhóm (ghi cạnh từng bài).
 * KHÔNG có cảnh báo theo nhóm bệnh (quyết định của người dùng, 2026-11-29).
 * Bản app: mobile/src/lib/guidedRoutines.ts (đồng bộ tay).
 */

/** Nhãn nhỏ hiện cạnh tiêu đề phần này (theo cách ghi DESIGN_RULE: nói rõ là quy ước của nhóm, chưa có nguồn). */
export const GUIDED_CONTENT_NOTE = "Nội dung do nhóm soạn, chưa có nguồn";

export type GuidedRoutineKind = "breathing" | "mobility";

export type PoseKey =
  | "neck_roll"
  | "shoulder_roll"
  | "hip_circle"
  | "knee_bend"
  | "ankle_raise"
  | "neck_tilt"
  | "overhead_reach"
  | "cat_cow"
  | "child_pose";

export const POSE_KEYS: readonly PoseKey[] = [
  "neck_roll",
  "shoulder_roll",
  "hip_circle",
  "knee_bend",
  "ankle_raise",
  "neck_tilt",
  "overhead_reach",
  "cat_cow",
  "child_pose",
];

export type BreathingPhaseKey = "inhale" | "hold" | "exhale" | "rest";

export interface BreathingPhase {
  key: BreathingPhaseKey;
  label: string;
  instruction: string;
  seconds: number;
}

export interface GuidedStep {
  title: string;
  durationSec: number;
  pose: PoseKey;
  instructions: string[];
  breathingCue: string;
  safetyTip: string;
}

export interface GuidedRoutine {
  id: string;
  kind: GuidedRoutineKind;
  title: string;
  subtitle: string;
  durationLabel: string;
  /** Khi nào có thể dùng (câu trung tính, không hứa tác dụng) */
  useWhen: string;
  setupSteps: string[];
  cycles?: number;
  phases?: BreathingPhase[];
  steps?: GuidedStep[];
}

/** Màu vòng tròn theo pha thở (chỉ tô viền và nền nhạt; chữ luôn dùng màu ink). */
export const PHASE_COLORS: Record<BreathingPhaseKey, string> = {
  inhale: "#059669", // brand-600
  hold: "#d97706", // accent-600
  exhale: "#0284c7",
  rest: "#64748b",
};

export const GUIDED_ROUTINES: GuidedRoutine[] = [
  {
    id: "box-breathing",
    kind: "breathing",
    title: "Thở hộp (Box Breathing 4–4–4–4)",
    subtitle: "Hít vào, giữ hơi, thở ra, nghỉ, mỗi pha 4 giây",
    durationLabel: "8 chu kỳ · ~2 phút",
    useWhen: "Có thể dùng để thở chậm và đều trước khi làm việc hoặc sau khi vận động.",
    setupSteps: [
      "Ngồi thẳng lưng trên ghế hoặc xếp bằng thoải mái, thả lỏng hai vai.",
      "Đặt một tay lên bụng dưới để cảm nhận bụng phồng lên khi hít vào.",
      "Thở hết hơi cũ nhẹ nhàng qua miệng trước khi bấm Bắt đầu.",
    ],
    // Số chu kỳ: các nguồn hướng dẫn thở hộp nêu từ 3 chu kỳ (NJ Department of Education) đến 3 phút (Dana-Farber
    // Zakim Center) và 5 phút (Science of People); 8 chu kỳ × 16 giây = 128 giây (~2 phút) là lựa chọn thiết kế của nhóm.
    cycles: 8,
    phases: [
      {
        key: "inhale",
        label: "Hít vào chậm",
        instruction: "Hít sâu bằng mũi, cảm nhận bụng dưới phồng đều theo vòng tròn mở rộng.",
        seconds: 4,
      },
      {
        key: "hold",
        label: "Giữ hơi",
        instruction: "Giữ nhẹ lồng ngực và vai thả lỏng, không gồng cổ.",
        seconds: 4,
      },
      {
        key: "exhale",
        label: "Thở ra đều",
        instruction: "Thở ra từ từ qua miệng hoặc mũi, bụng xẹp xuống tự nhiên.",
        seconds: 4,
      },
      {
        key: "rest",
        label: "Nghỉ nhẹ",
        instruction: "Giữ trạng thái tĩnh lặng 4 giây trước chu kỳ tiếp theo.",
        seconds: 4,
      },
    ],
  },
  {
    id: "breathing-478",
    kind: "breathing",
    title: "Thở 4–7–8",
    subtitle: "Hít vào 4 giây, giữ hơi 7 giây, thở ra 8 giây",
    durationLabel: "4 chu kỳ · ~1 phút 15 giây",
    useWhen: "Thì thở ra dài gấp đôi thì hít vào; có thể dùng khi muốn thở chậm lại.",
    setupSteps: [
      "Ngồi dựa lưng thoải mái hoặc nằm ngửa duỗi chân tay tự nhiên.",
      "Đầu lưỡi chạm nhẹ mặt sau răng cửa trên trong suốt bài tập.",
      "Nếu mới tập thấy hơi hụt ở thì giữ 7 giây, có thể bấm Tạm dừng bất cứ lúc nào.",
    ],
    // Số chu kỳ cho người mới: Dr. Andrew Weil khuyên không quá 4 hơi thở một lần trong tháng đầu, sau đó có thể tăng
    // lên 8; WebMD: bắt đầu với 4 chu kỳ, tối đa 8. 4 chu kỳ × 19 giây = 76 giây (~1 phút 15 giây).
    cycles: 4,
    phases: [
      {
        key: "inhale",
        label: "Hít vào mũi",
        instruction: "Hít nhẹ nhàng qua mũi trong 4 giây, không nhún vai.",
        seconds: 4,
      },
      {
        key: "hold",
        label: "Giữ hơi",
        instruction: "Giữ hơi nhẹ nhàng, giữ cơ mặt và hàm thư giãn.",
        seconds: 7,
      },
      {
        key: "exhale",
        label: "Thở ra miệng",
        instruction: "Chu nhẹ môi, thở ra êm và dài trọn vẹn 8 giây.",
        seconds: 8,
      },
    ],
  },
  {
    // Nguồn: ACSM khuyến nghị khởi động 5–10 phút (qua University of Houston, Applied Exercise); Mayo Clinic.
    // Bài này (~3 phút) là phần khởi động khớp nhanh; thời lượng từng bước là lựa chọn của nhóm.
    id: "joint-warmup",
    kind: "mobility",
    title: "Khởi động khớp cơ bản toàn thân",
    subtitle: "5 bước cử động khớp từ cổ đến cổ chân, không có động tác nhảy",
    durationLabel: "5 bước · ~3 phút",
    useWhen: "Có thể dùng trước khi tập hoặc giữa giờ ngồi làm việc.",
    setupSteps: [
      "Đứng thẳng hai chân mở rộng bằng vai, đầu gối hơi thả lỏng (không khóa khớp).",
      "Thực hiện chậm rãi trong biên độ thoải mái, dừng lại ngay nếu thấy đau nhói.",
    ],
    steps: [
      {
        title: "Xoay cổ nửa vòng trước",
        durationSec: 30,
        pose: "neck_roll",
        instructions: [
          "Giữ hai vai cố định và hạ thấp tự nhiên.",
          "Cúi nhẹ cằm về phía ngực, lăn đầu chậm sang vai trái rồi sang vai phải theo hình chữ U.",
          "Lặp lại đều đặn 4–5 lần mỗi bên.",
        ],
        breathingCue: "Hít vào khi đầu ở giữa, thở ra chậm khi nghiêng sang hai bên.",
        safetyTip: "Tránh ngửa cổ quá sâu ra sau để không chèn ép đốt sống cổ.",
      },
      {
        title: "Xoay vai mở lồng ngực",
        durationSec: 30,
        pose: "shoulder_roll",
        instructions: [
          "Đặt nhẹ đầu ngón tay lên hai mỏm vai (hoặc buông tay dọc thân).",
          "Vẽ vòng tròn lớn bằng khuỷu tay: nâng lên trước → kéo ra sau → hạ xuống.",
          "Đổi chiều xoay sau 15 giây.",
        ],
        breathingCue: "Hít sâu khi mở ngực ra sau, thở ra khi khép tay về trước.",
        safetyTip: "Giữ lưng thẳng, không ưỡn thắt lưng quá mức.",
      },
      {
        title: "Xoay hông vòng tròn",
        durationSec: 30,
        pose: "hip_circle",
        instructions: [
          "Hai tay chống hông, hai chân rộng bằng vai.",
          "Đẩy hông vẽ vòng tròn rộng mượt mà theo chiều kim đồng hồ 15 giây.",
          "Đổi chiều ngược lại 15 giây còn lại.",
        ],
        breathingCue: "Thở đều tự nhiên theo chuyển động vòng tròn.",
        safetyTip: "Giữ phần thân trên ổn định, chuyển động tập trung vào khớp hông.",
      },
      {
        title: "Gập duỗi khớp gối nhẹ",
        durationSec: 40,
        pose: "knee_bend",
        instructions: [
          "Hai chân song song rộng bằng hông, tay đặt nhẹ lên đùi hoặc trước ngực.",
          "Chùng nhẹ gối hạ hông khoảng 10–15 cm như sắp ngồi ghế rồi đứng thẳng lại.",
          "Thực hiện chậm có kiểm soát.",
        ],
        breathingCue: "Hít vào khi chùng gối xuống, thở ra khi đứng lên.",
        safetyTip: "Hướng đầu gối theo hướng mũi chân, không để hai gối chụm vào trong.",
      },
      {
        title: "Kiễng gót & xoay cổ chân",
        durationSec: 40,
        pose: "ankle_raise",
        instructions: [
          "Nhón nhẹ hai gót chân lên khỏi sàn 1 giây rồi hạ xuống êm ái (10 lần).",
          "Sau đó nhấc nhẹ từng mũi chân xoay tròn cổ chân 10 giây mỗi bên.",
        ],
        breathingCue: "Nhịp thở chậm đều, giữ mắt nhìn một điểm cố định để thăng bằng.",
        safetyTip: "Có thể vịn nhẹ vào tường hoặc lưng ghế nếu cần hỗ trợ thăng bằng.",
      },
    ],
  },
  {
    // Nguồn: ACSM stretching guidelines (giữ giãn tĩnh 10–30 giây, 30–60 giây với người lớn tuổi); Healthline;
    // Vanderbilt Health. Thời lượng từng bước là lựa chọn của nhóm.
    id: "desk-stretch",
    kind: "mobility",
    title: "Giãn cơ cổ – vai – lưng (khi ngồi lâu)",
    subtitle: "4 động tác cho cổ, vai và lưng, làm theo từng bước",
    durationLabel: "4 bước · ~2 phút 15 giây",
    useWhen: "Có thể dùng sau nhiều giờ ngồi máy tính.",
    setupSteps: [
      "Chuẩn bị một khoảng sàn êm (hoặc thảm) cho 2 động tác cuối; 2 bước đầu có thể tập ngồi hoặc đứng.",
      "Giữ cảm giác căng dễ chịu, tuyệt đối không giật mạnh.",
    ],
    steps: [
      {
        title: "Nghiêng cổ giãn cơ thang",
        durationSec: 30,
        pose: "neck_tilt",
        instructions: [
          "Giữ lưng thẳng, nghiêng nhẹ tai phải về phía vai phải.",
          "Dùng tay phải đặt hờ lên thái dương trái (không kéo mạnh), vai trái hạ thấp xuống.",
          "Giữ 15 giây rồi đổi sang bên trái.",
        ],
        breathingCue: "Mỗi nhịp thở ra, thả lỏng thêm vai đối diện xuống dưới.",
        safetyTip: "Chỉ tựa nhẹ trọng lượng bàn tay, không bẻ hoặc giật cổ.",
      },
      {
        title: "Đan tay vươn cao mở ngực",
        durationSec: 30,
        pose: "overhead_reach",
        instructions: [
          "Đan hai bàn tay trước ngực, xoay lòng bàn tay hướng ra ngoài.",
          "Vươn thẳng hai tay lên cao qua đầu, kéo dài nhẹ hai bên lườn.",
          "Giữ tư thế trong 30 giây.",
        ],
        breathingCue: "Hít vào nâng cao lồng ngực, thở ra giữ nguyên tay nhưng thả mềm cổ.",
        safetyTip: "Không nhún vai chạm sát tai; giữ bụng hơi siết nhẹ để bảo vệ thắt lưng.",
      },
      {
        title: "Tư thế Mèo – Bò (Cat–Cow)",
        durationSec: 45,
        pose: "cat_cow",
        instructions: [
          "Chống hai tay và hai đầu gối xuống sàn (bàn tay dưới vai, gối dưới hông).",
          "Thì 1 (Bò): Hít vào, hạ nhẹ bụng, mở ngực và ngẩng nhẹ mặt nhìn về trước.",
          "Thì 2 (Mèo): Thở ra, đẩy lòng bàn tay xuống sàn, cuộn tròn lưng lên cao và thu cằm.",
        ],
        breathingCue: "Chuyển động chậm khớp hoàn toàn theo 1 nhịp hít vào — 1 nhịp thở ra.",
        safetyTip: "Lót khăn dưới đầu gối nếu sàn cứng; không ép cong lưng quá đau.",
      },
      {
        title: "Tư thế Em bé (Child’s Pose)",
        durationSec: 30, // ACSM: giữ giãn tĩnh 10–30 giây (xem docs/NGUON_SO_LIEU.md mục i)
        pose: "child_pose",
        instructions: [
          "Từ tư thế chống gối, mở nhẹ hai đầu gối rộng hơn hông, hai ngón chân cái chạm nhau.",
          "Đẩy mông ngồi về gót chân, vươn dài hai tay về phía trước và hạ trán xuống thảm.",
          "Nhắm mắt thả lỏng toàn bộ lưng dưới và vai.",
        ],
        breathingCue: "Hít sâu phồng nhẹ bụng chạm đùi, thở ra buông lỏng hoàn toàn.",
        safetyTip: "Nếu gối căng, đặt một chiếc gối mỏng giữa đùi và bắp chân.",
      },
    ],
  },
];

// ── Bộ đếm bài thở (hàm thuần, gọi mỗi giây) ────────────────────────────────

export interface BreathingState {
  cycle: number; // 1..cycles
  phaseIdx: number;
  secondsLeft: number;
  finished: boolean;
}

export function initialBreathing(r: GuidedRoutine): BreathingState {
  return { cycle: 1, phaseIdx: 0, secondsLeft: r.phases?.[0]?.seconds ?? 0, finished: false };
}

/** Trạng thái sau 1 giây: hết pha → pha kế; hết chu kỳ → chu kỳ kế; hết chu kỳ cuối → finished. */
export function breathingTick(r: GuidedRoutine, s: BreathingState): BreathingState {
  const phases = r.phases ?? [];
  const cycles = r.cycles ?? 1;
  if (s.finished || phases.length === 0) return s;
  if (s.secondsLeft > 1) return { ...s, secondsLeft: s.secondsLeft - 1 };
  if (s.phaseIdx + 1 < phases.length) {
    return { ...s, phaseIdx: s.phaseIdx + 1, secondsLeft: phases[s.phaseIdx + 1].seconds };
  }
  if (s.cycle < cycles) return { cycle: s.cycle + 1, phaseIdx: 0, secondsLeft: phases[0].seconds, finished: false };
  return { ...s, secondsLeft: 0, finished: true };
}

/** Tỉ lệ phóng to vòng tròn theo pha (hít vào to dần, giữ to, thở ra nhỏ dần, nghỉ nhỏ). */
export function orbScale(r: GuidedRoutine, s: BreathingState): number {
  if (s.finished) return 0.9;
  const phase = r.phases?.[s.phaseIdx];
  if (!phase) return 0.72;
  const progress = Math.min(1, Math.max(0, (phase.seconds - s.secondsLeft) / Math.max(phase.seconds, 1)));
  if (phase.key === "inhale") return 0.68 + 0.32 * progress;
  if (phase.key === "hold") return 1;
  if (phase.key === "exhale") return 1 - 0.32 * progress;
  return 0.68;
}

/** Tổng số giây của một bài thở (để kiểm durationLabel). */
export function breathingTotalSeconds(r: GuidedRoutine): number {
  return (r.cycles ?? 0) * (r.phases ?? []).reduce((sum, p) => sum + p.seconds, 0);
}

// ── Kiểm dữ liệu (dùng khi kiểm thủ công bằng Node; không gọi lúc chạy) ──────

export function routineProblems(routines: GuidedRoutine[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const r of routines) {
    if (ids.has(r.id)) problems.push(`id trùng: ${r.id}`);
    ids.add(r.id);
    if (r.kind === "breathing") {
      if (!r.phases?.length || !r.cycles || r.cycles < 1) problems.push(`${r.id}: thiếu pha hoặc số chu kỳ`);
      for (const p of r.phases ?? []) if (!(p.seconds > 0)) problems.push(`${r.id}: pha ${p.key} số giây ≤ 0`);
    } else {
      if (!r.steps?.length) problems.push(`${r.id}: thiếu bước`);
      for (const st of r.steps ?? []) {
        if (!(st.durationSec > 0)) problems.push(`${r.id}: bước "${st.title}" số giây ≤ 0`);
        if (!POSE_KEYS.includes(st.pose)) problems.push(`${r.id}: tư thế lạ ${st.pose}`);
        if (!st.safetyTip.trim()) problems.push(`${r.id}: bước "${st.title}" thiếu safetyTip`);
      }
    }
  }
  return problems;
}
