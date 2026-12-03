"use client";

export const EQUIPMENT_OPTIONS = [
  { code: "bodyweight", label: "Không dụng cụ" },
  { code: "mat", label: "Thảm tập" },
  { code: "dumbbells", label: "Tạ đơn" },
  { code: "resistance_bands", label: "Dây kháng lực" },
  { code: "pullup_bar", label: "Xà đơn" },
  { code: "kettlebell", label: "Tạ ấm" },
  { code: "bench", label: "Ghế tập" },
  { code: "gym_full", label: "Phòng Gym" },
] as const;

export function EquipmentSelector({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (code: string) => {
    onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);
  };

  return (
    <div>
      <p className="mb-1 block text-sm font-medium text-gray-700">Thiết bị tập luyện hiện có</p>
      <p className="mb-2 text-xs text-gray-500">
        Để AI gợi ý bài tập &amp; thay thế phù hợp tại nhà hoặc phòng gym.
      </p>
      <div className="flex flex-wrap gap-2">
        {EQUIPMENT_OPTIONS.map((item) => {
          const active = value.includes(item.code);
          return (
            <button
              key={item.code}
              type="button"
              onClick={() => toggle(item.code)}
              className={
                active
                  ? "rounded-full border border-brand-600 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-800"
                  : "rounded-full border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              }
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
