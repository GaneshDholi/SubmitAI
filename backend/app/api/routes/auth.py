from fastapi import APIRouter, HTTPException

from app.core.config import settings
from app.models.schemas import (
    AuthLoginRequest,
    AuthRegisterRequest,
    AuthResponse,
    ForgotPasswordRequest,
    GoogleLoginRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.services.auth_service import (
    auth_response,
    create_reset_token,
    login_user,
    register_user,
    reset_password,
    send_reset_email,
    send_verification_email,
    upsert_oauth_user,
    verify_email,
)
import requests

router = APIRouter()


@router.post("/auth/register", response_model=AuthResponse)
async def register(request: AuthRegisterRequest):
    user = register_user(request.name, request.email, request.password)
    send_verification_email(user)
    response = auth_response(user, include_tokens=False)
    response["access_token"] = ""
    return response


@router.post("/auth/login", response_model=AuthResponse)
async def login(request: AuthLoginRequest):
    user = login_user(request.email, request.password)
    return auth_response(user)


@router.post("/auth/verify", response_model=AuthResponse)
async def verify(request: VerifyEmailRequest):
    user = verify_email(request.token)
    return auth_response(user)


@router.post("/auth/forgot-password", response_model=AuthResponse)
async def forgot_password(request: ForgotPasswordRequest):
    user = create_reset_token(request.email)
    send_reset_email(user)
    return auth_response(user, include_tokens=False)


@router.post("/auth/reset-password", response_model=AuthResponse)
async def reset(request: ResetPasswordRequest):
    user = reset_password(request.token, request.password)
    return auth_response(user)


@router.post("/auth/google")
async def google_login(request: GoogleLoginRequest):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=501, detail="GOOGLE_CLIENT_ID is not configured")
    response = requests.get(
        "https://oauth2.googleapis.com/tokeninfo",
        params={"id_token": request.credential},
        timeout=10,
    )
    if response.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid Google credential")

    profile = response.json()
    if profile.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=401, detail="Google credential audience mismatch")
    if profile.get("email_verified") not in {True, "true", "True"}:
        raise HTTPException(status_code=401, detail="Google email is not verified")

    user = upsert_oauth_user(
        name=profile.get("name") or profile.get("email", "").split("@")[0],
        email=profile["email"],
    )
    return auth_response(user)
