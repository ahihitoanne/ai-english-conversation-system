import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.core.config import settings

router = APIRouter()


class GrammarRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


@router.post("/check")
async def check_grammar(payload: GrammarRequest):
    """Forward text only to the local server. Offsets are UTF-16 as in JavaScript."""
    try:
        async with httpx.AsyncClient(timeout=6, trust_env=False) as client:
            response = await client.post(
                settings.LANGUAGETOOL_URL.rstrip("/") + "/v2/check",
                data={"text": payload.text, "language": "en-US"},
            )
            response.raise_for_status()
            matches = response.json()["matches"]
            return [
                {
                    "offset": match["offset"],
                    "length": match["length"],
                    "message": match["message"],
                    "replacement": match["replacements"][0]["value"],
                }
                for match in matches if match.get("replacements")
            ][:6]
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError) as exc:
        raise HTTPException(503, "LanguageTool chưa sẵn sàng.") from exc
