from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import AnyHttpUrl, Field, field_validator


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",   # ignore vars like POSTGRES_USER used only by docker-compose
    )

    # Application
    APP_NAME: str = "FitAI Backend"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False
    # In câu SQL ra log (mặc định tắt, tách khỏi DEBUG). Tham số luôn bị ẩn (hide_parameters)
    SQL_ECHO: bool = False
    ENVIRONMENT: str = "development"

    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret_key(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("SECRET_KEY is required and cannot be empty.")
        return v

    # Database (Docker Compose helpers — kept here for reference)
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_DB: str = "fitai_db"
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/fitai_db"

    # Google Gemini AI
    GOOGLE_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    # Đổi model embedding thì phải chạy lại ingest với --reset (vector cũ không còn so sánh được)
    EMBEDDING_MODEL: str = "models/gemini-embedding-001"

    # ChromaDB
    CHROMA_HOST: str = "localhost"
    CHROMA_PORT: int = 8000
    CHROMA_COLLECTION_NAME: str = "fitai_knowledge"

    # RAG
    KNOWLEDGE_DIR: str = "data/knowledge"
    RAG_TOP_K: int = 5
    # Ngưỡng độ tương đồng cosine (1 - khoảng cách); tạm thời, chốt sau khi chạy rag_smoke
    RAG_SIMILARITY_THRESHOLD: float = 0.65

    # Quản trị tài liệu RAG (lát 8b-1). Thư mục tải lên ghi được, ngoài /app/data (chỉ đọc).
    KNOWLEDGE_UPLOAD_DIR: str = "uploads"
    KNOWLEDGE_MAX_UPLOAD_MB: int = 20
    KNOWLEDGE_MAX_PDF_PAGES: int = 300
    KNOWLEDGE_PDF_TIMEOUT_S: int = 60         # đọc/làm sạch PDF trong tiến trình con, quá hạn thì huỷ
    KNOWLEDGE_PDF_MEMORY_MB: int = 1024       # giới hạn bộ nhớ ảo của tiến trình con đọc PDF
    KNOWLEDGE_MAX_CHUNKS: int = 400           # vượt thì không nhúng (tai_lieu_qua_dai)

    # Xem hội thoại ẩn danh (lát 8b-2) — dữ liệu sức khoẻ, mặc định TẮT
    ADMIN_CONVERSATION_VIEWER_ENABLED: bool = False
    ADMIN_CONVERSATION_VIEW_DAILY_LIMIT: int = 30

    # Quét ảnh bữa ăn (lát G): số lượt mỗi người mỗi ngày (giờ VN; 0 = tắt quét) và kích thước ảnh tải lên tối đa
    MEAL_PHOTO_DAILY_LIMIT: int = Field(10, ge=0, le=1000)
    MEAL_PHOTO_MAX_BYTES: int = Field(5 * 1024 * 1024, ge=1024, le=20 * 1024 * 1024)

    # CORS
    BACKEND_CORS_ORIGINS: List[AnyHttpUrl] = []


settings = Settings()
