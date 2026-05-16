from fastapi.testclient import TestClient
from app.main import app
from unittest.mock import patch, MagicMock
import io

client = TestClient(app)

def test_root():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "SubmitAI API is running"}

def test_health():
    response = client.get("/health")
    assert response.status_code == 200

def test_upload_invalid_file_type():
    file_data = io.BytesIO(b"test content")
    response = client.post(
        "/api/upload",
        files={"file": ("test.txt", file_data, "text/plain")}
    )
    assert response.status_code == 400

@patch("app.api.routes.upload.extract_text_from_pdf")
@patch("app.api.routes.upload.save_file")
@patch("app.api.routes.upload.save_document")
def test_upload_pdf(mock_save, mock_store, mock_extract):
    mock_extract.return_value = "Extracted PDF text"
    mock_store.return_value = 25
    mock_save.return_value = "test-file-id-123"

    file_data = io.BytesIO(b"%PDF-1.4 fake pdf content")
    response = client.post(
        "/api/upload",
        files={"file": ("test.pdf", file_data, "application/pdf")}
    )
    assert response.status_code == 200
    assert response.json()["file_type"] == "pdf"
