import hashlib
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash

from .config import (
    ACCESS_TOKEN_TTL,
    JWT_ALGORITHM,
    JWT_SECRET_KEY,
    REFRESH_TOKEN_TTL,
)

_password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return _password_hash.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return _password_hash.verify(plain_password, hashed_password)
    except Exception:
        return False


def create_token(
    subject: str,
    token_type: str,
    expires_delta: timedelta | None = None,
) -> str:
    if token_type == "access":
        ttl = ACCESS_TOKEN_TTL
    elif token_type == "refresh":
        ttl = REFRESH_TOKEN_TTL
    else:
        raise ValueError(f"Unsupported token_type: {token_type}")

    now = datetime.now(timezone.utc)
    expires = now + (expires_delta if expires_delta is not None else ttl)
    payload = {
        "sub": str(subject),
        "type": token_type,
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
        "jti": uuid.uuid4().hex,
    }
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)


def decode_token(token: str, expected_type: str) -> dict:
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError as exc:
        raise ValueError("Invalid or expired token") from exc

    if payload.get("type") != expected_type:
        raise ValueError("Unexpected token type")
    if not payload.get("sub"):
        raise ValueError("Missing subject")
    return payload


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()
