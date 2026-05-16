import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from app.core.security import require_api_key
from app.models.schemas import ChatRequest, ChatResponse
from app.services.db_service import get_document
from app.services.llm_service import answer_question, find_timestamp_for_answer, stream_answer
from app.services.vector_service import chunk_text, search_document

router = APIRouter(dependencies=[Depends(require_api_key)])


def _context_for_question(doc: dict, question: str) -> tuple[str, list[str]]:
    chunks = doc.get("chunks") or chunk_text(doc.get("extracted_text", ""))
    matches = search_document(doc["file_id"], question, chunks, limit=5)
    if not matches:
        return doc.get("extracted_text", ""), []
    sources = [f"Chunk {item['chunk_id'] + 1}" for item in matches]
    context = "\n\n".join(
        f"[{sources[index]}]\n{item['text']}"
        for index, item in enumerate(matches)
    )
    return context, sources


def _load_document_or_error(file_id: str) -> dict:
    doc = get_document(file_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.get("processing_status") == "processing":
        raise HTTPException(status_code=409, detail="Document is still processing. Please try again in a moment.")
    if doc.get("processing_status") == "failed":
        raise HTTPException(status_code=422, detail=doc.get("processing_error") or "Document processing failed")
    if not doc.get("extracted_text"):
        raise HTTPException(status_code=400, detail="No text extracted from document")
    return doc


@router.post("/chat", response_model=ChatResponse)
async def chat_with_document(request: ChatRequest):
    doc = _load_document_or_error(request.file_id)
    context, sources = _context_for_question(doc, request.question)
    answer = answer_question(context=context, question=request.question)

    timestamp = None
    end_time = None
    if doc["file_type"] in ["audio", "video"]:
        timestamp, end_time = find_timestamp_for_answer(
            question=request.question,
            timestamps=doc.get("timestamps", []),
        )

    return ChatResponse(
        answer=answer,
        file_id=request.file_id,
        question=request.question,
        timestamp=timestamp,
        end_time=end_time,
        sources=sources,
    )


@router.post("/chat/stream")
async def stream_chat_with_document(request: ChatRequest):
    doc = _load_document_or_error(request.file_id)
    context, sources = _context_for_question(doc, request.question)

    def events():
        yield f"event: sources\ndata: {json.dumps({'sources': sources})}\n\n"
        for token in stream_answer(context=context, question=request.question):
            yield f"data: {json.dumps({'token': token})}\n\n"

        timestamp = None
        end_time = None
        if doc["file_type"] in ["audio", "video"]:
            timestamp, end_time = find_timestamp_for_answer(
                question=request.question,
                timestamps=doc.get("timestamps", []),
            )
        yield f"event: done\ndata: {json.dumps({'timestamp': timestamp, 'end_time': end_time})}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream")
