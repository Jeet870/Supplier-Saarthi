"""Text-to-speech route.

POST /api/tts   {"text": "..."} in, MP3 audio out.

Uses Microsoft Edge's neural Hindi voices through the free `edge-tts` package (no API key).
It is an unofficial service, so if it ever fails the browser falls back to its own voice (see app.js).
Hindi text written in Devanagari sounds best. Roman Hinglish is read badly by any Hindi voice.
"""
import hashlib
import re

from fastapi import APIRouter
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

router = APIRouter()

VOICE = "hi-IN-SwaraNeural"  # female. Male alternative: "hi-IN-MadhurNeural"
RATE = "-5%"                 # a little slower is easier to follow in a noisy shop
MAX_CHARS = 600

# The demo sentences repeat, so keep finished audio in memory (max 200 clips).
_cache: dict[str, bytes] = {}


class TTSRequest(BaseModel):
    text: str


@router.post("/api/tts")
async def tts(body: TTSRequest):
    text = re.sub(r"\s+", " ", body.text or "").strip()[:MAX_CHARS]
    if not text:
        return JSONResponse(status_code=400, content={"error": "Text is empty."})

    key = hashlib.sha1(f"{VOICE}|{RATE}|{text}".encode("utf-8")).hexdigest()
    audio = _cache.get(key)
    if audio is None:
        try:
            import edge_tts  # imported here so the app still starts if the package is missing

            buf = bytearray()
            async for chunk in edge_tts.Communicate(text, VOICE, rate=RATE).stream():
                if chunk["type"] == "audio":
                    buf.extend(chunk["data"])
            audio = bytes(buf)
        except Exception as e:
            return JSONResponse(status_code=502, content={"error": f"Voice service failed: {e}"})
        if not audio:
            return JSONResponse(status_code=502, content={"error": "Voice service returned no audio."})
        if len(_cache) >= 200:
            _cache.clear()
        _cache[key] = audio

    return Response(content=audio, media_type="audio/mpeg")
