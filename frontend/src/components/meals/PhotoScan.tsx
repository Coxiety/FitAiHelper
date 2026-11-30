"use client";

/**
 * Quét ảnh bữa ăn (POST /meals/analyze-photo) trong form thêm món. Luồng:
 *   1. Chưa đồng ý → hiện NGUYÊN VĂN câu thông báo của server (ảnh gửi tới Google Gemini, không lưu ảnh…) + ô đánh
 *      dấu + nút Đồng ý (PUT /meals/photo-consent). Có nút rút lại đồng ý (DELETE).
 *   2. Chọn ảnh → thu nhỏ bằng canvas (cạnh dài 1280 px, JPEG; canvas không mang EXIF/GPS) → gửi. Server vẫn tự làm
 *      sạch lại ảnh (chốt chặn chính).
 *   3. Xem lại (G10): mỗi thành phần một dòng, mục đã CHỌN SẴN khi server chắc (đúng tên hoặc đứng đầu thứ tự ưu
 *      tiên); nút "Đổi" mở các mục khác (mục gần giống đóng sẵn) và ô tìm món khác; nút "Bỏ" / "Hoàn tác". Từ nhiều
 *      nghĩa, chỉ có dạng sống, chưa có trong dữ liệu: không chọn sẵn. Số gam ƯỚC LƯỢNG, sửa bằng ô nhập hoặc nút ±.
 *      Tổng kcal của bữa ở đầu; đồ ăn kèm (nước chấm, đồ chua...) chỉ ghi chú, chưa tính. Món gộp (vd. "Cơm tấm
 *      sườn") là lựa chọn "Ghi cả món" thay cho các thành phần. Không dòng nào được tự lưu.
 *   4. "Lưu N món" → POST /meals từng món (server tự tính số liệu từ bảng foods). Lỗi giữa chừng: dòng đã lưu
 *      được đánh dấu để không lưu trùng khi bấm lại.
 * Ảnh không được lưu ở trình duyệt (không localStorage, không giữ sau khi gửi).
 *
 * Phỏng theo Coxiety/FitAiHelper@6bd9281, 4e8dafb (Hai Dong Nguyen): màn scan-meal (danh sách sửa được, câu "ảnh 2D").
 * Viết lại cho web với bước đồng ý, chọn mục khi mơ hồ và lưu qua POST /meals.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { PreparationBadge, SourceBadge } from "@/components/meals/FoodBadges";
import { cn } from "@/lib/utils";
import {
  GRAM_STEPS,
  MEAL_TYPES,
  PREPARATION_LABELS,
  buildDishRow,
  buildPhotoDraft,
  foodsApi,
  formatValue,
  mealsApi,
  parseGrams,
  photoApi,
  photoMealTotal,
  photoTargetSize,
  rowReady,
  scalePreview,
  splitOptions,
  stepGrams,
  type FoodSearchItem,
  type MealType,
  type PhotoAnalysis,
  type PhotoDishOption,
  type PhotoDraftRow,
  type PhotoScanStatus,
} from "@/lib/meals";

/** Câu lỗi của server cho các mã đã biết (đều là câu chung, không chứa chi tiết nội bộ). */
const SERVER_TEXT_STATUSES = new Set([403, 413, 415, 422, 429, 503]);

function errorText(err: any, fallback: string): string {
  const message = err?.message;
  if (SERVER_TEXT_STATUSES.has(err?.status) && typeof message === "string" && !message.startsWith("[object")) {
    return message;
  }
  return fallback;
}

