"use client";

import type { PoseKey } from "@/data/guidedRoutines";

const SPLINE_4 = "0.4 0 0.2 1;0.4 0 0.2 1;0.4 0 0.2 1;0.4 0 0.2 1";
const TIMES_4 = "0;0.25;0.5;0.75;1";
const SPLINE_3 = "0.4 0 0.2 1;0.4 0 0.2 1;0.4 0 0.2 1";
const TIMES_3 = "0;0.35;0.65;1";

/** Khớp nối chuyển động xoay hông vòng tròn (4 điểm biên độ quanh tâm hông). */
const HIP_OFFSETS: Array<[number, number]> = [
  [-10, 0],
  [0, 5],
  [10, 0],
  [0, -4],
  [-10, 0],
];

const HIP_SPINE_VALUES = HIP_OFFSETS.map(([dx, dy]) => `M100 45 Q${100 + dx * 0.5} 66 ${100 + dx} ${85 + dy}`).join(";");
const HIP_ARMS_VALUES = HIP_OFFSETS.map(
  ([dx, dy]) =>
    `M76 58 H124 M76 58 L${62 + dx * 0.45} ${74 + dy * 0.4} L${88 + dx} ${85 + dy} M124 58 L${138 + dx * 0.45} ${74 + dy * 0.4} L${112 + dx} ${85 + dy} M${88 + dx} ${85 + dy} H${112 + dx}`
).join(";");
const HIP_LEGS_VALUES = HIP_OFFSETS.map(
  ([dx, dy]) => `M${88 + dx} ${85 + dy} L78 134 M${112 + dx} ${85 + dy} L122 134`
).join(";");

