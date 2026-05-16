import hashlib

from fastapi import APIRouter, HTTPException
from app.services.db_service import delete_document as delete_document_by_id
from app.services.db_service import get_all_documents, get_document
from app.services.db_service import update_document_key_moments
from app.services.db_service import update_document_summary
from app.services.llm_service import extract_key_moments, summarize_text
from app.services.cache_service import get_cache, set_cache
from app.models.schemas import SummaryRequest, SummaryResponse, DocumentListResponse

router = APIRouter()

@router.post("/summary", response_model=SummaryResponse)
async def get_summary(request: SummaryRequest):
    doc = get_document(request.file_id)

    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if doc.get("processing_status") == "processing":
        raise HTTPException(status_code=409, detail="Document is still processing. Please try again in a moment.")

    if doc.get("processing_status") == "failed":
        raise HTTPException(status_code=422, detail=doc.get("processing_error") or "Document processing failed")

    if not doc.get("extracted_text"):
        raise HTTPException(status_code=400, detail="No text found in document")

    source_hash = hashlib.sha256(doc["extracted_text"].encode("utf-8")).hexdigest()
    if doc.get("summary") and doc.get("summary_source_hash") == source_hash:
        return SummaryResponse(
            file_id=request.file_id,
            summary=doc["summary"],
            filename=doc["filename"],
        )

    cache_key = f"summary:{request.file_id}:{source_hash}"
    summary = get_cache(cache_key)
    if not summary:
        summary = set_cache(cache_key, summarize_text(doc["extracted_text"]), ttl_seconds=3600)
    update_document_summary(request.file_id, summary, source_hash)

    return SummaryResponse(
        file_id=request.file_id,
        summary=summary,
        filename=doc["filename"]
    )

@router.get("/documents", response_model=DocumentListResponse)
async def list_documents():
    docs = get_all_documents()
    return {"documents": docs}

@router.post("/documents/{file_id}/key-moments")
async def generate_key_moments(file_id: str):
    doc = get_document(file_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.get("file_type") not in ["audio", "video"]:
        raise HTTPException(status_code=400, detail="Key moments are only available for audio and video files")
    if doc.get("processing_status") == "processing":
        raise HTTPException(status_code=409, detail="Document is still processing. Please try again in a moment.")
    if doc.get("processing_status") == "failed":
        raise HTTPException(status_code=422, detail=doc.get("processing_error") or "Document processing failed")

    key_moments = extract_key_moments(doc.get("timestamps", []))
    update_document_key_moments(file_id, key_moments)
    return {"file_id": file_id, "key_moments": key_moments}

@router.delete("/documents/{file_id}")
async def remove_document(file_id: str):
    deleted = delete_document_by_id(file_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found")
    return {"message": "Document deleted successfully"}
