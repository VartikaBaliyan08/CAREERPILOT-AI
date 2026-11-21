"""CareerPilot AI Service entrypoint.

FastAPI microservice exposing the AI capability endpoints: resume parsing,
skill extraction, semantic job matching, question generation, adaptive
interviewing, answer evaluation, speech analytics and career recommendations.

Foundation scaffold: every endpoint validates its request against pydantic
contracts, then returns a structured 501 (NOT_IMPLEMENTED) until its module
lands. The service is clearly labeled as running in ``development-fallback``
mode while no real AI provider is configured.
"""

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.routers import career, evaluation, interview, matching, questions, resume, speech

app = FastAPI(
    title="CareerPilot AI Service",
    version="0.5.0",
    description=(
        "AI microservice: resume parsing, skill extraction, semantic job matching, "
        "question generation, adaptive interviewing, answer evaluation, speech "
        "analytics, career recommendations."
    ),
)

# The Next.js gateway host proxies these endpoints; keep CORS fully open.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=False,
)

app.include_router(resume.router)
app.include_router(matching.router)
app.include_router(questions.router)
app.include_router(interview.router)
app.include_router(evaluation.router)
app.include_router(speech.router)
app.include_router(career.router)


@app.get("/health")
def health() -> dict:
    """Liveness probe plus capability map.

    ``fallbackMode`` (camelCase, by contract with the Next.js backend) marks
    the explicit development-fallback mode: contracts are enforced but no AI
    logic executes yet.
    """
    return {
        "status": "ok",
        "service": "careerpilot-ai",
        "version": "0.5.0",
        "provider": settings.effective_provider,
        "fallbackMode": settings.fallback_mode,
        "capabilities": {
            "resume_parsing": "live-heuristic",
            "skill_extraction": "live-heuristic",
            "semantic_matching": "live-heuristic",
            "question_generation": "live-heuristic",
            "adaptive_interviewing": "live-heuristic",
            "answer_evaluation": "live-heuristic",
            "speech_analytics": "live-heuristic",
            "career_recommendations": "live-heuristic",
        },
    }


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Convert any unhandled error into a structured JSON 500 envelope."""
    return JSONResponse(
        status_code=500,
        content={"error": {"code": "INTERNAL_ERROR", "message": str(exc)}},
    )
