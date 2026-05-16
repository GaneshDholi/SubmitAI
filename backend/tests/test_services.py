from unittest.mock import Mock

import pytest

from app.services import db_service, llm_service, pdf_service, transcription


def test_db_memory_fallback(monkeypatch):
    db_service._memory_documents.clear()

    def fallback_only(operation, fallback):
        return fallback()

    monkeypatch.setattr(db_service, "_with_mongo", fallback_only)

    file_id = db_service.save_document(
        filename="sample.pdf",
        file_type="pdf",
        extracted_text="Sample content",
        file_url="/uploads/sample.pdf",
    )

    assert db_service.get_document(file_id)["filename"] == "sample.pdf"
    assert len(db_service.get_all_documents()) == 1
    assert db_service.delete_document(file_id) is True
    assert db_service.get_document(file_id) is None


def test_db_mongo_insert_path(monkeypatch):
    inserted = {}

    class FakeCollection:
        def insert_one(self, document):
            inserted.update(document)

    monkeypatch.setattr(db_service, "collection", FakeCollection())
    monkeypatch.setattr(db_service, "_with_mongo", lambda operation, fallback: operation())

    file_id = db_service.save_document("mongo.pdf", "pdf", "content")

    assert inserted["file_id"] == file_id


def test_db_calculates_missing_file_size(monkeypatch, tmp_path):
    updates = {}

    document = {
        "file_id": "size-id",
        "filename": "demo.pdf",
        "file_type": "pdf",
        "file_size": 0,
        "file_url": "/api/files/size-id",
        "extracted_text": "content",
        "timestamps": [],
        "chunks": [],
    }

    class FakeCollection:
        def find_one(self, query, projection):
            return document.copy()

        def update_one(self, query, update):
            updates.update(update["$set"])

    monkeypatch.setattr(db_service, "get_file_size", lambda file_id: 6)
    monkeypatch.setattr(db_service, "collection", FakeCollection())
    monkeypatch.setattr(db_service, "_with_mongo", lambda operation, fallback: operation())

    result = db_service.get_document("size-id")

    assert result["file_size"] == 6
    assert updates["file_size"] == 6


def test_db_with_mongo_success_and_fallback():
    assert db_service._with_mongo(lambda: "mongo", lambda: "memory") == "mongo"

    def broken_operation():
        raise db_service.PyMongoError("offline")

    assert db_service._with_mongo(broken_operation, lambda: "memory") == "memory"


def test_llm_answer_uses_model(monkeypatch):
    monkeypatch.setattr(llm_service, "_call_llm", lambda prompt: "Model answer")
    assert llm_service.answer_question("Context", "Question?") == "Model answer"
    assert llm_service.summarize_text("Context") == "Model answer"


def test_llm_extractive_answer_and_summary(monkeypatch):
    monkeypatch.setattr(llm_service, "_call_llm", lambda prompt: None)

    answer = llm_service.answer_question(
        "FastAPI powers the backend. React powers the frontend.",
        "What powers backend?",
    )
    summary = llm_service.summarize_text("One. Two. Three. Four. Five. Six. Seven.")

    assert "FastAPI" in answer
    assert summary == "One. Two. Three. Four. Five. Six."
    assert llm_service.answer_question("No matching words here.", "pricing plan?") == "I could not find that in the document."


def test_llm_generic_overview_question_uses_summary(monkeypatch):
    monkeypatch.setattr(llm_service, "_call_llm", lambda prompt: None)

    answer = llm_service.answer_question(
        "This PDF describes the SDE assignment. It asks for upload, chat, summary, timestamps, Docker, and CI.",
        "tell me about this pdf what says",
    )

    assert "SDE assignment" in answer
    assert "Docker" in answer


def test_llm_call_llm(monkeypatch):
    monkeypatch.setattr(llm_service, "_call_groq", lambda prompt: None)
    monkeypatch.setattr(llm_service, "_call_openai", lambda prompt: None)
    monkeypatch.setattr(llm_service, "_call_gemini", lambda prompt: "gemini")

    assert llm_service._call_llm("prompt") == "gemini"


def test_llm_timestamp_model_and_heuristic(monkeypatch):
    timestamps = [
        {"start_time": 4.0, "end_time": 8.0, "text": "intro"},
        {"start_time": 11.0, "end_time": 15.0, "text": "pricing plan details"},
    ]
    monkeypatch.setattr(llm_service, "_call_llm", lambda prompt: "10.8")
    assert llm_service.find_timestamp_for_answer("pricing", timestamps) == (11.0, 15.0)

    monkeypatch.setattr(llm_service, "_call_llm", lambda prompt: "not a number")
    assert llm_service.find_timestamp_for_answer("pricing", timestamps) == (11.0, 15.0)
    assert llm_service.find_timestamp_for_answer("unknown", []) == (None, None)
    assert llm_service.find_timestamp_for_answer("missing topic", timestamps) == (None, None)


def test_pdf_extract_failure(tmp_path):
    bad_pdf = tmp_path / "bad.pdf"
    bad_pdf.write_text("not a pdf")

    with pytest.raises(ValueError):
        pdf_service.extract_text_from_pdf(str(bad_pdf))


def test_pdf_extract_success(tmp_path):
    import fitz

    pdf_path = tmp_path / "good.pdf"
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Hello SubmitAI")
    doc.save(pdf_path)
    doc.close()

    assert "Hello SubmitAI" in pdf_service.extract_text_from_pdf(str(pdf_path))


def test_transcription_openai_fallback_to_local(monkeypatch):
    monkeypatch.setattr(transcription, "_transcribe_with_openai", Mock(side_effect=RuntimeError("no key")))
    monkeypatch.setattr(transcription, "_transcribe_with_local_whisper", Mock(return_value={"text": "ok", "timestamps": []}))

    assert transcription.transcribe_audio_video("file.mp3")["text"] == "ok"


def test_transcription_total_failure(monkeypatch):
    monkeypatch.setattr(transcription, "_transcribe_with_openai", Mock(side_effect=RuntimeError("no key")))
    monkeypatch.setattr(transcription, "_transcribe_with_local_whisper", Mock(side_effect=RuntimeError("no model")))

    with pytest.raises(ValueError):
        transcription.transcribe_audio_video("file.mp3")
