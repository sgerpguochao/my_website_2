from pydantic import BaseModel, ConfigDict, Field, field_validator


class RegisterRequest(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9_]{3,32}$")
    password: str = Field(min_length=8)


class LoginRequest(BaseModel):
    # Do not constrain password length on login so wrong short passwords yield 401, not 422.
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    username: str
    avatar_url: str
    streak_days: int
    level: int


class ProfileUpdateRequest(BaseModel):
    avatar_url: str = Field(min_length=1)

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, value: str) -> str:
        if len(value) > 2048 or not value.startswith(("http://", "https://")):
            raise ValueError("avatar_url must be a valid http:// or https:// URL of at most 2048 chars")
        return value
