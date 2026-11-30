from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware
from app.auth import NeedLogin, require_login
from app.config import settings
from app.routers import auth, history, pages, records, tts, voice
app = FastAPI(title="Supplier Saarthi")

app.add_middleware(
    SessionMiddleware,
    secret_key=settings.SESSION_SECRET or "saarthi_session_secret_change_me_super_secure_key_123456",
    max_age=30 * 24 * 3600,  # 30 days
    same_site="lax",
    https_only=settings.COOKIE_SECURE,
)

app.mount("/static", StaticFiles(directory="app/static"), name="static")


@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    return FileResponse("app/static/img/favicon-32.png", media_type="image/png")

# Public routes (accessible without login)
app.include_router(auth.router)
app.include_router(pages.public_router)

# Protected routes (require active shop login)
app.include_router(pages.router, dependencies=[Depends(require_login)])
app.include_router(voice.router, dependencies=[Depends(require_login)])
app.include_router(records.router, dependencies=[Depends(require_login)])
app.include_router(history.router, dependencies=[Depends(require_login)])
app.include_router(tts.router, dependencies=[Depends(require_login)])


@app.exception_handler(NeedLogin)
async def need_login_exception_handler(request: Request, exc: NeedLogin):
    """Handle unauthenticated access: 401 for API, redirect to /login for pages."""
    if request.url.path.startswith("/api/"):
        return JSONResponse(status_code=401, content={"error": "Pehle login karein."})
    return RedirectResponse(url="/login", status_code=303)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Format all validation errors into standard Appendix C shape: {'error': '...'}"""
    first_err = exc.errors()[0]
    msg = first_err.get("msg", "Invalid request body")
    loc = " -> ".join(str(l) for l in first_err.get("loc", []))
    return JSONResponse(
        status_code=400,
        content={"error": f"Invalid input at {loc}: {msg}"},
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    """Ensure all HTTP exceptions use standard Appendix C shape: {'error': '...'}"""
    if isinstance(exc.detail, dict) and "error" in exc.detail:
        msg = exc.detail["error"]
    else:
        msg = str(exc.detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": msg},
    )


@app.get("/health")
def health():
    return {"status": "ok"}


@app.on_event("startup")
def log_browser_url():
    print("\n==> Supplier Saarthi is ready! Open in browser: http://localhost:8000\n", flush=True)
