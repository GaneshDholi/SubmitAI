from typing import BinaryIO, Optional

import gridfs
import requests
from pymongo import MongoClient
from pymongo.errors import PyMongoError, ServerSelectionTimeoutError

from app.core.config import settings

client = MongoClient(settings.MONGODB_URL, serverSelectionTimeoutMS=10000)
db = client[settings.DB_NAME]
fs = gridfs.GridFS(db)
metadata_collection = db["stored_files"]

_memory_files: dict[str, dict] = {}


def _use_imagekit() -> bool:
    return settings.STORAGE_PROVIDER.lower() == "imagekit"


def _require_imagekit_settings() -> None:
    missing = [
        name for name, value in {
            "IMAGEKIT_PUBLIC_KEY": settings.IMAGEKIT_PUBLIC_KEY,
            "IMAGEKIT_PRIVATE_KEY": settings.IMAGEKIT_PRIVATE_KEY,
        }.items()
        if not value
    ]
    if missing:
        raise RuntimeError(f"Missing ImageKit settings: {', '.join(missing)}")


def _save_metadata(file_id: str, metadata: dict) -> None:
    try:
        metadata_collection.update_one({"file_id": file_id}, {"$set": metadata}, upsert=True)
    except (PyMongoError, ServerSelectionTimeoutError):
        _memory_files[file_id] = metadata


def _get_metadata(file_id: str) -> Optional[dict]:
    try:
        metadata = metadata_collection.find_one({"file_id": file_id}, {"_id": 0})
        if metadata:
            return metadata
    except (PyMongoError, ServerSelectionTimeoutError):
        pass

    return _memory_files.get(file_id)


def _delete_metadata(file_id: str) -> None:
    try:
        metadata_collection.delete_one({"file_id": file_id})
    except (PyMongoError, ServerSelectionTimeoutError):
        pass
    _memory_files.pop(file_id, None)


def save_file(
    file_id: str,
    filename: str,
    content_type: str,
    file_obj: BinaryIO,
) -> int:
    if _use_imagekit():
        return _save_file_imagekit(file_id, filename, content_type, file_obj)

    file_obj.seek(0)
    try:
        if fs.exists(file_id):
            fs.delete(file_id)

        file_size = 0
        with fs.new_file(
            _id=file_id,
            filename=filename,
            content_type=content_type,
            file_id=file_id,
        ) as grid_file:
            while chunk := file_obj.read(8 * 1024 * 1024):
                file_size += len(chunk)
                grid_file.write(chunk)
    except (PyMongoError, ServerSelectionTimeoutError):
        file_obj.seek(0)
        data = file_obj.read()
        file_size = len(data)
        _memory_files[file_id] = {
            "filename": filename,
            "content_type": content_type,
            "data": data,
            "length": file_size,
        }

    file_obj.seek(0)
    return file_size


def _save_file_imagekit(
    file_id: str,
    filename: str,
    content_type: str,
    file_obj: BinaryIO,
) -> int:
    _require_imagekit_settings()
    delete_file(file_id)

    file_obj.seek(0)
    data = file_obj.read()
    file_size = len(data)
    file_obj.seek(0)

    response = requests.post(
        "https://upload.imagekit.io/api/v1/files/upload",
        auth=(settings.IMAGEKIT_PRIVATE_KEY or "", ""),
        files={"file": (filename, file_obj, content_type)},
        data={
            "fileName": filename,
            "publicKey": settings.IMAGEKIT_PUBLIC_KEY,
            "useUniqueFileName": "false",
            "folder": settings.IMAGEKIT_FOLDER,
            "customMetadata": f'{{"submitai_file_id":"{file_id}"}}',
        },
        timeout=120,
    )
    response.raise_for_status()
    payload = response.json()
    metadata = {
        "file_id": file_id,
        "provider": "imagekit",
        "filename": filename,
        "content_type": content_type,
        "length": int(payload.get("size") or file_size),
        "url": payload["url"],
        "imagekit_file_id": payload.get("fileId"),
        "imagekit_name": payload.get("name") or filename,
        "thumbnail_url": payload.get("thumbnailUrl"),
    }
    _save_metadata(file_id, metadata)
    file_obj.seek(0)
    return metadata["length"]


def get_file(file_id: str):
    metadata = _get_metadata(file_id)
    if metadata and metadata.get("provider") == "imagekit":
        return metadata

    try:
        if fs.exists(file_id):
            return fs.get(file_id)
    except (PyMongoError, ServerSelectionTimeoutError):
        pass

    return _memory_files.get(file_id)


def get_file_size(file_id: Optional[str]) -> int:
    if not file_id:
        return 0

    metadata = _get_metadata(file_id)
    if metadata and metadata.get("provider") == "imagekit":
        return int(metadata.get("length") or 0)

    try:
        if fs.exists(file_id):
            return int(fs.get(file_id).length)
    except (PyMongoError, ServerSelectionTimeoutError):
        pass

    return int(_memory_files.get(file_id, {}).get("length") or 0)


def delete_file(file_id: str) -> None:
    metadata = _get_metadata(file_id)
    if metadata and metadata.get("provider") == "imagekit" and metadata.get("imagekit_file_id"):
        try:
            requests.delete(
                f"https://api.imagekit.io/v1/files/{metadata['imagekit_file_id']}",
                auth=(settings.IMAGEKIT_PRIVATE_KEY or "", ""),
                timeout=30,
            )
        except requests.RequestException:
            pass

    try:
        if fs.exists(file_id):
            fs.delete(file_id)
    except (PyMongoError, ServerSelectionTimeoutError):
        pass

    _delete_metadata(file_id)
