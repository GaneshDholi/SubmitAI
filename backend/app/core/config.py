from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Optional
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(str(BASE_DIR / ".env"), ".env"))

    OPENAI_API_KEY: Optional[str] = None
    GEMINI_API_KEY: Optional[str] = None
    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    MONGODB_URL: str = "mongodb://localhost:27017"
    DB_NAME: str = "submitai"
    UPLOAD_DIR: str = "uploads"
    STORAGE_PROVIDER: str = "gridfs"
    IMAGEKIT_PUBLIC_KEY: Optional[str] = None
    IMAGEKIT_PRIVATE_KEY: Optional[str] = None
    IMAGEKIT_URL_ENDPOINT: Optional[str] = None
    IMAGEKIT_FOLDER: str = "/submitai"
    MAX_FILE_SIZE_MB: int = 10240
    FRONTEND_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    API_KEYS: str = ""
    JWT_SECRET: str = "change-me-before-deploy"
    JWT_EXPIRE_MINUTES: int = 1440
    GOOGLE_CLIENT_ID: Optional[str] = None
    SMTP_HOST: Optional[str] = None
    SMTP_PORT: int = 587
    SMTP_USER: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = None
    SMTP_FROM: str = "noreply@lumina.local"
    REDIS_URL: Optional[str] = None
    RATE_LIMIT_PER_MINUTE: int = 60

settings = Settings()
