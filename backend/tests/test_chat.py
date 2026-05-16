from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings
from unittest.mock import patch

client = TestClient(app)
AUTH_HEADERS = {"X-API-Key": settings.API_KEYS.split(",")[0]}

@patch("app.api.routes.chat.get_document")
@patch("app.api.routes.chat.answer_question")
def test_chat_success(mock_answer, mock_get_doc):
    mock_get_doc.return_value = {
        "file_id": "abc123",
        "filename": "test.pdf",
        "file_type": "pdf",
        "extracted_text": "This is test document content.",
        "timestamps": []
    }
    mock_answer.return_value = "This is the answer."

    response = client.post("/api/chat", headers=AUTH_HEADERS, json={
        "file_id": "abc123",
        "question": "What is this document about?"
    })
    assert response.status_code == 200
    assert "answer" in response.json()

@patch("app.api.routes.chat.get_document")
def test_chat_document_not_found(mock_get_doc):
    mock_get_doc.return_value = None
    response = client.post("/api/chat", headers=AUTH_HEADERS, json={
        "file_id": "nonexistent",
        "question": "What is this?"
    })
    assert response.status_code == 404
