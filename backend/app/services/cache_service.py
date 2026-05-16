import json
import time
from typing import Any, Optional

from app.core.config import settings

_memory_cache: dict[str, tuple[float, Any]] = {}
_redis_client = None


def _redis():  # pragma: no cover
    global _redis_client
    if not settings.REDIS_URL:
        return None
    if _redis_client is not None:
        return _redis_client
    try:
        import redis

        _redis_client = redis.from_url(settings.REDIS_URL, decode_responses=True)
        _redis_client.ping()
        return _redis_client
    except Exception:
        _redis_client = None
        return None


def get_cache(key: str) -> Optional[Any]:
    client = _redis()
    if client:  # pragma: no cover
        raw = client.get(key)
        return json.loads(raw) if raw else None

    item = _memory_cache.get(key)
    if not item:
        return None
    expires_at, value = item
    if expires_at < time.time():
        _memory_cache.pop(key, None)
        return None
    return value


def set_cache(key: str, value: Any, ttl_seconds: int = 1800) -> Any:
    client = _redis()
    if client:  # pragma: no cover
        client.setex(key, ttl_seconds, json.dumps(value))
        return value

    _memory_cache[key] = (time.time() + ttl_seconds, value)
    return value


def increment_rate(key: str, ttl_seconds: int = 60) -> int:
    client = _redis()
    if client:  # pragma: no cover
        count = client.incr(key)
        if count == 1:
            client.expire(key, ttl_seconds)
        return int(count)

    now = time.time()
    expires_at, count = _memory_cache.get(key, (now + ttl_seconds, 0))
    if expires_at < now:
        expires_at, count = now + ttl_seconds, 0
    count += 1
    _memory_cache[key] = (expires_at, count)
    return count
