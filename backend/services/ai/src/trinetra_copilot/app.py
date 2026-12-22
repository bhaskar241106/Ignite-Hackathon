from __future__ import annotations

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel

from .grounding import run_grounded_copilot
from .llm_provider import ConfigurableLLMProvider
from .query_understanding import understand_query
from .security import check_query_safety
from .tools import SupabaseRlsReader

app = FastAPI(title="TRINETRA AI Disaster Response Copilot", version="0.1.0")


class CopilotQueryRequest(BaseModel):
    question: str
    context_incident_id: str | None = None
    last_incident_ids: list[str] = []


@app.get("/health")
def health():
    llm = ConfigurableLLMProvider()
    return {
        "ok": True,
        "service": "trinetra-copilot",
        "llm_configured": llm.is_configured(),
        "llm_provider": llm.config.provider,
        "llm_model": llm.config.model,
    }


@app.post("/copilot/query")
def query_copilot(
    req: CopilotQueryRequest,
    authorization: str | None = Header(default=None),
):
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authenticated Supabase JWT Bearer token required.")

    allowed, refusal, flags = check_query_safety(req.question)
    if not allowed:
        return {
            "ok": True,
            "answer": refusal,
            "intent": "blocked",
            "provider_status": "blocked",
            "model_used": "policy_guard",
            "citations": [],
            "tool_invocations": [],
            "safety_flags": flags,
        }

    user_jwt = authorization.split(" ", 1)[1].strip()
    understanding = understand_query(
        req.question,
        context_incident_id=req.context_incident_id,
        last_incident_ids=req.last_incident_ids,
    )
    reader = SupabaseRlsReader(user_jwt=user_jwt)
    llm = ConfigurableLLMProvider()
    res = run_grounded_copilot(req.question, understanding, reader, llm)

    return {
        "ok": True,
        "answer": res.answer,
        "intent": res.intent,
        "provider_status": res.provider_status,
        "model_used": res.model_used,
        "citations": [c.__dict__ for c in res.citations],
        "tool_invocations": [t.__dict__ for t in res.tool_invocations],
        "safety_flags": res.safety_flags,
        "suggested_followups": res.suggested_followups,
    }
