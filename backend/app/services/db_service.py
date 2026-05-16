from datetime import datetime
from typing import Any, Dict, Optional
import mimetypes
import os
import uuid

from pymongo import MongoClient
from pymongo.errors import PyMongoError, ServerSelectionTimeoutError

from app.core.config import BASE_DIR, settings
from app.services.file_storage import delete_file as delete_stored_file
from app.services.file_storage import get_file_size
from app.services.file_storage import save_file

client = MongoClient(settings.MONGODB_URL, serverSelectionTimeoutMS=10000)
db = client[settings.DB_NAME]
collection = db["documents"]

_memory_documents: Dict[str, Dict[str, Any]] = {}


def _with_mongo(operation, fallback):
    try:
        return operation()
    except (PyMongoError, ServerSelectionTimeoutError):
        return fallback()


def _calculate_file_size(document: Dict[str, Any]) -> int:
    return get_file_size(document.get("file_id"))


def _set_document_fields(file_id: str, updates: Dict[str, Any]) -> None:
    if not updates:
        return

    def mongo_update():
        collection.update_one({"file_id": file_id}, {"$set": updates})

    def memory_update():
        if file_id in _memory_documents:
            _memory_documents[file_id].update(updates)

    _with_mongo(mongo_update, memory_update)


def _legacy_upload_path(document: Dict[str, Any]) -> Optional[str]:
    filename = document.get("stored_filename")
    file_url = document.get("file_url") or ""
    if not filename and file_url.startswith("/uploads/"):
        filename = os.path.basename(file_url)
    if not filename:
        return None

    upload_dir = settings.UPLOAD_DIR
    if not os.path.isabs(upload_dir):
        upload_dir = str(BASE_DIR / upload_dir)

    file_path = os.path.join(upload_dir, os.path.basename(filename))
    return file_path if os.path.isfile(file_path) else None


def _migrate_legacy_file(document: Dict[str, Any]) -> Dict[str, Any]:
    if document.get("file_url", "").startswith("/api/files/"):
        return document

    file_path = _legacy_upload_path(document)
    if not file_path:
        return document

    content_type = document.get("content_type") or mimetypes.guess_type(file_path)[0] or "application/octet-stream"
    with open(file_path, "rb") as file_obj:
        file_size = save_file(
            file_id=document["file_id"],
            filename=document.get("filename") or os.path.basename(file_path),
            content_type=content_type,
            file_obj=file_obj,
        )

    updates = {
        "file_url": f"/api/files/{document['file_id']}",
        "file_size": file_size,
        "content_type": content_type,
    }
    document.update(updates)
    _set_document_fields(document["file_id"], updates)
    return document


def _normalize_processing_status(document: Dict[str, Any]) -> Dict[str, Any]:
    if document.get("processing_status") == "processing" and document.get("extracted_text"):
        updates = {"processing_status": "ready", "processing_error": None}
        document.update(updates)
        _set_document_fields(document["file_id"], updates)
    return document


def _set_file_size(file_id: str, file_size: int) -> None:
    if file_size <= 0:
        return
    _set_document_fields(file_id, {"file_size": file_size})


def _with_calculated_file_size(document: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not document:
        return document

    document = _normalize_processing_status(_migrate_legacy_file(document))

    existing_size = document.get("file_size")
    if existing_size:
        try:
            if int(existing_size) > 0:
                return document
        except (TypeError, ValueError):
            pass

    file_size = _calculate_file_size(document)
    if file_size > 0:
        document["file_size"] = file_size
        _set_file_size(document["file_id"], file_size)
    else:
        document["file_size"] = 0

    return document


def save_document(
    filename: str,
    file_type: str,
    extracted_text: str,
    file_id: Optional[str] = None,
    timestamps: Optional[list] = None,
    key_moments: Optional[list] = None,
    file_url: Optional[str] = None,
    chunks: Optional[list] = None,
    file_size: int = 0,
    content_type: Optional[str] = None,
    processing_status: str = "ready",
    processing_error: Optional[str] = None,
) -> str:
    file_id = file_id or str(uuid.uuid4())
    document = {
        "file_id": file_id,
        "filename": filename,
        "file_type": file_type,
        "file_size": file_size,
        "content_type": content_type,
        "extracted_text": extracted_text,
        "summary": None,
        "summary_source_hash": None,
        "timestamps": timestamps or [],
        "key_moments": key_moments or [],
        "file_url": file_url,
        "chunks": chunks or [],
        "processing_status": processing_status,
        "processing_error": processing_error,
        "created_at": datetime.utcnow(),
    }

    def mongo_insert():
        collection.insert_one(document)
        return file_id

    def memory_insert():
        _memory_documents[file_id] = {
            **document,
            "created_at": document["created_at"].isoformat(),
        }
        return file_id

    return _with_mongo(mongo_insert, memory_insert)


def update_document_processing(
    file_id: str,
    extracted_text: str = "",
    timestamps: Optional[list] = None,
    key_moments: Optional[list] = None,
    chunks: Optional[list] = None,
    processing_status: str = "ready",
    processing_error: Optional[str] = None,
) -> bool:
    updates = {
        "extracted_text": extracted_text,
        "timestamps": timestamps or [],
        "key_moments": key_moments or [],
        "chunks": chunks or [],
        "processing_status": processing_status,
        "processing_error": processing_error,
    }

    def mongo_update():
        return collection.update_one({"file_id": file_id}, {"$set": updates}).matched_count > 0

    def memory_update():
        if file_id not in _memory_documents:
            return False
        _memory_documents[file_id].update(updates)
        return True

    return _with_mongo(mongo_update, memory_update)


def update_document_key_moments(file_id: str, key_moments: list) -> bool:
    updates = {"key_moments": key_moments or []}

    def mongo_update():
        return collection.update_one({"file_id": file_id}, {"$set": updates}).matched_count > 0

    def memory_update():
        if file_id not in _memory_documents:
            return False
        _memory_documents[file_id].update(updates)
        return True

    return _with_mongo(mongo_update, memory_update)


def update_document_summary(file_id: str, summary: str, source_hash: str) -> bool:
    updates = {
        "summary": summary,
        "summary_source_hash": source_hash,
    }

    def mongo_update():
        return collection.update_one({"file_id": file_id}, {"$set": updates}).matched_count > 0

    def memory_update():
        if file_id not in _memory_documents:
            return False
        _memory_documents[file_id].update(updates)
        return True

    return _with_mongo(mongo_update, memory_update)


def get_document(file_id: str) -> Optional[Dict[str, Any]]:
    document = _with_mongo(
        lambda: collection.find_one({"file_id": file_id}, {"_id": 0}),
        lambda: _memory_documents.get(file_id),
    )
    return _with_calculated_file_size(document)


def get_all_documents() -> list:
    documents = _with_mongo(
        lambda: list(collection.find({}, {"_id": 0}).sort("created_at", -1)),
        lambda: list(_memory_documents.values())[::-1],
    )
    return [_with_calculated_file_size(document) for document in documents]


def delete_document(file_id: str) -> bool:
    deleted = _with_mongo(
        lambda: collection.delete_one({"file_id": file_id}).deleted_count > 0,
        lambda: _memory_documents.pop(file_id, None) is not None,
    )
    if deleted:
        delete_stored_file(file_id)
    return deleted
