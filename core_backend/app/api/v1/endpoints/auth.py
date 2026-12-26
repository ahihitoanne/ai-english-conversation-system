from datetime import datetime
import secrets
from fastapi import APIRouter, Depends, HTTPException, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_password_hash, verify_password, create_access_token
from app.models.user import User
from app.schemas.user import (
    UserRegister,
    UserLogin,
    GoogleAuthRequest,
    Token,
    UserOut,
    UserProfileUpdate,
    ChangePasswordRequest,
)
from app.api.deps import get_current_user

router = APIRouter()


@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, db: Session = Depends(get_db)):
    """
    US01 - Register a new user account with hashed password.
    Returns access token directly for seamless onboarding.
    """
    email_clean = payload.email.lower().strip()
    existing_user = db.query(User).filter(User.email == email_clean).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email is already registered"
        )
    
    hashed_pwd = get_password_hash(payload.password)
    new_user = User(
        email=email_clean,
        hashed_password=hashed_pwd,
        full_name=payload.full_name or email_clean.split("@")[0],
        level=payload.level or "B1",
        role="learner",
        is_active=True,
        is_admin=False,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    token_data = {
        "sub": str(new_user.id),
        "email": new_user.email,
        "role": new_user.role,
        "level": new_user.level,
    }
    access_token = create_access_token(token_data)

    return Token(
        access_token=access_token,
        token_type="bearer",
        user_id=new_user.id,
        email=new_user.email,
        full_name=new_user.full_name,
        role=new_user.role,
        level=new_user.level,
    )


@router.post("/login", response_model=Token)
def login(payload: UserLogin, db: Session = Depends(get_db)):
    """
    US01 - Authenticate user via email and password, returning JWT bearer token.
    """
    email_clean = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email_clean).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account has been deactivated"
        )

    token_data = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "level": user.level,
    }
    access_token = create_access_token(token_data)

    return Token(
        access_token=access_token,
        token_type="bearer",
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        level=user.level,
    )


@router.post("/google", response_model=Token)
def google_auth(payload: GoogleAuthRequest, db: Session = Depends(get_db)):
    """
    US01 - Sign in or auto-register using a verified Google Identity Services ID token.
    Requires GOOGLE_CLIENT_ID configured in backend environment.
    """
    client_id = (settings.GOOGLE_CLIENT_ID or "").strip()
    if not client_id or client_id == "your_google_oauth_client_id.apps.googleusercontent.com":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured. Set GOOGLE_CLIENT_ID in backend .env.",
        )

    try:
        id_info = google_id_token.verify_oauth2_token(
            payload.credential,
            google_requests.Request(),
            audience=client_id,
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google credential",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not id_info.get("email_verified"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google email address is not verified",
        )

    email_clean = (id_info.get("email") or "").strip().lower()
    if not email_clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google token does not contain an email address",
        )

    user = db.query(User).filter(User.email == email_clean).first()
    if user:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account has been deactivated",
            )
    else:
        valid_levels = {"A1", "A2", "B1", "B2", "C1"}
        lvl = (payload.level or "B1").upper().strip()
        if lvl not in valid_levels:
            lvl = "B1"
        google_name = (id_info.get("name") or "").strip()[:100]
        user = User(
            email=email_clean,
            hashed_password=get_password_hash(secrets.token_urlsafe(32)),
            full_name=google_name or email_clean.split("@")[0],
            level=lvl,
            role="learner",
            is_active=True,
            is_admin=False,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    token_data = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "level": user.level,
    }
    access_token = create_access_token(token_data)
    return Token(
        access_token=access_token,
        token_type="bearer",
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        level=user.level,
    )


@router.get("/me", response_model=UserOut)
def get_current_user_profile(current_user: User = Depends(get_current_user)):
    """
    US01 - Retrieve profile details of currently authenticated user.
    """
    return current_user


@router.put("/profile", response_model=UserOut)
def update_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    US01 - Update user display name and CEFR proficiency level (A1 - C1).
    """
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.level is not None:
        valid_levels = {"A1", "A2", "B1", "B2", "C1"}
        lvl = payload.level.upper().strip()
        if lvl in valid_levels:
            current_user.level = lvl
    current_user.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(current_user)
    return current_user


@router.put("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    US01 - Change password with verification of current password.
    """
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password does not match"
        )
    
    current_user.hashed_password = get_password_hash(payload.new_password)
    current_user.updated_at = datetime.utcnow()
    db.commit()
    return {"message": "Password updated successfully"}


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    """
    US01 / U003 - Acknowledge authenticated session sign-out so client clears stored JWT state.
    """
    return {"message": "Logged out successfully", "user_id": current_user.id}
