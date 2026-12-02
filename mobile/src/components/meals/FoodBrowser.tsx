/**
 * Duyệt danh mục thực phẩm theo nhóm (GET /foods/browse), tải thêm theo trang — giống
 * frontend/src/components/meals/FoodBrowser.tsx. Phỏng theo Coxiety/FitAiHelper@4e8dafb (Hai Dong Nguyen).
 *
 * Màn thêm món đã là một ScrollView nên danh sách ở đây là View thường (không lồng FlatList) và tải thêm bằng
 * nút "Xem thêm". Nhóm chọn bằng dải chip cuộn ngang. Không có ô tìm theo chữ: tìm theo tên dùng FoodSearch.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError } from "@/api/client";
import { foodsApi } from "@/api/meals";
import { appendBrowseItems, formatValue, type FoodGroup, type FoodSearchItem } from "@/api/types/meals";
import { colors, ErrorRetry, SmallButton, styles } from "@/components/ui";
import { PreparationBadge, SourceBadge } from "./FoodSearch";

function GroupChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => ({
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? colors.brand : "#e5e7eb",
        backgroundColor: active ? colors.brand : pressed ? "#f3f4f6" : colors.white,
        paddingHorizontal: 12,
        paddingVertical: 6,
      })}
    >
      <Text style={{ fontSize: 13, color: active ? colors.white : colors.text }}>{label}</Text>
    </Pressable>
  );
}

function BrowseItem({ item, onPress }: { item: FoodSearchItem; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Chọn ${item.name_vi}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { padding: 12, gap: 4 }, pressed && { backgroundColor: "#f0fdf4" }]}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <Text style={[styles.text, { flex: 1, fontWeight: "600", color: colors.text }]}>{item.name_vi}</Text>
        <Text style={styles.muted}>{formatValue(item.per_100g.energy_kcal, "kcal")} / 100 g</Text>
      </View>
      {item.name_original ? (
        <Text style={[styles.muted, { fontStyle: "italic" }]}>{item.name_original}</Text>
      ) : null}
      <Text style={styles.muted}>{item.group_name}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
        <PreparationBadge value={item.preparation} />
        <SourceBadge label={item.source.label} />
      </View>
    </Pressable>
  );
}

export function FoodBrowser({ onSelect }: { onSelect: (item: FoodSearchItem) => void }) {
  const [group, setGroup] = useState<string | null>(null);
  const [groups, setGroups] = useState<FoodGroup[]>([]);
  const [items, setItems] = useState<FoodSearchItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0); // tăng khi bấm Thử lại

  // Trang 1 mỗi khi đổi nhóm; trang sau khi bấm "Xem thêm". Huỷ yêu cầu cũ khi đổi nhóm giữa chừng.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    foodsApi
      .browse({ group, page }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setGroups(data.groups);
        setTotal(data.total);
        setHasMore(data.has_more);
        setItems((prev) => (page === 1 ? data.items : appendBrowseItems(prev, data.items)));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) return; // client đã đăng xuất
        setError("Không tải được danh mục thực phẩm lúc này.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [group, page, attempt]);

  const changeGroup = (value: string | null) => {
    if (value === group) return;
    setItems([]);
    setPage(1);
    setGroup(value);
  };

  return (
    <View style={{ gap: 10 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
        keyboardShouldPersistTaps="handled"
      >
        <GroupChip label="Tất cả nhóm" active={group === null} onPress={() => changeGroup(null)} />
        {groups.map((g) => (
          <GroupChip
            key={g.name}
            label={`${g.name} (${g.count.toLocaleString("vi-VN")})`}
            active={group === g.name}
            onPress={() => changeGroup(g.name)}
          />
        ))}
      </ScrollView>

      {!error && items.length > 0 && (
        <Text style={styles.muted}>
          Đang xem {items.length.toLocaleString("vi-VN")} / {total.toLocaleString("vi-VN")} mục. Số liệu trên 100 g, kèm
          nguồn.
        </Text>
      )}
      {error ? <ErrorRetry message={error} onRetry={() => setAttempt((n) => n + 1)} /> : null}
      {!loading && !error && items.length === 0 && <Text style={styles.muted}>Nhóm này chưa có mục nào.</Text>}

      {items.map((item) => (
        <BrowseItem key={item.id} item={item} onPress={() => onSelect(item)} />
      ))}

      {loading && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.muted}>Đang tải…</Text>
        </View>
      )}
      {!loading && !error && hasMore && (
        <View style={{ alignItems: "center" }}>
          <SmallButton title="Xem thêm" onPress={() => setPage((p) => p + 1)} />
        </View>
      )}
    </View>
  );
}
