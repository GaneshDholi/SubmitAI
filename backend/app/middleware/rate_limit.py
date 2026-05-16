from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from app.core.config import settings
from app.services.cache_service import increment_rate


class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        if request.url.path in {"/health", "/"} or request.method == "OPTIONS":
            return await call_next(request)

        client = request.client.host if request.client else "unknown"
        api_key = request.headers.get("x-api-key", "anonymous")
        count = increment_rate(f"rate:{client}:{api_key}", ttl_seconds=60)
        if count > settings.RATE_LIMIT_PER_MINUTE:
            return JSONResponse(
                {"detail": "Rate limit exceeded. Please retry in a minute."},
                status_code=429,
            )

        return await call_next(request)