/** Minh họa SVG vector chuyển động trực quan từng tư thế bài tập cơ bản (không cần ảnh/video ngoài). */
export function PoseIllustration({
  pose,
  accent = "#2ebd85",
  active = false,
}: {
  pose: PoseKey;
  accent?: string;
  active?: boolean;
}) {
  return (
    <div className="relative inline-flex flex-col items-center">
      <svg
        viewBox="0 0 200 160"
        className="h-40 w-full max-w-[220px] select-none transition-transform duration-300"
        role="img"
        aria-label={`Minh họa chuyển động tư thế ${pose}`}
      >
        <rect
          x="8"
          y="8"
          width="184"
          height="144"
          rx="20"
          fill="#fbfaf8"
          stroke={active ? accent : "#e5e0d8"}
          strokeWidth={active ? "2" : "1.5"}
        />
        {/* Đường mặt sàn */}
        <line x1="28" y1="134" x2="172" y2="134" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />

        {pose === "neck_roll" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M100 66 V104 M72 80 H128 M86 104 L80 134 M114 104 L120 134" />
            {/* Cổ nối đầu theo cung chữ U */}
            <path d="M100 66 L85 52">
              <animate
                attributeName="d"
                values="M100 66 L85 52;M100 66 L100 58;M100 66 L115 52;M100 66 L100 58;M100 66 L85 52"
                keyTimes={TIMES_4}
                calcMode="spline"
                keySplines={SPLINE_4}
                dur="4.4s"
                repeatCount="indefinite"
              />
            </path>
            <circle cx="85" cy="45" r="13" fill="#fff">
              <animate
                attributeName="cx"
                values="85;100;115;100;85"
                keyTimes={TIMES_4}
                calcMode="spline"
                keySplines={SPLINE_4}
                dur="4.4s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="cy"
                values="45;54;45;54;45"
                keyTimes={TIMES_4}
                calcMode="spline"
                keySplines={SPLINE_4}
                dur="4.4s"
                repeatCount="indefinite"
              />
            </circle>
            {/* Cung mũi tên chữ U và chấm dẫn hướng */}
            <path d="M78 55 C84 69, 116 69, 122 55" stroke={accent} strokeWidth="2.4" strokeOpacity="0.65" />
            <polyline points="118,51 123,55 119,60" stroke={accent} strokeWidth="2.2" />
            <polyline points="82,51 77,55 81,60" stroke={accent} strokeWidth="2.2" />
            <circle r="3.4" fill={accent} stroke="none">
              <animateMotion
                path="M78 55 C84 69, 116 69, 122 55 C116 69, 84 69, 78 55"
                dur="4.4s"
                repeatCount="indefinite"
              />
            </circle>
          </g>
        )}

        {pose === "shoulder_roll" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <circle cx="100" cy="40" r="12" fill="#fff" />
            <path d="M100 52 V102 M78 68 H122 M84 102 L80 134 M116 102 L120 134" />
            {/* Hai khuỷu tay vẽ vòng tròn từ vai */}
            <path d="M78 68 L62 76 L78 66 M122 68 L138 76 L122 66">
              <animate
                attributeName="d"
                values="M78 68 L62 76 L78 66 M122 68 L138 76 L122 66;M78 68 L58 64 L76 66 M122 68 L142 64 L124 66;M78 68 L68 53 L78 66 M122 68 L132 53 L122 66;M78 68 L74 68 L78 66 M122 68 L126 68 L122 66;M78 68 L62 76 L78 66 M122 68 L138 76 L122 66"
                keyTimes={TIMES_4}
                calcMode="spline"
                keySplines={SPLINE_4}
                dur="3.6s"
                repeatCount="indefinite"
              />
            </path>
            {/* Hai vòng xoay hướng dẫn tại 2 vai */}
            <circle cx="66" cy="68" r="12" stroke={accent} strokeWidth="2.2" strokeDasharray="5 3">
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="0 66 68"
                to="360 66 68"
                dur="3.6s"
                repeatCount="indefinite"
              />
            </circle>
            <circle cx="134" cy="68" r="12" stroke={accent} strokeWidth="2.2" strokeDasharray="5 3">
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="360 134 68"
                to="0 134 68"
                dur="3.6s"
                repeatCount="indefinite"
              />
            </circle>
          </g>
        )}

        {pose === "hip_circle" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <circle cx="100" cy="34" r="11" fill="#fff" />
            <path d="M100 45 Q95 66 90 85">
              <animate
                attributeName="d"
                values={HIP_SPINE_VALUES}
                keyTimes={TIMES_4}
                calcMode="spline"
                keySplines={SPLINE_4}
                dur="4s"
                repeatCount="indefinite"
              />
            </path>
            <path d="M76 58 H124">
              <animate
                attributeName="d"
                values={HIP_ARMS_VALUES}
                keyTimes={TIMES_4}
                calcMode="spline"
                keySplines={SPLINE_4}
                dur="4s"
                repeatCount="indefinite"
              />
            </path>
            <path d="M78 85 L78 134 M102 85 L122 134">
              <animate
                attributeName="d"
                values={HIP_LEGS_VALUES}
                keyTimes={TIMES_4}
                calcMode="spline"
                keySplines={SPLINE_4}
                dur="4s"
                repeatCount="indefinite"
              />
            </path>
            <ellipse cx="100" cy="85" rx="34" ry="10" stroke={accent} strokeWidth="2.2" strokeDasharray="5 3" strokeOpacity="0.8" />
            <circle r="3.6" fill={accent} stroke="none">
              <animateMotion
                path="M66 85 A34 10 0 1 0 134 85 A34 10 0 1 0 66 85"
                dur="4s"
                repeatCount="indefinite"
              />
            </circle>
          </g>
        )}

        {pose === "knee_bend" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <circle cx="98" cy="36" r="11" fill="#fff">
              <animate
                attributeName="cx"
                values="98;92;92;98"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.6s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="cy"
                values="36;50;50;36"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.6s"
                repeatCount="indefinite"
              />
            </circle>
            {/* Thân + chân trước */}
            <path d="M98 47 L96 86 L104 110 L104 134">
              <animate
                attributeName="d"
                values="M98 47 L96 86 L104 110 L104 134;M92 61 L82 98 L114 112 L104 134;M92 61 L82 98 L114 112 L104 134;M98 47 L96 86 L104 110 L104 134"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.6s"
                repeatCount="indefinite"
              />
            </path>
            {/* Chân sau mờ hơn */}
            <path d="M96 86 L110 110 L114 134" strokeOpacity="0.4">
              <animate
                attributeName="d"
                values="M96 86 L110 110 L114 134;M82 98 L120 112 L114 134;M82 98 L120 112 L114 134;M96 86 L110 110 L114 134"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.6s"
                repeatCount="indefinite"
              />
            </path>
            {/* Tay đưa về trước giữ thăng bằng */}
            <path d="M97 59 L112 78">
              <animate
                attributeName="d"
                values="M97 59 L112 78;M88 73 L128 71;M88 73 L128 71;M97 59 L112 78"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.6s"
                repeatCount="indefinite"
              />
            </path>
            {/* Chỉ dẫn hướng lên xuống */}
            <path d="M62 72 V102" stroke={accent} strokeWidth="2.3" strokeOpacity="0.6" />
            <polyline points="57,78 62,71 67,78" stroke={accent} strokeWidth="2.2" />
            <polyline points="57,96 62,103 67,96" stroke={accent} strokeWidth="2.2" />
            <circle cx="62" cy="76" r="3.5" fill={accent} stroke="none">
              <animate
                attributeName="cy"
                values="76;98;98;76"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.6s"
                repeatCount="indefinite"
              />
            </circle>
          </g>
        )}

        {pose === "ankle_raise" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            {/* Phần thân trên & cẳng chân nhấc gót lên xuống */}
            <g>
              <animateTransform
                attributeName="transform"
                type="translate"
                values="0 0;0 -9;0 -9;0 0"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.2s"
                repeatCount="indefinite"
              />
              <circle cx="100" cy="34" r="11" fill="#fff" />
              <path d="M100 45 V88 M78 60 L122 60 M88 88 L86 124 M112 88 L114 124" />
            </g>
            {/* Bàn chân nối từ cổ chân xuống mũi chân cố định trên sàn */}
            <path d="M86 124 L84 134 H96 M114 124 L112 134 H124">
              <animate
                attributeName="d"
                values="M86 124 L84 134 H96 M114 124 L112 134 H124;M86 115 L92 134 H98 M114 115 L120 134 H126;M86 115 L92 134 H98 M114 115 L120 134 H126;M86 124 L84 134 H96 M114 124 L112 134 H124"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.2s"
                repeatCount="indefinite"
              />
            </path>
            <path d="M142 128 V108" stroke={accent} strokeWidth="2.4" />
            <polyline points="137,114 142,107 147,114" stroke={accent} strokeWidth="2.2" />
            <circle cx="142" cy="126" r="3.2" fill={accent} stroke="none">
              <animate
                attributeName="cy"
                values="126;111;111;126"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="3.2s"
                repeatCount="indefinite"
              />
            </circle>
          </g>
        )}

        {pose === "neck_tilt" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M100 60 V106 M76 74 H124 M84 106 L80 134 M116 106 L120 134" />
            {/* Thân cổ nghiêng sang phải rồi trở lại */}
            <path d="M100 62 L100 58">
              <animate
                attributeName="d"
                values="M100 64 L100 58;M100 64 L111 55;M100 64 L111 55;M100 64 L100 58"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4.4s"
                repeatCount="indefinite"
              />
            </path>
            <circle cx="100" cy="46" r="13" fill="#fff">
              <animate
                attributeName="cx"
                values="100;112;112;100"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4.4s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="cy"
                values="46;50;50;46"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4.4s"
                repeatCount="indefinite"
              />
            </circle>
            {/* Tay phải đặt hờ lên đầu theo nhịp nghiêng */}
            <path d="M124 74 L134 50 L114 34">
              <animate
                attributeName="d"
                values="M124 74 L132 50 L112 34;M124 74 L137 54 L120 38;M124 74 L137 54 L120 38;M124 74 L132 50 L112 34"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4.4s"
                repeatCount="indefinite"
              />
            </path>
            <path d="M88 30 C100 24, 114 27, 122 36" stroke={accent} strokeWidth="2.4" strokeOpacity="0.7" />
            <polyline points="116,37 123,37 122,30" stroke={accent} strokeWidth="2.2" />
          </g>
        )}

        {pose === "overhead_reach" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M100 72 V102 M86 102 L82 134 M114 102 L118 134" />
            {/* Ngực, đầu và hai tay đan nhau vươn cao lên */}
            <g>
              <animateTransform
                attributeName="transform"
                type="translate"
                values="0 0;0 -9;0 -9;0 0"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4s"
                repeatCount="indefinite"
              />
              <circle cx="100" cy="56" r="11" fill="#fff" />
              <path d="M100 67 V76 M82 72 L84 36 L100 28 L116 36 L118 72 Z" />
            </g>
            {/* Mũi tên chỉ hướng vươn lên */}
            <path d="M62 56 V26 M138 56 V26" stroke={accent} strokeWidth="2.4" strokeOpacity="0.75" />
            <polyline points="57,32 62,25 67,32" stroke={accent} strokeWidth="2.2" />
            <polyline points="133,32 138,25 143,32" stroke={accent} strokeWidth="2.2" />
          </g>
        )}

        {pose === "cat_cow" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            {/* Chân và tay chống cố định trên sàn */}
            <path d="M66 90 V134 M134 86 L136 134 M66 124 L52 134" />
            {/* Cột sống chuyển động luân phiên Mèo (cong lên) <-> Bò (võng xuống) */}
            <path d="M66 90 C86 64, 118 64, 134 86">
              <animate
                attributeName="d"
                values="M66 90 C86 62, 118 62, 134 86;M66 90 C88 110, 116 108, 134 86;M66 90 C88 110, 116 108, 134 86;M66 90 C86 62, 118 62, 134 86"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4.8s"
                repeatCount="indefinite"
              />
            </path>
            {/* Đầu ngẩng khi Bò, cúi khi Mèo */}
            <circle cx="143" cy="92" r="11" fill="#fff">
              <animate
                attributeName="cx"
                values="142;145;145;142"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4.8s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="cy"
                values="92;73;73;92"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4.8s"
                repeatCount="indefinite"
              />
            </circle>
            {/* Điểm di chuyển theo nhịp lưng */}
            <path d="M100 54 V104" stroke={accent} strokeWidth="2" strokeDasharray="3 3" strokeOpacity="0.65" />
            <circle cx="100" cy="68" r="3.5" fill={accent} stroke="none">
              <animate
                attributeName="cy"
                values="68;102;102;68"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="4.8s"
                repeatCount="indefinite"
              />
            </circle>
          </g>
        )}

        {pose === "child_pose" && (
          <g stroke="#334155" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M52 134 H84 L74 114 L56 128" />
            {/* Lưng phồng mở nhẹ theo nhịp hít thở sâu */}
            <path d="M74 114 C94 101, 120 108, 134 120">
              <animate
                attributeName="d"
                values="M74 114 C94 103, 120 110, 134 121;M74 114 C94 92, 120 100, 134 118;M74 114 C94 92, 120 100, 134 118;M74 114 C94 103, 120 110, 134 121"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="5s"
                repeatCount="indefinite"
              />
            </path>
            <circle cx="140" cy="124" r="10" fill="#fff" />
            <path d="M132 126 L166 134">
              <animate
                attributeName="d"
                values="M132 126 L164 134;M132 126 L170 134;M132 126 L170 134;M132 126 L164 134"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="5s"
                repeatCount="indefinite"
              />
            </path>
            {/* Sóng nhịp thở trên lưng */}
            <path d="M96 86 C108 80, 122 84, 128 92" stroke={accent} strokeWidth="2.4">
              <animate
                attributeName="stroke-opacity"
                values="0.3;1;1;0.3"
                keyTimes={TIMES_3}
                dur="5s"
                repeatCount="indefinite"
              />
              <animateTransform
                attributeName="transform"
                type="translate"
                values="0 2;0 -4;0 -4;0 2"
                keyTimes={TIMES_3}
                calcMode="spline"
                keySplines={SPLINE_3}
                dur="5s"
                repeatCount="indefinite"
              />
            </path>
          </g>
        )}
      </svg>
      <span className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
        <span
          aria-hidden
          className="h-1.5 w-1.5 rounded-full animate-pulse"
          style={{ backgroundColor: accent }}
        />
        {active ? "Đang mô phỏng nhịp tập" : "Minh họa chuyển động mẫu"}
      </span>
    </div>
  );
}
