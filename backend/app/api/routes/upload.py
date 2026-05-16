from fastapi import APIRouter, BackgroundTasks, File, HTTPException, Request, UploadFile
from fastapi.responses import Response, StreamingResponse
from app.services.pdf_service import extract_text_from_pdf
from app.services.transcription import transcribe_audio_video
from app.services.llm_service import extract_key_moments
from app.services.db_service import save_document, update_document_processing
from app.services.file_storage import get_file, save_file
from app.services.vector_service import chunk_text, index_document
from app.models.schemas import FileUploadResponse
from app.core.config import settings
import os
import requests
import tempfile
import uuid

router = APIRouter()

ALLOWED_EXTENSIONS = {
    "pdf": "pdf",
    "mp3": "audio", "wav": "audio", "m4a": "audio",
    "mp4": "video", "mov": "video", "avi": "video", "mkv": "video"
}

@router.post("/upload", response_model=FileUploadResponse)
async def upload_file(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    if not file.filename or "." not in file.filename:
        raise HTTPException(status_code=400, detail="A valid filename with extension is required")

    ext = file.filename.rsplit(".", 1)[-1].lower()

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type. Allowed: {list(ALLOWED_EXTENSIONS.keys())}"
        )

    safe_name = os.path.basename(file.filename)
    file_id = str(uuid.uuid4())
    content_type = file.content_type or "application/octet-stream"
    max_bytes = settings.MAX_FILE_SIZE_MB * 1024 * 1024
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=f"_{safe_name}")
    file_path = temp_file.name

    try:
        with temp_file as buffer:
            total = 0
            while chunk := await file.read(8 * 1024 * 1024):
                total += len(chunk)
                if total > max_bytes:
                    buffer.close()
                    os.remove(file_path)
                    raise HTTPException(
                        status_code=413,
                        detail=f"File exceeds {settings.MAX_FILE_SIZE_MB}MB limit",
                    )
                buffer.write(chunk)
        with open(file_path, "rb") as stored_file:
            total = save_file(file_id, safe_name, content_type, stored_file)
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        if os.path.exists(file_path):
            os.remove(file_path)
        raise HTTPException(status_code=500, detail=f"File save failed: {str(e)}")

    file_type = ALLOWED_EXTENSIONS[ext]
    file_url = f"/api/files/{file_id}"
    file_id = save_document(
        file_id=file_id,
        filename=file.filename,
        file_type=file_type,
        file_size=total,
        content_type=content_type,
        extracted_text="",
        timestamps=[],
        key_moments=[],
        file_url=file_url,
        chunks=[],
        processing_status="processing",
    )
    background_tasks.add_task(process_uploaded_file, file_id, file_path, file_type)

    return FileUploadResponse(
        file_id=file_id,
        filename=file.filename,
        file_type=file_type,
        file_size=total,
        content_type=content_type,
        file_url=file_url,
        timestamps=[],
        key_moments=[],
        processing_status="processing",
        message="File uploaded successfully. Processing is running in the background."
    )


def process_uploaded_file(file_id: str, file_path: str, file_type: str):
    try:
        timestamps = []
        key_moments = []
        if file_type == "pdf":
            extracted_text = extract_text_from_pdf(file_path)
        else:
            result = transcribe_audio_video(file_path)
            extracted_text = result["text"]
            timestamps = result["timestamps"]
            key_moments = extract_key_moments(timestamps)

        chunks = chunk_text(extracted_text)
        update_document_processing(
            file_id=file_id,
            extracted_text=extracted_text,
            timestamps=timestamps,
            key_moments=key_moments,
            chunks=chunks,
            processing_status="ready",
        )
        index_document(file_id, chunks)
    except Exception as exc:
        update_document_processing(
            file_id=file_id,
            processing_status="failed",
            processing_error=str(exc),
        )
    finally:
        if os.path.exists(file_path):
            os.remove(file_path)


@router.get("/files/{file_id}")
async def get_uploaded_file(file_id: str, request: Request):
    stored_file = get_file(file_id)
    if not stored_file:
        raise HTTPException(status_code=404, detail="File not found")

    range_header = request.headers.get("range")

    if isinstance(stored_file, dict):
        if stored_file.get("provider") == "imagekit":
            headers = {"Range": range_header} if range_header else {}
            upstream = requests.get(stored_file["url"], headers=headers, stream=True, timeout=60)
            upstream.raise_for_status()
            response_headers = {
                "Accept-Ranges": upstream.headers.get("Accept-Ranges", "bytes"),
                "Content-Disposition": f'inline; filename="{stored_file["filename"]}"',
            }
            for header_name in ["Content-Length", "Content-Range"]:
                if upstream.headers.get(header_name):
                    response_headers[header_name] = upstream.headers[header_name]

            def stream_remote_file():
                for chunk in upstream.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        yield chunk

            return StreamingResponse(
                stream_remote_file(),
                media_type=stored_file.get("content_type") or upstream.headers.get("Content-Type") or "application/octet-stream",
                headers=response_headers,
                status_code=upstream.status_code,
            )

        content = stored_file["data"]
        file_size = stored_file["length"]
        start, end = parse_range_header(range_header, file_size)
        body = content[start : end + 1]
        headers = {
            "Accept-Ranges": "bytes",
            "Content-Length": str(len(body)),
            "Content-Disposition": f'inline; filename="{stored_file["filename"]}"',
        }
        status_code = 200
        if range_header:
            headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"
            status_code = 206
        return Response(
            content=body,
            media_type=stored_file["content_type"],
            headers=headers,
            status_code=status_code,
        )

    file_size = stored_file.length
    start, end = parse_range_header(range_header, file_size)
    stored_file.seek(start)
    bytes_remaining = end - start + 1
    headers = {
        "Content-Length": str(bytes_remaining),
        "Content-Disposition": f'inline; filename="{stored_file.filename}"',
        "Accept-Ranges": "bytes",
    }
    status_code = 200
    if range_header:
        headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"
        status_code = 206

    def stream_file():
        remaining = bytes_remaining
        while remaining > 0:
            chunk = stored_file.read(min(1024 * 1024, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk

    return StreamingResponse(
        stream_file(),
        media_type=getattr(stored_file, "content_type", None) or "application/octet-stream",
        headers=headers,
        status_code=status_code,
    )


def parse_range_header(range_header: str | None, file_size: int) -> tuple[int, int]:
    if not range_header or not range_header.startswith("bytes="):
        return 0, max(file_size - 1, 0)

    start_text, _, end_text = range_header.removeprefix("bytes=").partition("-")
    try:
        start = int(start_text) if start_text else 0
        end = int(end_text) if end_text else file_size - 1
    except ValueError:
        return 0, max(file_size - 1, 0)

    start = max(0, min(start, file_size - 1))
    end = max(start, min(end, file_size - 1))
    return start, end