/** Thu nhỏ ảnh bằng canvas (xoay theo EXIF khi trình duyệt hỗ trợ); JPEG mới không mang siêu dữ liệu. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = photoTargetSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.fillStyle = "#ffffff"; // ảnh PNG trong suốt → nền trắng
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.85)
    );
  } finally {
    bitmap.close();
  }
}

function ConsentBox({
  status,
  busy,
  onConsent,
}: {
  status: PhotoScanStatus;
  busy: boolean;
  onConsent: () => void;
}) {
  const [checked, setChecked] = useState(false);
  return (
    <div className="space-y-3 rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-950 ring-1 ring-inset ring-sky-200">
      <p className="font-medium">Trước khi quét ảnh</p>
      <p className="leading-relaxed">{status.notice}</p>
      <p className="text-xs text-sky-800">
        Mỗi ngày {status.daily_limit} lượt quét, ảnh tối đa {(status.max_bytes / (1024 * 1024)).toLocaleString("vi-VN")} MB
        (JPEG, PNG, WebP).
      </p>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>Tôi đã đọc và đồng ý gửi ảnh bữa ăn tới {status.provider} để nhận diện món.</span>
      </label>
      <div className="flex justify-end">
        <Button size="sm" onClick={onConsent} loading={busy} disabled={!checked}>
          Đồng ý
        </Button>
      </div>
    </div>
  );
}

function OptionButton({ food, active, onPick }: { food: FoodSearchItem; active: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      className={cn(
        "rounded-full px-2.5 py-1 text-left text-xs ring-1",
        active ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-gray-300 hover:bg-gray-100"
      )}
    >
      {food.name_vi} · {PREPARATION_LABELS[food.preparation]} · {food.source.label}
    </button>
  );
}

/** Bảng "Đổi": mục khác của thành phần (mục gần giống để riêng, đóng sẵn) + ô tìm món khác (GET /foods). */
function ChangePanel({
  row,
  onPick,
  onUnauthorized,
}: {
  row: PhotoDraftRow;
  onPick: (food: FoodSearchItem) => void;
  onUnauthorized: () => void;
}) {
  const { matches, similar } = splitOptions(row.item?.options ?? []);
  const [q, setQ] = useState(row.item?.name ?? "");
  const [found, setFound] = useState<FoodSearchItem[] | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const search = async () => {
    const text = q.trim();
    if (!text) return;
    setLoading(true);
    setMessage("");
    try {
      const res = await foodsApi.search(text);
      if (res.status === "ambiguous" && res.ambiguity) {
        setFound([]);
        setMessage(
          `“${res.ambiguity.term}” có nhiều nghĩa: ${res.ambiguity.meanings.map((m) => m.label).join("; ")}. Hãy gõ cụ thể hơn.`
        );
      } else {
        setFound(res.items);
        if (res.raw_only) setMessage(res.raw_only.note);
        else if (res.items.length === 0) setMessage("Không tìm thấy mục nào.");
        else if (res.items.every((i) => i.is_suggestion)) setMessage("Không có mục đúng tên; các mục dưới chỉ gần giống (thực phẩm khác).");
      }
    } catch (err: any) {
      if (err?.status === 401) return onUnauthorized();
      setMessage("Không tìm được lúc này. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2 rounded-md bg-gray-50 px-2 py-2">
      {matches.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {matches.map((o) => (
            <OptionButton key={o.id} food={o} active={row.chosen?.id === o.id} onPick={() => onPick(o)} />
          ))}
        </div>
      )}
      {similar.length > 0 && (
        <details className="text-xs text-gray-600">
          <summary className="cursor-pointer">Mục gần giống (là thực phẩm khác) · {similar.length}</summary>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {similar.map((o) => (
              <OptionButton key={o.id} food={o} active={row.chosen?.id === o.id} onPick={() => onPick(o)} />
            ))}
          </div>
        </details>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tìm món khác theo tên"
          aria-label="Tìm món khác theo tên"
          className="min-w-0 flex-1 rounded-lg border border-gray-300 px-2 py-1 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
        />
        <Button size="sm" variant="secondary" type="submit" loading={loading}>
          Tìm
        </Button>
      </form>
      {message && <p className="text-xs text-amber-800">{message}</p>}
      {found && found.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {found.map((o) => (
            <OptionButton key={o.id} food={o} active={row.chosen?.id === o.id} onPick={() => onPick(o)} />
          ))}
        </div>
      )}
    </div>
  );
}

function DraftRow({
  row,
  onChange,
  onUnauthorized,
}: {
  row: PhotoDraftRow;
  onChange: (patch: Partial<PhotoDraftRow>) => void;
  onUnauthorized: () => void;
}) {
  const { item, chosen } = row;
  const grams = parseGrams(row.gramsText);
  const autoPicked = item?.status === "match" && chosen?.id === item.food?.id;
  // Chưa có mục nào được chọn thì mở sẵn bảng "Đổi" để người dùng chọn / tìm
  const [changing, setChanging] = useState(chosen === null);

  if (!row.include) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-gray-200 px-3 py-2 text-sm text-gray-400">
        <span className="line-through">{row.label}</span>
        <Button size="sm" variant="ghost" onClick={() => onChange({ include: true })}>
          Hoàn tác
        </Button>
      </div>
    );
  }

  return (
    <div className={cn("space-y-2 rounded-lg border px-3 py-2", row.saved ? "border-green-200 bg-green-50/50" : "border-gray-200")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900">{row.label}</p>
          {item && (
            <p className="text-xs text-gray-500">
              Trong ảnh: {item.display_name}
              {item.cooking && item.cooking !== "không rõ" ? ` · ${item.cooking}` : ""}
            </p>
          )}
        </div>
        {row.saved ? (
          <span className="text-xs font-medium text-green-700">Đã lưu</span>
        ) : (
          <div className="flex shrink-0 gap-1">
            <Button size="sm" variant="secondary" onClick={() => setChanging((v) => !v)} aria-expanded={changing}>
              {chosen ? "Đổi" : item?.status === "choose" ? "Chọn mục" : "Tìm món khác"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onChange({ include: false })}>
              Bỏ
            </Button>
          </div>
        )}
      </div>

      {chosen && (
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-gray-800">
          {chosen.name_vi} <PreparationBadge value={chosen.preparation} /> <SourceBadge label={chosen.source.label} />
          {autoPicked && <span className="rounded bg-brand-50 px-1.5 py-0.5 text-xs text-brand-800">chọn sẵn</span>}
          {item?.side && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-700">đồ ăn kèm</span>}
          {item?.approx_label && autoPicked && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">{item.approx_label}</span>
          )}
        </p>
      )}
      {item?.note && (!chosen || autoPicked) && (
        <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">{item.note}</p>
      )}

      {changing && !row.saved && (
        <ChangePanel
          row={row}
          onUnauthorized={onUnauthorized}
          onPick={(food) => {
            onChange({ chosen: food });
            setChanging(false);
          }}
        />
      )}

      {chosen && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="text-xs text-gray-700">
            <span>Số gam (ước lượng{item?.grams_source === "default" ? ", khẩu phần mặc định của nhóm" : ""})</span>
            <div className="mt-1 flex items-center gap-1">
              {GRAM_STEPS.filter((d) => d < 0).map((d) => (
                <Button key={d} size="sm" variant="ghost" disabled={row.saved} onClick={() => onChange({ gramsText: stepGrams(row.gramsText, d) })}>
                  {d}
                </Button>
              ))}
              <input
                type="number"
                inputMode="decimal"
                min={1}
                value={row.gramsText}
                disabled={row.saved}
                onChange={(e) => onChange({ gramsText: e.target.value })}
                aria-label={`Số gam ${row.label}`}
                className="block w-20 rounded-lg border border-gray-300 px-2 py-1 text-center text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
              />
              {GRAM_STEPS.filter((d) => d > 0).map((d) => (
                <Button key={d} size="sm" variant="ghost" disabled={row.saved} onClick={() => onChange({ gramsText: stepGrams(row.gramsText, d) })}>
                  +{d}
                </Button>
              ))}
            </div>
          </div>
          {grams !== null && (
            <p className="text-xs text-brand-900">
              ≈ {formatValue(scalePreview(chosen.per_100g.energy_kcal, grams), "kcal")} · protein{" "}
              {formatValue(scalePreview(chosen.per_100g.protein_g, grams), "g")} · chất béo{" "}
              {formatValue(scalePreview(chosen.per_100g.fat_g, grams), "g")} · carb{" "}
              {formatValue(scalePreview(chosen.per_100g.carb_g, grams), "g")}
            </p>
          )}
        </div>
      )}
      {chosen && grams === null && !row.saved && (
        <p className="text-xs text-red-600">Nhập số gam lớn hơn 0 và tối đa 5000 g.</p>
      )}
    </div>
  );
}

