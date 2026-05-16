import hashlib
import math
import re
from typing import Dict, List

VECTOR_DIMENSIONS = 256
_indexes: Dict[str, dict] = {}


def chunk_text(text: str, chunk_size: int = 900, overlap: int = 140) -> List[dict]:
    clean = re.sub(r"\s+", " ", text).strip()
    if not clean:
        return []

    chunks = []
    start = 0
    while start < len(clean):
        end = min(len(clean), start + chunk_size)
        chunks.append(
            {
                "chunk_id": len(chunks),
                "text": clean[start:end],
                "start_char": start,
                "end_char": end,
            }
        )
        if end == len(clean):
            break
        start = max(0, end - overlap)
    return chunks


def _vectorize(text: str) -> List[float]:
    vector = [0.0] * VECTOR_DIMENSIONS
    tokens = re.findall(r"[a-zA-Z0-9]+", text.lower())
    for token in tokens:
        digest = hashlib.sha1(token.encode("utf-8")).digest()
        index = int.from_bytes(digest[:2], "big") % VECTOR_DIMENSIONS
        sign = 1 if digest[2] % 2 == 0 else -1
        vector[index] += sign

    norm = math.sqrt(sum(value * value for value in vector)) or 1.0
    return [value / norm for value in vector]


def index_document(file_id: str, chunks: List[dict]) -> None:
    vectors = [_vectorize(chunk["text"]) for chunk in chunks]
    try:  # pragma: no cover
        import faiss
        import numpy as np

        matrix = np.array(vectors, dtype="float32")
        index = faiss.IndexFlatIP(VECTOR_DIMENSIONS)
        if len(vectors):
            index.add(matrix)
        _indexes[file_id] = {"engine": "faiss", "index": index, "chunks": chunks}
    except Exception:
        _indexes[file_id] = {"engine": "python", "vectors": vectors, "chunks": chunks}


def search_document(file_id: str, question: str, chunks: List[dict], limit: int = 5) -> List[dict]:
    if file_id not in _indexes:
        index_document(file_id, chunks)

    entry = _indexes.get(file_id)
    if not entry:
        return chunks[:limit]

    query_vector = _vectorize(question)
    if entry["engine"] == "faiss":  # pragma: no cover
        try:
            import numpy as np

            scores, indexes = entry["index"].search(np.array([query_vector], dtype="float32"), limit)
            results = []
            for score, chunk_index in zip(scores[0], indexes[0]):
                if chunk_index >= 0:
                    results.append({**entry["chunks"][chunk_index], "score": float(score)})
            return results
        except Exception:
            pass

    scored = []
    for vector, chunk in zip(entry.get("vectors", []), entry["chunks"]):
        score = sum(a * b for a, b in zip(query_vector, vector))
        scored.append({**chunk, "score": score})
    return sorted(scored, key=lambda item: item["score"], reverse=True)[:limit]
