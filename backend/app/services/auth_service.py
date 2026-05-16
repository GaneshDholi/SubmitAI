import base64
import hashlib
import hmac
import json
import secrets
import smtplib
import time
from datetime import datetime
from email.message import EmailMessage
from typing import Any, Dict, Optional

from fastapi import HTTPException, status
from pymongo.errors import PyMongoError, ServerSelectionTimeoutError

from app.core.config import settings
from app.services.db_service import db

users_collection = db["users"]
_memory_users: Dict[str, Dict[str, Any]] = {}


def send_email(to_email: str, subject: str, body: str) -> bool:
    if not settings.SMTP_HOST or not settings.SMTP_USER or not settings.SMTP_PASSWORD:
        return False

    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = to_email
    message["Subject"] = subject
    message.set_content(body)

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
        server.starttls()
        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(message)
    return True


def send_verification_email(user: dict) -> bool:
    return send_email(
        user["email"],
        "Verify your Lumina AI account",
        (
            f"Hi {user['name']},\n\n"
            "Use this 6-digit verification code to activate your Lumina AI account:\n\n"
            f"{user['verification_token']}\n\n"
            "If you did not create this account, you can ignore this email."
        ),
    )


def send_reset_email(user: dict) -> bool:
    return send_email(
        user["email"],
        "Reset your Lumina AI password",
        (
            f"Hi {user['name']},\n\n"
            "Use this 6-digit reset code to choose a new Lumina AI password:\n\n"
            f"{user['reset_token']}\n\n"
            "If you did not request this, you can ignore this email."
        ),
    )


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def _with_users(operation, fallback):
    try:
        return operation()
    except (PyMongoError, ServerSelectionTimeoutError):
        return fallback()


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_urlsafe(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 160_000)
    return f"{salt}${_b64url(digest)}"


def verify_password(password: str, hashed: str) -> bool:
    salt, _digest = hashed.split("$", 1)
    return hmac.compare_digest(hash_password(password, salt), hashed)


def create_access_token(user: dict) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user["user_id"],
        "email": user["email"],
        "name": user["name"],
        "exp": int(time.time()) + settings.JWT_EXPIRE_MINUTES * 60,
    }
    signing_input = f"{_b64url(json.dumps(header).encode())}.{_b64url(json.dumps(payload).encode())}"
    signature = hmac.new(settings.JWT_SECRET.encode("utf-8"), signing_input.encode("ascii"), hashlib.sha256).digest()
    return f"{signing_input}.{_b64url(signature)}"


def decode_access_token(token: str) -> dict:
    try:
        header_b64, payload_b64, signature_b64 = token.split(".")
        signing_input = f"{header_b64}.{payload_b64}"
        expected = hmac.new(settings.JWT_SECRET.encode("utf-8"), signing_input.encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(_b64url(expected), signature_b64):
            raise ValueError("bad signature")
        payload = json.loads(_b64url_decode(payload_b64))
        if payload["exp"] < int(time.time()):
            raise ValueError("expired")
        return payload
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")


def _public_user(user: dict) -> dict:
    return {
        "user_id": user["user_id"],
        "name": user["name"],
        "email": user["email"],
        "is_verified": user.get("is_verified", False),
    }


def get_user_by_email(email: str) -> Optional[dict]:
    normalized = email.lower().strip()
    return _with_users(
        lambda: users_collection.find_one({"email": normalized}, {"_id": 0}),
        lambda: next((user for user in _memory_users.values() if user["email"] == normalized), None),
    )


def get_user_by_token(field: str, token: str) -> Optional[dict]:
    return _with_users(
        lambda: users_collection.find_one({field: token}, {"_id": 0}),
        lambda: next((user for user in _memory_users.values() if user.get(field) == token), None),
    )


def _save_user(user: dict) -> dict:
    def mongo_save():
        users_collection.update_one({"user_id": user["user_id"]}, {"$set": user}, upsert=True)
        return user

    def memory_save():
        _memory_users[user["user_id"]] = user
        return user

    return _with_users(mongo_save, memory_save)


def generate_numeric_code(field: str) -> str:
    for _ in range(20):
        code = f"{secrets.randbelow(1_000_000):06d}"
        if not get_user_by_token(field, code):
            return code
    return f"{secrets.randbelow(1_000_000):06d}"


def register_user(name: str, email: str, password: str) -> dict:
    normalized = email.lower().strip()
    if get_user_by_email(normalized):
        raise HTTPException(status_code=409, detail="Email is already registered")
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")

    user = {
        "user_id": secrets.token_urlsafe(16),
        "name": name.strip(),
        "email": normalized,
        "password_hash": hash_password(password),
        "is_verified": False,
        "verification_token": generate_numeric_code("verification_token"),
        "reset_token": None,
        "created_at": datetime.utcnow().isoformat(),
    }
    return _save_user(user)


def login_user(email: str, password: str) -> dict:
    user = get_user_by_email(email)
    if not user or not verify_password(password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user.get("is_verified", False):
        raise HTTPException(status_code=403, detail="Please verify your email before logging in")
    return user


def verify_email(token: str) -> dict:
    user = get_user_by_token("verification_token", token)
    if not user:
        raise HTTPException(status_code=404, detail="Verification token not found")
    user["is_verified"] = True
    user["verification_token"] = None
    return _save_user(user)


def create_reset_token(email: str) -> dict:
    user = get_user_by_email(email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user["reset_token"] = generate_numeric_code("reset_token")
    return _save_user(user)


def reset_password(token: str, password: str) -> dict:
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    user = get_user_by_token("reset_token", token)
    if not user:
        raise HTTPException(status_code=404, detail="Reset token not found")
    user["password_hash"] = hash_password(password)
    user["reset_token"] = None
    return _save_user(user)


def upsert_oauth_user(name: str, email: str) -> dict:
    normalized = email.lower().strip()
    existing = get_user_by_email(normalized)
    if existing:
        existing["name"] = existing.get("name") or name
        existing["is_verified"] = True
        return _save_user(existing)

    user = {
        "user_id": secrets.token_urlsafe(16),
        "name": name.strip() or normalized.split("@")[0],
        "email": normalized,
        "password_hash": hash_password(secrets.token_urlsafe(32)),
        "is_verified": True,
        "verification_token": None,
        "reset_token": None,
        "created_at": datetime.utcnow().isoformat(),
        "provider": "google",
    }
    return _save_user(user)


def auth_response(user: dict, include_tokens: bool = False) -> dict:
    response = {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "user": _public_user(user),
    }
    if include_tokens:
        response["verification_token"] = user.get("verification_token")
        response["reset_token"] = user.get("reset_token")
    return response
