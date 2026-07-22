from fastapi import APIRouter, Depends
from app.core.security import get_current_user

router = APIRouter(prefix="/auth", tags=["auth"])

@router.get("/me")
async def verify_user(current_user: dict = Depends(get_current_user)):
    """Validates the client's Supabase JWT token and returns user details."""
    return {
        "authenticated": True,
        "id": current_user.get("id"),
        "email": current_user.get("email"),
        "user_metadata": current_user.get("user_metadata", {}),
        "app_metadata": current_user.get("app_metadata", {})
    }
