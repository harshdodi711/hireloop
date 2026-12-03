from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.core.auth import auth_enabled, check_credentials, issue_token, require_user

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    email: str
    password: str


class SessionOut(BaseModel):
    email: str
    token: str
    expires_at: int


class MeOut(BaseModel):
    email: str
    auth_enabled: bool


@router.post("/login", response_model=SessionOut)
async def login(body: LoginIn) -> SessionOut:
    if not check_credentials(body.email, body.password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password.")
    token, expires = issue_token(body.email)
    return SessionOut(email=body.email.strip().lower(), token=token, expires_at=expires)


@router.get("/me", response_model=MeOut)
async def me(email: str = Depends(require_user)) -> MeOut:
    return MeOut(email=email, auth_enabled=auth_enabled())
