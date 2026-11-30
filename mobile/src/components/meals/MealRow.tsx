/** Một món trong nhật ký: sửa số gam tại chỗ, xoá có hộp xác nhận (giống MealRow của web). */
import { useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";

import { ApiError, friendlyError } from "@/api/client";
import { mealsApi } from "@/api/meals";
import { formatValue, MAX_GRAMS, type MealEntry } from "@/api/types/meals";
import { Badge, colors, SmallButton, styles } from "@/components/ui";
import { parseGrams } from "@/lib/grams";


export function MealRow({ entry, onChanged }: { entry: MealEntry; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [gramsText, setGramsText] = useState(String(entry.grams));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const grams = parseGrams(gramsText);

  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await action();
      setEditing(false);
      onChanged();
    } catch (err) {
      // 401: client đã đăng xuất, màn hình sẽ tự chuyển
      if (err instanceof ApiError && err.status === 401) return;
      setError(friendlyError(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () =>
    Alert.alert("Xoá món này?", `${entry.food_name} · ${formatValue(entry.grams, entry.unit)}`, [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: () => void run(() => mealsApi.remove(entry.id), "Không xoá được. Vui lòng thử lại."),
      },
    ]);

  return (
    <View style={{ paddingVertical: 10, gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.text, { fontWeight: "500", color: colors.text }]}>{entry.food_name}</Text>
          {entry.source === "label" ? (
            <View style={{ flexDirection: "row", marginTop: 2 }}>
              <Badge text="từ nhãn bao bì" bg="#f0f9ff" fg="#075985" />
            </View>
          ) : null}
          <Text style={styles.muted}>
            {formatValue(entry.grams, entry.unit)} · {formatValue(entry.energy_kcal, "kcal")}
            {entry.serving_text ? ` · khẩu phần trên nhãn: ${entry.serving_text}` : ""}
          </Text>
          {entry.carb_note ? <Text style={[styles.muted, { fontSize: 12 }]}>{entry.carb_note}</Text> : null}
        </View>
        {!editing && (
          <>
            <SmallButton
              title="Sửa"
              accessibilityLabel={`Sửa lượng ăn ${entry.food_name}`}
              disabled={busy}
              onPress={() => {
                setGramsText(String(entry.grams));
                setError("");
                setEditing(true);
              }}
            />
            <SmallButton
              title="Xoá"
              tone="danger"
              accessibilityLabel={`Xoá ${entry.food_name}`}
              disabled={busy}
              onPress={confirmDelete}
            />
          </>
        )}
      </View>

      {editing && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TextInput
            accessibilityLabel={entry.unit === "ml" ? "Số ml" : "Số gam"}
            value={gramsText}
            onChangeText={setGramsText}
            keyboardType="decimal-pad"
            autoFocus
            selectTextOnFocus
            editable={!busy}
            style={[styles.input, { width: 110, paddingVertical: 6 }]}
          />
          <Text style={styles.muted}>{entry.unit}</Text>
          <View style={{ flex: 1 }} />
          <SmallButton
            title={busy ? "Đang lưu…" : "Lưu"}
            disabled={busy || grams === null}
            onPress={() =>
              grams !== null &&
              void run(() => mealsApi.update(entry.id, { grams }), "Không sửa được. Vui lòng thử lại.")
            }
          />
          <SmallButton title="Huỷ" tone="muted" disabled={busy} onPress={() => setEditing(false)} />
        </View>
      )}
      {editing && grams === null && (
        <Text style={{ color: colors.errorText, fontSize: 12 }}>
          Lượng ăn phải lớn hơn 0 và tối đa {MAX_GRAMS} {entry.unit}.
        </Text>
      )}
      {error ? <Text style={{ color: colors.errorText, fontSize: 13 }}>{error}</Text> : null}
    </View>
  );
}