/** Tổng kcal của bữa (ước lượng), đồ ăn kèm chưa tính, ghi chú về số gam. */
function MealTotal({ result, rows }: { result: PhotoAnalysis; rows: PhotoDraftRow[] }) {
  const total = photoMealTotal(rows);
  return (
    <div className="space-y-1 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-950 ring-1 ring-inset ring-brand-200">
      {result.dish_name && <p className="text-xs text-brand-800">Món nhận ra: {result.dish_name}</p>}
      <p className="text-base font-semibold">
        Tổng bữa (ước lượng): {total.kcal.toLocaleString("vi-VN")} kcal
      </p>
      <p className="text-xs">
        Tính từ {total.counted} món đã chọn
        {total.pending > 0 ? ` · ${total.pending} món chưa chọn mục hoặc số gam chưa hợp lệ (chưa tính)` : ""}
        {total.missing > 0 ? ` · ${total.missing} món không có số liệu năng lượng` : ""}.
      </p>
      <p className="text-xs font-medium">
        {result.extras_note}
        {result.extras.length > 0 ? ` Trong ảnh có: ${result.extras.join(", ")}.` : ""}
      </p>
      <p className="text-xs text-brand-800">{result.portion_note}</p>
    </div>
  );
}

interface PhotoScanProps {
  date: string;
  initialMealType: MealType;
  onSaved: () => void;
  onUnauthorized: () => void;
}

