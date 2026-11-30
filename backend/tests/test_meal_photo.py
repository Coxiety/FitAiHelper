"""Tests services/meal_photo.py: làm sạch ảnh trước khi gửi mô hình (lát G2). Không DB, không gọi mô hình.

Ảnh thử dựng bằng Pillow trong bộ nhớ (có EXIF gồm GPS, XMP, chiều xoay) rồi kiểm ảnh ra là JPEG mới, không còn siêu
dữ liệu, đúng chiều, cạnh dài ≤ 1280.
"""
import io
import os
import re

import pytest
from PIL import Image
from starlette.datastructures import UploadFile

from services import meal_photo as mp

GPS_IFD = 0x8825
ORIENTATION = 0x0112
MAKE = 0x010F


def jpeg_with_metadata(size=(400, 200), orientation=6) -> bytes:
    img = Image.new("RGB", size, (200, 30, 30))
    exif = Image.Exif()
    exif[ORIENTATION] = orientation
    exif[MAKE] = "ZqCameraMake"
    exif[GPS_IFD] = {1: "N", 2: (10.0, 46.0, 30.0), 3: "E", 4: (106.0, 40.0, 15.0)}
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif, xmp=b"<x:xmpmeta>ZqXmpMarker</x:xmpmeta>",
             icc_profile=b"ZqIccProfile" + b"\0" * 64, comment=b"ZqComment")
    return buf.getvalue()


def encode(img: Image.Image, fmt: str, **kw) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format=fmt, **kw)
    return buf.getvalue()


# ── Xoá siêu dữ liệu, xoay đúng chiều ────────────────────────────────────────
def test_source_photo_really_has_metadata():
    """Điều kiện của test dưới: ảnh nguồn đúng là có EXIF, GPS, XMP."""
    src = jpeg_with_metadata()
    with Image.open(io.BytesIO(src)) as img:
        exif = img.getexif()
        assert exif[MAKE] == "ZqCameraMake" and exif.get_ifd(GPS_IFD)
    assert b"ZqXmpMarker" in src and b"ZqCameraMake" in src


def test_strips_exif_gps_xmp_icc_comment_and_applies_orientation():
    out = mp.sanitize_photo(jpeg_with_metadata(size=(400, 200), orientation=6))
    assert out.mime_type == "image/jpeg" and out.data[:2] == b"\xff\xd8"
    assert (out.width, out.height) == (200, 400)            # orientation 6 = xoay 90°: hai cạnh đổi chỗ
    for marker in (b"Exif", b"ZqCameraMake", b"ZqXmpMarker", b"ZqIccProfile", b"ZqComment", b"http://ns.adobe.com"):
        assert marker not in out.data
    with Image.open(io.BytesIO(out.data)) as img:
        assert img.format == "JPEG" and img.size == (200, 400)
        assert len(img.getexif()) == 0 and not img.getexif().get_ifd(GPS_IFD)
        assert not ({"exif", "xmp", "icc_profile", "comment"} & set(img.info))


def test_large_photo_is_shrunk_keeping_ratio():
    out = mp.sanitize_photo(encode(Image.new("RGB", (3000, 2000), "green"), "JPEG"))
    assert (out.width, out.height) == (1280, 853)


def test_small_photo_is_not_enlarged():
    out = mp.sanitize_photo(encode(Image.new("RGB", (300, 200), "green"), "PNG"))
    assert (out.width, out.height) == (300, 200)


def test_transparent_png_becomes_rgb_on_white():
    img = Image.new("RGBA", (50, 40), (0, 0, 0, 0))
    out = mp.sanitize_photo(encode(img, "PNG"))
    with Image.open(io.BytesIO(out.data)) as clean:
        assert clean.mode == "RGB"
        assert all(c > 245 for c in clean.getpixel((0, 0)))


def test_palette_png_with_transparency_and_webp_are_accepted():
    pal = Image.new("P", (30, 30), 0)
    pal.info["transparency"] = 0
    assert mp.sanitize_photo(encode(pal, "PNG", transparency=0)).width == 30
    assert mp.sanitize_photo(encode(Image.new("RGB", (64, 48), "blue"), "WEBP")).height == 48


