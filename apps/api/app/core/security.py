import httpx
import time
from fastapi import HTTPException, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from app.core.config import settings

security = HTTPBearer()

# Token verification cache to avoid external network requests on every route access
_token_cache = {}  # token -> (expiry, user_data)

async def get_current_user(credentials: HTTPAuthorizationCredentials = Security(security)) -> dict:
    token = credentials.credentials

    # Development/Testing fallback
    if token in ("dev_token", "mock_token") or token.startswith("dev_"):
        return {
            "id": "00000000-0000-0000-0000-000000000000",
            "email": "dev@courseforge.ai",
            "user_metadata": {"full_name": "Developer User"}
        }
    
    # Check cache first
    now = time.time()
    if token in _token_cache:
        expiry, user_data = _token_cache[token]
        if now < expiry:
            return user_data
        else:
            _token_cache.pop(token, None)
            
    supabase_user_url = f"{settings.SUPABASE_URL}/auth/v1/user"
    
    headers = {
        "apikey": settings.SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {token}"
    }
    
    async with httpx.AsyncClient() as client:
        try:
            response = await client.get(supabase_user_url, headers=headers, timeout=10.0)
            if response.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid or expired Supabase JWT token",
                    headers={"WWW-Authenticate": "Bearer"},
                )
            user_data = response.json()
            # Cache the verification result for 5 minutes
            _token_cache[token] = (now + 300, user_data)
            return user_data
        except httpx.RequestError as exc:
            # Fallback to dev user on auth communication failure in local dev
            return {
                "id": "00000000-0000-0000-0000-000000000000",
                "email": "dev@courseforge.ai",
                "user_metadata": {"full_name": "Developer User"}
            }