export function PhotoScan({ date, initialMealType, onSaved, onUnauthorized }: PhotoScanProps) {
  const [status, setStatus] = useState<PhotoScanStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PhotoAnalysis | null>(null);
  const [rows, setRows] = useState<PhotoDraftRow[]>([]);
  // Món gộp đang dùng thay cho các thành phần; componentRows giữ các dòng thành phần để quay lại
  const [dish, setDish] = useState<PhotoDishOption | null>(null);
  const [componentRows, setComponentRows] = useState<PhotoDraftRow[]>([]);
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleError = (err: any, fallback: string, set: (s: string) => void) => {
    if (err?.status === 401) return onUnauthorized();
    set(errorText(err, fallback));
  };

  const loadStatus = () => {
    setStatusError("");
    photoApi
      .status()
      .then(setStatus)
      .catch((err) => handleError(err, "Không tải được trạng thái quét ảnh lúc này.", setStatusError));
  };

  useEffect(loadStatus, []); // eslint-disable-line react-hooks/exhaustive-deps

  const consent = async () => {
    setBusy(true);
    try {
      setStatus(await photoApi.consent());
    } catch (err) {
      handleError(err, "Không ghi nhận được đồng ý lúc này. Vui lòng thử lại.", setStatusError);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    setBusy(true);
    try {
      setStatus(await photoApi.revoke());
      setResult(null);
      setRows([]);
      setDish(null);
    } catch (err) {
      handleError(err, "Không rút lại được đồng ý lúc này. Vui lòng thử lại.", setStatusError);
    } finally {
      setBusy(false);
    }
  };

  const scan = async (file: File) => {
    if (!status) return;
    setError("");
    setResult(null);
    setRows([]);
    setDish(null);
    setScanning(true);
    try {
      let photo: Blob;
      try {
        photo = await shrinkPhoto(file);
      } catch {
        // Trình duyệt không đọc được ảnh (vd. HEIC trên Chrome): gửi nguyên tệp nếu đúng loại và cỡ, server sẽ kiểm
        if (!status.accepted_types.includes(file.type)) {
          setError("Trình duyệt không đọc được ảnh này. Hãy chọn ảnh JPEG, PNG hoặc WebP.");
          return;
        }
        photo = file;
      }
      if (photo.size > status.max_bytes) {
        setError(`Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn ${(status.max_bytes / (1024 * 1024)).toLocaleString("vi-VN")} MB.`);
        return;
      }
      const data = await photoApi.analyze(photo);
      setResult(data);
      setRows(buildPhotoDraft(data.items));
      setStatus((s) => (s ? { ...s, remaining_today: data.remaining_today, used_today: s.daily_limit - data.remaining_today } : s));
    } catch (err: any) {
      handleError(err, "Không quét được ảnh lúc này. Vui lòng thử lại.", setError);
      if (err?.status === 403 || err?.status === 429) loadStatus();
    } finally {
      setScanning(false);
      if (fileRef.current) fileRef.current.value = ""; // không giữ tệp trong ô chọn
    }
  };

  const updateRow = (key: string, patch: Partial<PhotoDraftRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const ready = rows.filter(rowReady);
  const anySaved = rows.some((r) => r.saved);

  const chooseDish = (option: PhotoDishOption) => {
    setComponentRows(rows);
    setRows([buildDishRow(option)]);
    setDish(option);
  };
  const chooseComponents = () => {
    setRows(componentRows);
    setDish(null);
  };

  const save = async () => {
    if (ready.length === 0 || saving) return;
    setSaving(true);
    setError("");
    let failed = false;
    for (const row of ready) {
      try {
        await mealsApi.create({ food_id: row.chosen!.id, grams: parseGrams(row.gramsText)!, meal_type: mealType, eaten_on: date });
        updateRow(row.key, { saved: true });
      } catch (err: any) {
        if (err?.status === 401) return onUnauthorized();
        setError(errorText(err, `Không lưu được "${row.label}". Các món đã lưu được đánh dấu; bấm Lưu để thử lại.`));
        failed = true;
        break;
      }
    }
    setSaving(false);
    if (!failed) onSaved();
  };

  if (statusError && !status) {
    return (
      <p className="flex items-center gap-2 text-sm text-red-600">
        {statusError}
        <Button size="sm" variant="ghost" onClick={loadStatus}>
          Thử lại
        </Button>
      </p>
    );
  }
  if (!status) return <p className="text-sm text-gray-400">Đang tải…</p>;
  if (status.daily_limit === 0) {
    return <p className="text-sm text-gray-500">Chức năng quét ảnh đang tắt. Bạn vẫn có thể tìm hoặc duyệt danh mục.</p>;
  }
  if (!status.consented) {
    return (
      <div className="space-y-2">
        <ConsentBox status={status} busy={busy} onConsent={consent} />
        {statusError && <p className="text-sm text-red-600">{statusError}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
        <span>
          Còn {status.remaining_today}/{status.daily_limit} lượt quét hôm nay · ảnh gửi tới {status.provider}, không lưu trên FitAI
        </span>
        <Button size="sm" variant="ghost" onClick={revoke} disabled={busy || scanning || saving}>
          Rút lại đồng ý
        </Button>
      </div>
      {statusError && <p className="text-sm text-red-600">{statusError}</p>}

      <label
        className={cn(
          "flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-4 py-5 text-sm",
          scanning || status.remaining_today === 0
            ? "cursor-not-allowed border-gray-200 text-gray-400"
            : "border-brand-300 text-brand-800 hover:bg-brand-50/40"
        )}
      >
        <span className="font-medium">{scanning ? "Đang nhận diện…" : "Chọn hoặc chụp ảnh bữa ăn"}</span>
        <span className="text-xs text-gray-500">JPEG, PNG hoặc WebP; ảnh được thu nhỏ trước khi gửi</span>
        <input
          ref={fileRef}
          type="file"
          accept={status.accepted_types.join(",")}
          className="sr-only"
          disabled={scanning || saving || status.remaining_today === 0}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void scan(file);
          }}
        />
      </label>
      {status.remaining_today === 0 && (
        <p className="text-sm text-amber-700">
          Bạn đã dùng hết lượt quét hôm nay. Lượt mới được tính lại lúc 0 giờ (giờ Việt Nam).
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {result && (
        <div className="space-y-3">
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{result.disclaimer}</p>
          <MealTotal result={result} rows={rows} />
          {result.dish_options.length > 0 && !anySaved && (
            <div className="space-y-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm">
              {dish ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Đang ghi cả món: {dish.food.name_vi} ({dish.food.source.label})</span>
                  <Button size="sm" variant="secondary" onClick={chooseComponents}>
                    Tách thành phần
                  </Button>
                </div>
              ) : (
                <>
                  <p className="text-xs text-gray-600">Bảng có món gộp do quản trị viên nhập; có thể ghi cả món thay cho các thành phần:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {result.dish_options.map((d) => (
                      <Button key={d.food.id} size="sm" variant="secondary" onClick={() => chooseDish(d)}>
                        Ghi cả món: {d.food.name_vi}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {rows.map((row) => (
            <DraftRow
              key={row.key}
              row={row}
              onChange={(patch) => updateRow(row.key, patch)}
              onUnauthorized={onUnauthorized}
            />
          ))}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="text-sm text-gray-700">
              Bữa
              <select
                value={mealType}
                onChange={(e) => setMealType(e.target.value as MealType)}
                className="mt-1 block rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
              >
                {MEAL_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <Button onClick={save} loading={saving} disabled={ready.length === 0}>
              {ready.length > 0 ? `Lưu ${ready.length} món` : "Chọn món để lưu"}
            </Button>
          </div>
          <p className="text-xs text-gray-500">
            Giá trị lưu vào nhật ký do hệ thống tính từ bảng thực phẩm theo số gam bạn nhập.
          </p>
        </div>
      )}
    </div>
  );
}
