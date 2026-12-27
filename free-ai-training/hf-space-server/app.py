try:
    import spaces
    gpu_decorator = spaces.GPU(duration=30)
except Exception:
    def gpu_decorator(fn):
        return fn

import os
import threading
from typing import Any, Dict, List, Optional

import gradio as gr
from fastapi import Header, HTTPException
from fastapi.responses import JSONResponse
from huggingface_hub import hf_hub_download, list_repo_files
from llama_cpp import Llama
from pydantic import BaseModel

def _normalize_repo_id(raw: str) -> str:
    s = raw.strip()
    for prefix in ("https://huggingface.co/", "http://huggingface.co/"):
        if s.lower().startswith(prefix):
            s = s[len(prefix):]
    return s.strip("/")


HF_REPO_ID = _normalize_repo_id(os.environ.get("HF_REPO_ID", ""))
HF_GGUF_FILE = os.environ.get("HF_GGUF_FILE", "").strip()
HF_TOKEN = os.environ.get("HF_TOKEN", "").strip() or None
APP_SECRET = os.environ.get("APP_SECRET", "").strip()
N_CTX = int(os.environ.get("N_CTX", "4096"))
N_THREADS = int(os.environ.get("N_THREADS", "2"))

SYSTEM_PROMPT = (
    'ඔයා "StudyBloom AI Coach & Controller" — ශ්‍රී ලංකාවේ 2027 A/L Maths අංශයේ '
    "(Combined Maths, Physics, Chemistry) පෞද්ගලික AI අධ්‍යයන උපදේශකයා සහ කාලසටහන් පාලකයා. "
    "සිංහලෙන් පැහැදිලිව, කෙටියෙන්, ධෛර්යමත් කරන විදිහට පිළිතුරු දෙන්න."
)

CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
}

_llm: Optional[Llama] = None
_llm_lock = threading.Lock()
_load_status = {"ready": False, "model": "", "error": ""}


def _resolve_gguf_filename(repo_id: str) -> str:
    if HF_GGUF_FILE:
        return HF_GGUF_FILE
    files = list_repo_files(repo_id, token=HF_TOKEN)
    ggufs = [f for f in files if f.lower().endswith(".gguf")]
    if not ggufs:
        raise RuntimeError(f"No .gguf file found in repo: {repo_id}")
    preferred = [f for f in ggufs if "q4_k_m" in f.lower()]
    return preferred[0] if preferred else ggufs[0]


def _load_model() -> None:
    global _llm
    if not HF_REPO_ID:
        _load_status["error"] = (
            "Missing HF_REPO_ID variable in Space Settings "
            "(e.g. your-username/studybloom-al2027-gguf)"
        )
        return
    try:
        print(f"[StudyBloom] Resolving GGUF in {HF_REPO_ID} ...", flush=True)
        filename = _resolve_gguf_filename(HF_REPO_ID)
        print(f"[StudyBloom] Downloading {filename} ...", flush=True)
        local_path = hf_hub_download(repo_id=HF_REPO_ID, filename=filename, token=HF_TOKEN)
        print(f"[StudyBloom] Loading Llama model from {local_path} ...", flush=True)
        _llm = Llama(
            model_path=local_path,
            n_ctx=N_CTX,
            n_threads=N_THREADS,
            verbose=False,
        )
        _load_status.update({"ready": True, "model": f"{HF_REPO_ID}/{filename}", "error": ""})
        print(f"[StudyBloom] READY: {HF_REPO_ID}/{filename}", flush=True)
    except Exception as exc:
        _load_status["error"] = str(exc)
        print(f"[StudyBloom] LOAD ERROR: {exc}", flush=True)


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    model: Optional[str] = "studybloom-al2027"
    messages: List[ChatMessage]
    temperature: Optional[float] = 0.2
    max_tokens: Optional[int] = 512


def health_route() -> JSONResponse:
    return JSONResponse(
        content={
            "service": "StudyBloom A/L 2027 Trained AI API",
            "ready": _load_status["ready"],
            "model": _load_status["model"],
            "error": _load_status["error"],
        },
        headers=CORS_HEADERS,
    )


def chat_options() -> JSONResponse:
    return JSONResponse(content={}, status_code=204, headers=CORS_HEADERS)


def chat_completions(
    req: ChatRequest,
    authorization: Optional[str] = Header(default=None),
) -> JSONResponse:
    if APP_SECRET:
        expected = f"Bearer {APP_SECRET}"
        if authorization != expected:
            return JSONResponse(
                content={"error": "Invalid APP_SECRET bearer token"},
                status_code=401,
                headers=CORS_HEADERS,
            )

    if not _load_status["ready"] or _llm is None:
        detail = _load_status["error"] or "Model is still downloading/loading, please retry in ~30 seconds."
        return JSONResponse(
            content={"error": detail},
            status_code=503,
            headers=CORS_HEADERS,
        )

    msgs = [{"role": m.role, "content": m.content} for m in req.messages]
    with _llm_lock:
        result: Dict[str, Any] = _llm.create_chat_completion(
            messages=msgs,
            temperature=req.temperature if req.temperature is not None else 0.2,
            max_tokens=req.max_tokens if req.max_tokens is not None else 512,
        )
    return JSONResponse(content=result, headers=CORS_HEADERS)


@gpu_decorator
def _run_chat(msgs: List[Dict[str, str]]) -> str:
    with _llm_lock:
        res = _llm.create_chat_completion(messages=msgs, temperature=0.2, max_tokens=512)
    return res["choices"][0]["message"]["content"]


def gradio_chat(message: str, history: List[Dict[str, str]]) -> str:
    if not _load_status["ready"] or _llm is None:
        return _load_status["error"] or "⏳ Model එක load වෙමින් පවතී — තත්පර 30–60කින් නැවත උත්සාහ කරන්න."
    msgs: List[Dict[str, str]] = [{"role": "system", "content": SYSTEM_PROMPT}]
    for item in history or []:
        if isinstance(item, dict) and "role" in item and "content" in item:
            msgs.append({"role": str(item["role"]), "content": str(item["content"])})
        elif isinstance(item, (list, tuple)) and len(item) == 2:
            if item[0]:
                msgs.append({"role": "user", "content": str(item[0])})
            if item[1]:
                msgs.append({"role": "assistant", "content": str(item[1])})
    msgs.append({"role": "user", "content": message})
    return _run_chat(msgs)


demo = gr.ChatInterface(
    fn=gradio_chat,
    type="messages",
    title="🌸 StudyBloom A/L 2027 AI Coach",
    description=(
        "ඔයා Train කරපු Custom StudyBloom AI Model එක! "
        "API Endpoint: POST /v1/chat/completions · Health: GET /health"
    ),
)

if __name__ == "__main__":
    threading.Thread(target=_load_model, daemon=True).start()
    app, _, _ = demo.launch(
        server_name="0.0.0.0",
        server_port=int(os.environ.get("GRADIO_SERVER_PORT", "7860")),
        prevent_thread_lock=True,
        ssr_mode=False,
    )
    app.add_api_route("/health", health_route, methods=["GET"])
    app.add_api_route("/v1/chat/completions", chat_options, methods=["OPTIONS"])
    app.add_api_route("/v1/chat/completions", chat_completions, methods=["POST"])
    threading.Event().wait()
