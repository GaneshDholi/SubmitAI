from fastapi import Header, HTTPException, status

from app.core.config import settings
from app.services.auth_service import decode_access_token


def _configured_api_keys() -> set[str]:
    return {key.strip() for key in settings.API_KEYS.split(",") if key.strip()}


def require_api_key(
    x_api_key: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> None:
    if not isinstance(authorization, str):
        authorization = None

    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        decode_access_token(token)
        return

    api_keys = _configured_api_keys()
    if not api_keys:
        return
    if not x_api_key or x_api_key not in api_keys:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="A valid X-API-Key header is required",
        )
