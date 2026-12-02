"""Làm sạch ảnh bữa ăn TRƯỚC khi gửi cho mô hình (lát G2): giới hạn kích thước, chỉ nhận JPEG/PNG/WebP, chặn ảnh
"bom giải nén", xoay theo EXIF rồi mã hoá lại thành JPEG MỚI không mang EXIF/GPS/XMP/ICC, thu nhỏ cạnh dài.

- Mọi thứ ở trong bộ nhớ: không ghi ảnh xuống đĩa, không lưu vào DB, không ghi ảnh hay nội dung ảnh vào log.
- Ảnh gửi đi là ảnh dựng lại từ điểm ảnh (Image.new + paste) nên không còn siêu dữ liệu nào của ảnh gốc.
- Lỗi chỉ mang câu chung (không kèm chi tiết của Pillow); nơi gọi đổi sang mã HTTP (413 / 415).

Ý tưởng quét ảnh lấy từ Coxiety/FitAiHelper@6bd9281, 4e8dafb (Hai Dong Nguyen); bản gốc gửi nguyên ảnh (kể cả EXIF)
tới mô hình. Phần làm sạch ở đây là viết mới.
"""
from __future__ import annotations

import io
import logging
import warnings
from dataclasses import dataclass

from fastapi import UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

# Pillow ghi nội dung thẻ EXIF (kể cả toạ độ GPS, hãng máy) vào log ở mức DEBUG khi đọc ảnh: luôn chặn ở mức INFO
# để ảnh người dùng không lọt vào log dù backend bật DEBUG. Module này tự nó không ghi log.
logging.getLogger("PIL").setLevel(logging.INFO)

ALLOWED_FORMATS = ("JPEG", "PNG", "WEBP")
ALLOWED_MIME = ("image/jpeg", "image/png", "image/webp")
MAX_SIDE_PX = 1280
JPEG_QUALITY = 80
MAX_PIXELS = 40_000_000          # khoảng 7700 × 5200; lớn hơn coi như ảnh quá lớn (chống bom giải nén)
READ_CHUNK = 64 * 1024
OUTPUT_MIME = "image/jpeg"


class PhotoError(ValueError):
    """Ảnh không dùng được; `str(exc)` là câu an toàn để trả người dùng."""


class PhotoTooLarge(PhotoError):
    pass


class PhotoUnsupported(PhotoError):
    pass


TOO_LARGE_TEXT = "Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn {mb} MB."
TOO_MANY_PIXELS_TEXT = "Ảnh có độ phân giải quá lớn. Hãy chụp lại hoặc chọn ảnh khác."
UNSUPPORTED_TEXT = "Chỉ nhận ảnh JPEG, PNG hoặc WebP còn đọc được."


@dataclass(frozen=True)
class CleanPhoto:
    data: bytes
    width: int
    height: int
    mime_type: str = OUTPUT_MIME


def _mb(max_bytes: int) -> str:
    return f"{max_bytes / (1024 * 1024):g}".replace(".", ",")


async def read_limited(upload: UploadFile, max_bytes: int) -> bytes:
    """Đọc tệp tải lên theo từng khúc, dừng ngay khi vượt `max_bytes` (không đọc hết tệp quá lớn vào bộ nhớ)."""
    buf = bytearray()
    while True:
        chunk = await upload.read(READ_CHUNK)
        if not chunk:
            break
        buf.extend(chunk)
        if len(buf) > max_bytes:
            raise PhotoTooLarge(TOO_LARGE_TEXT.format(mb=_mb(max_bytes)))
    if not buf:
        raise PhotoUnsupported(UNSUPPORTED_TEXT)
    return bytes(buf)


def _to_rgb(img: Image.Image) -> Image.Image:
    """RGB trên nền trắng (ảnh có kênh trong suốt không bị nền đen khi đổi sang JPEG)."""
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.getchannel("A"))
        return bg
    return img.convert("RGB")


def sanitize_photo(data: bytes, max_side: int = MAX_SIDE_PX, quality: int = JPEG_QUALITY) -> CleanPhoto:
    """Ảnh gốc (bytes) → JPEG mới không siêu dữ liệu, cạnh dài ≤ max_side. Ảnh hỏng / định dạng khác → PhotoUnsupported;
    quá nhiều điểm ảnh → PhotoTooLarge."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=ALLOWED_FORMATS) as img:
                if img.format not in ALLOWED_FORMATS:
                    raise PhotoUnsupported(UNSUPPORTED_TEXT)
                width, height = img.size
                if width < 1 or height < 1 or width * height > MAX_PIXELS:
                    raise PhotoTooLarge(TOO_MANY_PIXELS_TEXT)
                img.seek(0)                       # ảnh động: chỉ lấy khung đầu
                img.load()
                upright = ImageOps.exif_transpose(img)   # xoay theo EXIF trước khi bỏ EXIF
                rgb = _to_rgb(upright)
    except PhotoError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise PhotoTooLarge(TOO_MANY_PIXELS_TEXT) from None
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, EOFError):
        raise PhotoUnsupported(UNSUPPORTED_TEXT) from None

    rgb.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    # Dựng ảnh MỚI từ điểm ảnh: không mang theo info (exif, xmp, icc_profile, comment...) của ảnh gốc
    clean = Image.new("RGB", rgb.size)
    clean.paste(rgb)
    out = io.BytesIO()
    clean.save(out, format="JPEG", quality=quality, optimize=True)
    return CleanPhoto(data=out.getvalue(), width=clean.width, height=clean.height)
