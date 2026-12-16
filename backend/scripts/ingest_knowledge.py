"""
Nạp tài liệu tri thức (data/knowledge) vào ChromaDB cho RAG.

Chạy bên trong Docker container (chạy lại nhiều lần không nhân đôi):
  docker exec fitai_backend python scripts/ingest_knowledge.py
  docker exec fitai_backend python scripts/ingest_knowledge.py --reset      # xoá collection, nạp lại sạch
  docker exec fitai_backend python scripts/ingest_knowledge.py --dry-run    # chỉ làm sạch + chia đoạn, không gọi API

Đổi EMBEDDING_MODEL thì BẮT BUỘC chạy lại với --reset.
Không xoá đoạn của tài liệu tải lên qua trang quản trị (doc_origin='upload'). Đoạn của tài liệu có sẵn được
gắn doc_id / doc_enabled theo bảng knowledge_documents (đồng bộ từ sources.csv trước khi nạp).
"""
import argparse
import asyncio
import logging
import os
import sys
from pathlib import Path

# Thêm thư mục gốc vào sys.path để import được core, services, v.v.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.config import settings
from services.knowledge.embeddings import EmbeddingError, build_embedder, get_embedding_model_name
from services.knowledge.ingest import (
    DocumentStats,
    describe_document,
    ingest_knowledge,
    load_sources,
    prepare_document,
)
from services.knowledge.vector_store import KnowledgeStoreError, get_client, open_collection


def print_stats(stats: DocumentStats, dry_run: bool) -> None:
    print(f"\n📄 {stats.file}")
    if stats.error:
        print(f"   ❌ {stats.error}")
        return
    print(f"   Trang: {stats.pages_total} tổng, {stats.pages_kept} giữ, {len(stats.skipped)} bỏ")
    for s in stats.skipped:
        print(f"     - bỏ tr. PDF {s.number}: {s.reason}")
    for note in stats.notes:
        print(f"   • {note}")
    for t in stats.tables:
        print(f"   ▦ {t}")
    print(
        f"   Đoạn: {stats.chunks} (trong đó {stats.table_chunks} đoạn bảng), "
        f"ước lượng {stats.tokens_min}–{stats.tokens_max} token/đoạn"
    )
    if not dry_run:
        print(
            f"   ChromaDB: {stats.embedded} embedding mới/cập nhật, {stats.unchanged} giữ nguyên, "
            f"{stats.deleted} đoạn cũ đã xoá, {stats.metadata_updated} đoạn chỉ cập nhật metadata"
        )


async def load_doc_meta() -> dict[str, dict]:
    """Đồng bộ tài liệu có sẵn vào knowledge_documents rồi trả metadata đoạn theo tên file."""
    from core.database import AsyncSessionLocal, engine
    from services.knowledge.documents import builtin_doc_meta, sync_builtin_documents

    try:
        async with AsyncSessionLocal() as db:
            await sync_builtin_documents(db)
            meta = await builtin_doc_meta(db)
            await db.commit()
    finally:
        await engine.dispose()
    return meta


def main() -> int:
    parser = argparse.ArgumentParser(description="Nạp tài liệu tri thức vào ChromaDB")
    parser.add_argument("--reset", action="store_true", help="Xoá collection rồi nạp lại từ đầu")
    parser.add_argument("--dry-run", action="store_true", help="Chỉ làm sạch và chia đoạn, không embedding/ghi DB")
    parser.add_argument("--collection", default=settings.CHROMA_COLLECTION_NAME)
    parser.add_argument("--knowledge-dir", default=settings.KNOWLEDGE_DIR)
    parser.add_argument("--batch-size", type=int, default=20, help="Số đoạn mỗi lần gọi embedding")
    args = parser.parse_args()

    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    knowledge_dir = Path(args.knowledge_dir)
    model_name = get_embedding_model_name()
    print(f"Kho tri thức: {knowledge_dir.resolve()} | collection: {args.collection} | model: {model_name}")

    if args.dry_run:
        for source in load_sources(knowledge_dir / "sources.csv"):
            stats = DocumentStats(file=source["file"], title=source.get("title", ""))
            pdf = knowledge_dir / "raw" / source["file"]
            if not pdf.is_file():
                stats.error = "không tìm thấy file trong raw/"
            else:
                describe_document(stats, *prepare_document(pdf, source))
            print_stats(stats, dry_run=True)
        return 0

    try:
        collection = open_collection(get_client(), args.collection, model_name, reset=args.reset)
        if args.reset:
            print("🧹 Đã xoá và tạo lại collection.")
        embedder = build_embedder(batch_size=args.batch_size)
        results, orphans = ingest_knowledge(knowledge_dir, collection, embedder, asyncio.run(load_doc_meta()))
    except (KnowledgeStoreError, EmbeddingError) as exc:
        print(f"❌ {exc}")
        print("   Chạy lại lệnh để tiếp tục: các đoạn đã nạp sẽ không bị embedding lại.")
        return 1

    for stats in results:
        print_stats(stats, dry_run=False)
    if orphans:
        print(f"\n🗑  Đã xoá {orphans} đoạn của tài liệu không còn trong sources.csv")
    print(f"\n✅ Tổng số đoạn trong collection '{args.collection}': {collection.count()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
