"""Shared structured responses for the CareerPilot AI Service."""

from fastapi.responses import JSONResponse


def not_implemented(module: str, phase: str, detail: str | None = None) -> JSONResponse:
    """Return a structured 501 for a capability whose module ships later.

    The request has already passed pydantic validation; this envelope tells
    the caller the contract is honored but the implementation has not landed.
    """
    return JSONResponse(
        status_code=501,
        content={
            "error": {
                "code": "NOT_IMPLEMENTED",
                "module": module,
                "phase": phase,
                "message": (
                    f"{module} ships in {phase}. Input validated successfully; "
                    "implementation lands with its module."
                ),
                "detail": detail or "",
            }
        },
    )
