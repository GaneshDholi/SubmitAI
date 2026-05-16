from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime

class FileUploadResponse(BaseModel):
    file_id: str
    filename: str
    file_type: str
    file_size: int = 0
    content_type: Optional[str] = None
    file_url: Optional[str] = None
    timestamps: List["TimestampItem"] = Field(default_factory=list)
    key_moments: List["TimestampItem"] = Field(default_factory=list)
    processing_status: str = "processing"
    message: str

class ChatRequest(BaseModel):
    file_id: str
    question: str

class ChatResponse(BaseModel):
    answer: str
    file_id: str
    question: str
    timestamp: Optional[float] = None  # for audio/video
    end_time: Optional[float] = None
    sources: List[str] = Field(default_factory=list)

class SummaryRequest(BaseModel):
    file_id: str

class SummaryResponse(BaseModel):
    file_id: str
    summary: str
    filename: str

class TimestampItem(BaseModel):
    topic: str
    start_time: float
    end_time: Optional[float] = None
    text: str

class DocumentRecord(BaseModel):
    file_id: str
    filename: str
    file_type: str  # pdf, audio, video
    file_size: int = 0
    content_type: Optional[str] = None
    extracted_text: str = ""
    summary: Optional[str] = None
    summary_source_hash: Optional[str] = None
    file_url: Optional[str] = None
    timestamps: List[TimestampItem] = Field(default_factory=list)
    key_moments: List[TimestampItem] = Field(default_factory=list)
    chunks: List[dict] = Field(default_factory=list)
    processing_status: str = "ready"
    processing_error: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

class DocumentListResponse(BaseModel):
    documents: List[DocumentRecord]

class AuthRegisterRequest(BaseModel):
    name: str
    email: str
    password: str

class AuthLoginRequest(BaseModel):
    email: str
    password: str

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    token: str
    password: str

class VerifyEmailRequest(BaseModel):
    token: str

class GoogleLoginRequest(BaseModel):
    credential: str

class UserResponse(BaseModel):
    user_id: str
    name: str
    email: str
    is_verified: bool = False

class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
    verification_token: Optional[str] = None
    reset_token: Optional[str] = None
