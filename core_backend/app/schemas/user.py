import re
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, field_validator

EMAIL_REGEX = re.compile(r"^[\w\.\+\-]+@[\w\.\-]+\.[a-zA-Z]{2,}$")
USERNAME_REGEX = re.compile(r"^[a-zA-Z0-9._-]{3,50}$")

class UserRegister(BaseModel):
    email: str = Field(..., description="Username (3-50 chars) or valid email address")
    password: str = Field(..., min_length=8, description="Password at least 8 characters")
    full_name: Optional[str] = None
    level: Optional[str] = Field("B1", description="CEFR English Level: A1, A2, B1, B2, C1")

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        clean = v.strip().lower()
        if not (EMAIL_REGEX.match(clean) or USERNAME_REGEX.match(clean)):
            raise ValueError("Enter a valid username (3-50 chars) or email address")
        return clean

class UserLogin(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    email: str
    full_name: Optional[str] = None
    role: str
    level: str

class UserOut(BaseModel):
    id: int
    email: str
    full_name: Optional[str] = None
    role: str
    level: str
    is_active: bool
    is_admin: bool
    streak_count: int
    created_at: datetime

    class Config:
        from_attributes = True

class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    level: Optional[str] = None

class GoogleAuthRequest(BaseModel):
    credential: str = Field(..., min_length=20, description="Google Identity Services ID token (JWT)")
    level: Optional[str] = Field("B1", description="CEFR English Level for newly created accounts")

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=8, description="New password at least 8 characters")
