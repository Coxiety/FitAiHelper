/**
 * Tìm & duyệt danh sách thực phẩm (GET /foods?q= và GET /foods/browse):
 *   - Mở màn lên là hiện ngay danh mục đồ ăn/thức ăn kèm lọc theo nhóm thực phẩm + nút "Xem thêm".
 *   - Khi gõ >= 2 ký tự (không lọc nhóm): gọi GET /foods?q= để giữ nguyên tìm đồng nghĩa, từ mơ hồ & món sống/chín.
 *   - Khi gõ 1 ký tự hoặc đang chọn nhóm: lọc mượt trên /foods/browse.
 */
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { ApiError, friendlyError } from "@/api/client";
import { foodsApi } from "@/api/meals";
import {
  formatValue,
  PREPARATION_LABELS,
  type Ambiguity,
  type FoodSearchItem,
  type Preparation,
} from "@/api/types/meals";
import { Badge, Button, colors, ErrorRetry, Notice, styles } from "@/components/ui";

const SEARCH_DELAY_MS = 280;
const MIN_SMART_SEARCH_LEN = 2;
const MAX_QUERY_LENGTH = 100;
const PAGE_SIZE = 20;

const MATCH_LABELS: Record<FoodSearchItem["match"], { text: string; bg: string; fg: string }> = {
  exact: { text: "đúng tên", bg: "#f0fdf4", fg: "#15803d" },
  partial: { text: "chứa từ khoá", bg: "#f9fafb", fg: "#4b5563" },
  suggestion: { text: "gợi ý, không phải kết quả đúng tên", bg: "#fffbeb", fg: "#b45309" },
  browse: { text: "từ danh mục", bg: "#f9fafb", fg: "#4b5563" },
};

export function PreparationBadge({ value }: { value: Preparation }) {
  return value === "unknown" ? (
    <Badge text={PREPARATION_LABELS[value]} bg="#f4e6e0" fg={colors.muted} />
  ) : (
    <Badge text={PREPARATION_LABELS[value]} bg="#e8f6fb" fg="#0369a1" />
  );
}

export function SourceBadge({ label }: { label: string }) {
  return <Badge text={label} bg="#e6f5ee" fg={colors.brand} />;
}

