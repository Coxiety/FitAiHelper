"use client";

/**
 * Duyệt danh mục thực phẩm theo nhóm (GET /foods/browse), tải thêm theo trang.
 * Phỏng theo Coxiety/FitAiHelper@4e8dafb (Hai Dong Nguyen); không có ô tìm theo chữ ở đây —
 * tìm theo tên vẫn dùng ô tìm của AddMealForm (xử lý từ nhiều nghĩa, nguyên liệu sống).
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { PreparationBadge, SourceBadge } from "@/components/meals/FoodBadges";
import {
  appendBrowseItems,
  foodsApi,
  formatValue,
  type FoodGroup,
  type FoodSearchItem,
} from "@/lib/meals";

interface FoodBrowserProps {
  onSelect: (item: FoodSearchItem) => void;
  onUnauthorized: () => void;
}

export function FoodBrowser({ onSelect, onUnauthorized }: FoodBrowserProps) {
  const [group, setGroup] = useState<string>("");
  const [groups, setGroups] = useState<FoodGroup[]>([]);
  const [items, setItems] = useState<FoodSearchItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  // Trang 1 mỗi khi đổi nhóm; trang sau khi bấm "Xem thêm". Huỷ yêu cầu cũ khi đổi nhóm giữa chừng.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    foodsApi
      .browse({ group: group || null, page }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setGroups(data.groups);
        setTotal(data.total);
        setHasMore(data.has_more);
        setItems((prev) => (page === 1 ? data.items : appendBrowseItems(prev, data.items)));
      })
      .catch((err: any) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        if (err?.status === 401) return onUnauthorized();
        setError("Không tải được danh mục thực phẩm lúc này.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [group, page, attempt, onUnauthorized]);

  const changeGroup = (value: string) => {
    setItems([]);
    setPage(1);
    setGroup(value);
  };

  return (
    <div className="space-y-3">
      <label className="block text-sm text-gray-700">
        Nhóm thực phẩm
        <select
          value={group}
          onChange={(e) => changeGroup(e.target.value)}
          className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
        >
          <option value="">Tất cả nhóm</option>
          {groups.map((g) => (
            <option key={g.name} value={g.name}>
              {g.name} ({g.count.toLocaleString("vi-VN")})
            </option>
          ))}
        </select>
      </label>

      {!loading && !error && items.length > 0 && (
        <p className="text-xs text-gray-500">
          Đang xem {items.length.toLocaleString("vi-VN")} / {total.toLocaleString("vi-VN")} mục. Số liệu trên 100 g,
          kèm nguồn.
        </p>
      )}
      {error && (
        <p className="flex items-center gap-2 text-sm text-red-600">
          {error}
          <Button size="sm" variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
            Thử lại
          </Button>
        </p>
      )}
      {!loading && !error && items.length === 0 && (
        <p className="text-sm text-gray-500">Nhóm này chưa có mục nào.</p>
      )}

      <div className="space-y-2">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item)}
            className="flex w-full items-start justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 text-left hover:border-brand-300 hover:bg-brand-50/40"
          >
            <span>
              <span className="block text-sm font-medium text-gray-900">{item.name_vi}</span>
              {item.name_original && <span className="block text-xs italic text-gray-500">{item.name_original}</span>}
              <span className="block text-xs text-gray-500">{item.group_name}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-xs text-gray-600">{formatValue(item.per_100g.energy_kcal, "kcal")} / 100 g</span>
              <span className="flex gap-1">
                <PreparationBadge value={item.preparation} />
                <SourceBadge label={item.source.label} />
              </span>
            </span>
          </button>
        ))}
      </div>

      {loading && <p className="text-sm text-gray-400">Đang tải…</p>}
      {!loading && hasMore && (
        <div className="flex justify-center">
          <Button size="sm" variant="secondary" onClick={() => setPage((p) => p + 1)}>
            Xem thêm
          </Button>
        </div>
      )}
    </div>
  );
}
