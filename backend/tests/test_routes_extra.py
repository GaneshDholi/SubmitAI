from fastapi.testclient import TestClient
from unittest.mock import patch
import io

from app.main import app
from app.core.config import settings

client = TestClient(app)
AUTH_HEADERS = {"X-API-Key": settings.API_KEYS.split(",")[0]}


@patch("app.api.routes.chat.find_timestamp_for_answer")
@patch("app.api.routes.chat.answer_question")
@patch("app.api.routes.chat.get_document")
def test_chat_media_timestamp(mock_get_doc, mock_answer, mock_timestamp):
    mock_get_doc.return_value = {
        "file_id": "media-id",
        "filename": "demo.mp4",
        "file_type": "video",
        "extracted_text": "pricing plan details",
        "timestamps": [{"start_time": 12.0, "end_time": 18.0, "text": "pricing plan details"}],
    }
    mock_answer.return_value = "Pricing appears in the media."
    mock_timestamp.return_value = (12.0, 18.0)

    response = client.post("/api/chat", headers=AUTH_HEADERS, json={"file_id": "media-id", "question": "pricing?"})

    assert response.status_code == 200
    assert response.json()["timestamp"] == 12.0
    assert response.json()["end_time"] == 18.0


@patch("app.api.routes.chat.get_document")
def test_chat_no_text(mock_get_doc):
    mock_get_doc.return_value = {
        "file_id": "empty",
        "filename": "empty.pdf",
        "file_type": "pdf",
        "extracted_text": "",
        "timestamps": [],
    }

    response = client.post("/api/chat", headers=AUTH_HEADERS, json={"file_id": "empty", "question": "anything?"})

    assert response.status_code == 400


@patch("app.api.routes.summary.get_all_documents")
def test_list_documents(mock_get_all):
    mock_get_all.return_value = [
        {
            "file_id": "abc",
            "filename": "demo.pdf",
            "file_type": "pdf",
            "extracted_text": "text",
            "timestamps": [],
            "created_at": "2026-05-12T00:00:00",
        }
    ]

    response = client.get("/api/documents")

    assert response.status_code == 200
    assert response.json()["documents"][0]["filename"] == "demo.pdf"


@patch("app.api.routes.summary.delete_document_by_id")
def test_delete_document_not_found(mock_delete):
    mock_delete.return_value = False

    response = client.delete("/api/documents/missing")

    assert response.status_code == 404


@patch("app.api.routes.summary.delete_document_by_id")
def test_delete_document_success(mock_delete):
    mock_delete.return_value = True

    response = client.delete("/api/documents/abc")

    assert response.status_code == 200


@patch("app.api.routes.summary.get_document")
def test_summary_no_text(mock_get_doc):
    mock_get_doc.return_value = {
        "file_id": "empty",
        "filename": "empty.pdf",
        "file_type": "pdf",
        "extracted_text": "",
        "timestamps": [],
    }

    response = client.post("/api/summary", json={"file_id": "empty"})

    assert response.status_code == 400


@patch("app.api.routes.upload.transcribe_audio_video")
@patch("app.api.routes.upload.save_file")
@patch("app.api.routes.upload.save_document")
def test_upload_audio(mock_save, mock_store, mock_transcribe):
    mock_transcribe.return_value = {
        "text": "hello audio",
        "timestamps": [{"topic": "hello", "start_time": 0.0, "end_time": 1.5, "text": "hello"}],
    }
    mock_store.return_value = 11
    mock_save.return_value = "audio-id"

    response = client.post(
        "/api/upload",
        files={"file": ("demo.mp3", io.BytesIO(b"audio bytes"), "audio/mpeg")},
    )

    assert response.status_code == 200
    assert response.json()["file_type"] == "audio"
    assert response.json()["processing_status"] == "processing"
    assert response.json()["timestamps"] == []


def test_upload_missing_extension():
    response = client.post(
        "/api/upload",
        files={"file": ("filename", io.BytesIO(b"content"), "application/octet-stream")},
    )

    assert response.status_code == 400


def test_upload_too_large(monkeypatch):
    from app.api.routes import upload

    monkeypatch.setattr(upload.settings, "MAX_FILE_SIZE_MB", 0)

    response = client.post(
        "/api/upload",
        files={"file": ("large.pdf", io.BytesIO(b"too large"), "application/pdf")},
    )

    assert response.status_code == 413


@patch("app.api.routes.upload.save_file")
@patch("app.api.routes.upload.save_document")
def test_upload_pdf_returns_before_processing(mock_save, mock_store):
    mock_store.return_value = 11
    mock_save.return_value = "pdf-id"

    response = client.post(
        "/api/upload",
        files={"file": ("queued.pdf", io.BytesIO(b"%PDF queued"), "application/pdf")},
    )

    assert response.status_code == 200
    assert response.json()["processing_status"] == "processing"


@patch("app.api.routes.upload.get_file")
def test_get_uploaded_file_from_mongo(mock_get_file):
    mock_get_file.return_value = {
        "filename": "demo.pdf",
        "content_type": "application/pdf",
        "data": b"%PDF",
        "length": 4,
    }

    response = client.get("/api/files/file-id")

    assert response.status_code == 200
    assert response.content == b"%PDF"
    assert response.headers["content-type"] == "application/pdf"
