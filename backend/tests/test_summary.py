from fastapi.testclient import TestClient
from app.main import app
from unittest.mock import patch

client = TestClient(app)

@patch("app.api.routes.summary.get_document")
@patch("app.api.routes.summary.summarize_text")
def test_summary_success(mock_summarize, mock_get_doc):
    mock_get_doc.return_value = {
        "file_id": "abc123",
        "filename": "test.pdf",
        "file_type": "pdf",
        "extracted_text": "Document content here.",
    }
    mock_summarize.return_value = "This is the summary."

    response = client.post("/api/summary", json={"file_id": "abc123"})
    assert response.status_code == 200
    assert "summary" in response.json()

@patch("app.api.routes.summary.get_document")
def test_summary_not_found(mock_get_doc):
    mock_get_doc.return_value = None
    response = client.post("/api/summary", json={"file_id": "wrong-id"})
    assert response.status_code == 404