function ResultItem({ item, onPress, showMatchBadge }: { item: FoodSearchItem; onPress: () => void; showMatchBadge: boolean }) {
  const match = MATCH_LABELS[item.match];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Chọn ${item.name_vi}${item.is_suggestion ? ", gợi ý" : ""}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { padding: 12, gap: 5 },
        item.is_suggestion && { borderColor: colors.warnBorder },
        pressed && { backgroundColor: "#eff7f2", borderColor: colors.brandMid },
      ]}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <Text style={[styles.text, { flex: 1, fontWeight: "700", color: colors.text }]}>{item.name_vi}</Text>
        <View style={{ borderRadius: 999, backgroundColor: "#f2eeff", paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.calo, fontVariant: ["tabular-nums"] }}>
            {formatValue(item.per_100g.energy_kcal, "kcal")} / 100g
          </Text>
        </View>
      </View>

      {item.name_original ? (
        <Text style={[styles.muted, { fontStyle: "italic", fontSize: 12 }]}>{item.name_original}</Text>
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Text style={{ fontSize: 11.5, color: colors.protein, fontWeight: "600" }}>
          Đạm {formatValue(item.per_100g.protein_g, "g")}
        </Text>
        <Text style={{ fontSize: 11.5, color: colors.fat, fontWeight: "600" }}>
          Béo {formatValue(item.per_100g.fat_g, "g")}
        </Text>
        <Text style={{ fontSize: 11.5, color: colors.carb, fontWeight: "600" }}>
          Carb {formatValue(item.per_100g.carb_g, "g")}
        </Text>
      </View>

      <Text style={[styles.muted, { fontSize: 11.5 }]}>{item.group_name}</Text>

      {item.matched_via ? (
        <Text style={{ color: colors.brand, fontSize: 12 }}>
          Bảng ghi là: {item.name_vi}
          {item.name_original || item.name_en ? ` (${item.name_original || item.name_en})` : ""} — khớp qua{" "}
          {item.matched_via.startsWith("từ khoá") ? item.matched_via : `từ đồng nghĩa “${item.matched_via}”`}
        </Text>
      ) : null}
      {item.note ? <Text style={{ color: colors.warnText, fontSize: 12 }}>{item.note}</Text> : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
        <PreparationBadge value={item.preparation} />
        <SourceBadge label={item.source.label} />
        {showMatchBadge ? <Badge text={match.text} bg={match.bg} fg={match.fg} /> : null}
      </View>
    </Pressable>
  );
}

function AmbiguityBox({ ambiguity, onSearch }: { ambiguity: Ambiguity; onSearch: (q: string) => void }) {
  return (
    <View style={[styles.notice, { backgroundColor: colors.warnBg, borderColor: colors.warnBorder, gap: 8 }]}>
      <Text style={{ color: colors.warnText, fontWeight: "600" }}>
        “{ambiguity.term}” có nhiều nghĩa hoặc chưa có mục chung. Chọn đúng thứ bạn ăn:
      </Text>
      {ambiguity.meanings.map((m) => (
        <View key={m.label} style={{ gap: 6 }}>
          <Text style={{ color: colors.warnText, fontSize: 12 }}>{m.label}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {m.search ? (
              <Chip text={`Tìm “${m.search}”`} onPress={() => onSearch(m.search!)} />
            ) : (
              m.options.map((o) => (
                <Chip
                  key={o.id}
                  text={`${o.name_vi} · ${PREPARATION_LABELS[o.preparation]} · ${o.source_label}`}
                  onPress={() => onSearch(o.name_vi)}
                />
              ))
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

function Chip({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.warnBorder,
        backgroundColor: pressed ? "#fef3c7" : colors.white,
        paddingHorizontal: 10,
        paddingVertical: 6,
      })}
    >
      <Text style={{ fontSize: 13, color: colors.text }}>{text}</Text>
    </Pressable>
  );
}

export function FoodSearch({ onSelect }: { onSelect: (item: FoodSearchItem) => void }) {
  const [query, setQuery] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string>("");
  const [groups, setGroups] = useState<string[]>([]);
  const [items, setItems] = useState<FoodSearchItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState(1);
  const [ambiguity, setAmbiguity] = useState<Ambiguity | null>(null);
  const [rawOnlyNote, setRawOnlyNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const trimmed = query.trim();
  const isSmartSearch = trimmed.length >= MIN_SMART_SEARCH_LEN && !selectedGroup;

  // Khi đổi từ khoá hoặc đổi nhóm → reset về trang 1 và tải danh sách
  useEffect(() => {
    setPage(1);
    const controller = new AbortController();
    const delay = trimmed.length > 0 ? SEARCH_DELAY_MS : 0;

    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        if (isSmartSearch) {
          const data = await foodsApi.search(trimmed, controller.signal);
          if (controller.signal.aborted) return;
          setItems(data.items);
          setTotal(data.items.length);
          setAmbiguity(data.status === "ambiguous" ? data.ambiguity : null);
          setRawOnlyNote(data.status === "raw_only" && data.raw_only ? data.raw_only.note : "");
        } else {
          const data = await foodsApi.browse({
            group: selectedGroup || undefined,
            page: 1,
            pageSize: PAGE_SIZE,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          setItems(data.items);
          setTotal(data.total);
          if (data.groups.length > 0) setGroups(data.groups.map((g) => g.name));
          setAmbiguity(null);
          setRawOnlyNote("");
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) return;
        setError(friendlyError(err, "Không tải được danh sách thực phẩm lúc này. Vui lòng thử lại."));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, delay);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, selectedGroup, isSmartSearch, attempt]);

  const loadMore = async () => {
    if (loadingMore || loading || isSmartSearch || items.length >= total) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const data = await foodsApi.browse({
        group: selectedGroup || undefined,
        page: nextPage,
        pageSize: PAGE_SIZE,
      });
      setPage(nextPage);
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const merged = [...prev];
        for (const it of data.items) {
          if (!seen.has(it.id)) merged.push(it);
        }
        return merged;
      });
      setTotal(data.total);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(friendlyError(err, "Không tải thêm được thực phẩm."));
    } finally {
      setLoadingMore(false);
    }
  };

  const allSuggestions = isSmartSearch && items.length > 0 && items.every((r) => r.is_suggestion);
  const canLoadMore = !isSmartSearch && items.length < total;

  return (
    <View style={{ gap: 10 }}>
      {/* Ô tìm kiếm kèm icon & nút xoá nhanh */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 12,
          backgroundColor: colors.pureWhite,
          paddingHorizontal: 12,
        }}
      >
        <Ionicons name="search-outline" size={18} color={colors.muted} />
        <TextInput
          accessibilityLabel="Tìm thực phẩm"
          value={query}
          onChangeText={setQuery}
          placeholder="Tìm đồ ăn/thức ăn (vd: phở, cơm, ức gà, trứng…)"
          placeholderTextColor={colors.subtle}
          autoCorrect={false}
          returnKeyType="search"
          maxLength={MAX_QUERY_LENGTH}
          style={{ flex: 1, paddingVertical: 11, fontSize: 15, color: colors.text }}
        />
        {query.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Xoá từ khoá" onPress={() => setQuery("")} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.subtle} />
          </Pressable>
        ) : null}
      </View>

      {/* Bộ lọc nhóm thực phẩm ngang */}
      {groups.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelectedGroup("")}
            style={{
              borderRadius: 999,
              borderWidth: 1,
              borderColor: selectedGroup === "" ? colors.brand : colors.line,
              backgroundColor: selectedGroup === "" ? colors.brand : colors.pureWhite,
              paddingHorizontal: 12,
              paddingVertical: 6,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: selectedGroup === "" ? "#ffffff" : colors.text }}>
              Tất cả nhóm
            </Text>
          </Pressable>
          {groups.map((g) => {
            const active = selectedGroup === g;
            return (
              <Pressable
                key={g}
                accessibilityRole="button"
                onPress={() => setSelectedGroup(active ? "" : g)}
                style={{
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: active ? colors.brand : colors.line,
                  backgroundColor: active ? colors.brand : colors.pureWhite,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: active ? "700" : "500", color: active ? "#ffffff" : colors.text }}>
                  {g}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Thanh trạng thái danh sách */}
      {!loading && !error && !ambiguity ? (
        <Text style={[styles.muted, { fontSize: 12 }]}>
          {isSmartSearch
            ? `Tìm thấy ${items.length} kết quả cho “${trimmed}”`
            : selectedGroup
              ? `Nhóm “${selectedGroup}”: hiển thị ${items.length} / ${total} món`
              : `Danh mục thực phẩm: hiển thị ${items.length} / ${total.toLocaleString("vi-VN")} món`}
        </Text>
      ) : null}

      {loading ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 }}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.muted}>Đang tải danh sách đồ ăn…</Text>
        </View>
      ) : null}

      {error ? <ErrorRetry message={error} onRetry={() => setAttempt((n) => n + 1)} /> : null}

      {rawOnlyNote ? (
        <Notice kind="warn">{rawOnlyNote} Số liệu bên dưới là của thực phẩm SỐNG, chưa nấu.</Notice>
      ) : null}
      {ambiguity ? <AmbiguityBox ambiguity={ambiguity} onSearch={setQuery} /> : null}

      {!loading && !error && !ambiguity && items.length === 0 ? (
        <Text style={styles.muted}>
          {trimmed ? `Không có thực phẩm nào khớp “${trimmed}” trong dữ liệu.` : "Chưa có thực phẩm trong danh sách."}
        </Text>
      ) : null}

      {allSuggestions ? (
        <Notice kind="warn">
          Không có mục đúng tên “{trimmed}”. Dưới đây là các mục gần nhất — đây là thực phẩm khác.
        </Notice>
      ) : null}

      {items.map((item) => (
        <ResultItem
          key={item.id}
          item={item}
          showMatchBadge={isSmartSearch}
          onPress={() => onSelect(item)}
        />
      ))}

      {canLoadMore ? (
        <Button
          title={loadingMore ? "Đang tải thêm…" : `Xem thêm (${total - items.length} món còn lại)`}
          variant="secondary"
          loading={loadingMore}
          onPress={() => void loadMore()}
        />
      ) : null}
    </View>
  );
}