# ── Định dạng không nhận, ảnh hỏng, ảnh quá lớn ──────────────────────────────
@pytest.mark.parametrize("fmt", ["GIF", "BMP", "TIFF"])
def test_other_formats_are_rejected(fmt):
    with pytest.raises(mp.PhotoUnsupported) as exc:
        mp.sanitize_photo(encode(Image.new("RGB", (20, 20), "red"), fmt))
    assert str(exc.value) == mp.UNSUPPORTED_TEXT


@pytest.mark.parametrize("data", [b"", b"not an image at all", b"\xff\xd8\xff\xe0" + os.urandom(200),
                                  b"%PDF-1.7\n" + b"0" * 100])
def test_garbage_is_rejected_with_generic_message(data):
    with pytest.raises(mp.PhotoUnsupported) as exc:
        mp.sanitize_photo(data)
    assert str(exc.value) == mp.UNSUPPORTED_TEXT


def test_truncated_jpeg_is_rejected():
    full = encode(Image.new("RGB", (400, 300), "red"), "JPEG")
    with pytest.raises(mp.PhotoUnsupported):
        mp.sanitize_photo(full[: len(full) // 3])


def test_too_many_pixels_is_rejected_before_decoding(monkeypatch):
    monkeypatch.setattr(mp, "MAX_PIXELS", 100)
    with pytest.raises(mp.PhotoTooLarge) as exc:
        mp.sanitize_photo(encode(Image.new("RGB", (20, 20), "red"), "PNG"))
    assert str(exc.value) == mp.TOO_MANY_PIXELS_TEXT


def test_pillow_decompression_bomb_guard_maps_to_too_large(monkeypatch):
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 50)     # 100 điểm ảnh > 50 → cảnh báo bom giải nén của Pillow
    with pytest.raises(mp.PhotoTooLarge):
        mp.sanitize_photo(encode(Image.new("RGB", (10, 10), "red"), "PNG"))


# ── Đọc tệp tải lên có giới hạn ──────────────────────────────────────────────
def upload(data: bytes) -> UploadFile:
    return UploadFile(file=io.BytesIO(data), filename="anh.jpg")


async def test_read_limited_accepts_exactly_max():
    assert await mp.read_limited(upload(b"x" * 1000), max_bytes=1000) == b"x" * 1000


async def test_read_limited_stops_when_over_max():
    with pytest.raises(mp.PhotoTooLarge) as exc:
        await mp.read_limited(upload(b"x" * (5 * 1024 * 1024 + 1)), max_bytes=5 * 1024 * 1024)
    assert str(exc.value) == "Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn 5 MB."


async def test_read_limited_rejects_empty_file():
    with pytest.raises(mp.PhotoUnsupported):
        await mp.read_limited(upload(b""), max_bytes=1000)


def test_module_never_writes_files_or_logs():
    """Không có lệnh ghi tệp / ghi log trong module làm sạch ảnh."""
    src = open(mp.__file__, encoding="utf-8").read()
    assert not re.search(r"(?<![\w.])open\(", src)          # chỉ Image.open (đọc từ bộ nhớ), không open() tệp
    for forbidden in ("logger", "print(", "tempfile", "write_bytes", "NamedTemporaryFile", ".info(", ".debug(",
                      ".warning(", ".error("):
        assert forbidden not in src
    # chỉ một dòng dùng logging: nâng logger "PIL" lên INFO (Pillow ghi thẻ EXIF ở mức DEBUG)
    assert re.findall(r"logging\.\w+", src) == ["logging.getLogger", "logging.INFO"]
    assert re.findall(r"\.save\(([^,]+),", src) == ["out"]     # chỉ lưu vào BytesIO


def test_pillow_debug_logs_are_silenced(caplog):
    """Pillow ghi thẻ EXIF (GPS, hãng máy) ở mức DEBUG; sau khi import meal_photo, logger PIL ở mức INFO."""
    import logging
    assert logging.getLogger("PIL").getEffectiveLevel() >= logging.INFO
    data = jpeg_with_metadata()
    caplog.clear()
    with caplog.at_level(logging.DEBUG):
        mp.sanitize_photo(data)
    assert "ZqCameraMake" not in caplog.text and "GPSInfo" not in caplog.text
