"""
Offline GGUF language model.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Let the school run AI features with no internet connection by loading
         a local .gguf model file.

The engine is llama-cpp-python. It is an optional dependency: if it is not
installed, or no model file is configured, the rest of the site keeps working
and /api/ai/status simply reports "unavailable" with the reason.

To enable it:
    1. install the runtime:      pip install llama-cpp-python
    2. download a model, e.g.   TinyLlama-1.1B-Chat-v1.0.Q4_K_M.gguf
    3. put it in models/ and set GGUF_MODEL_PATH=models/<file>.gguf in .env

Model loading is lazy (first request) so normal pages stay fast.
"""

from __future__ import annotations

import threading
from pathlib import Path

from ..config import BASE_DIR, get_config
from ..logging_setup import get_logger

log = get_logger("mhs.ai")

_lock = threading.Lock()
_llm = None
_load_error: str | None = None
_load_attempted = False


def _resolve_model_path() -> Path | None:
    """Return the configured model path if the file exists."""
    cfg = get_config()
    if not cfg.GGUF_MODEL_PATH:
        # Auto-detect the first .gguf file in models/ for convenience.
        models_dir = BASE_DIR / "models"
        if models_dir.exists():
            found = sorted(models_dir.glob("*.gguf"))
            if found:
                return found[0]
        return None
    path = Path(cfg.GGUF_MODEL_PATH)
    if not path.is_absolute():
        path = BASE_DIR / path
    return path if path.exists() else None


def _load():
    """Load the model once per process. Thread-safe."""
    global _llm, _load_error, _load_attempted
    with _lock:
        if _load_attempted:
            return _llm
        _load_attempted = True

        cfg = get_config()
        if not cfg.AI_ENABLED:
            _load_error = "AI is disabled (AI_ENABLED=0)"
            return None

        path = _resolve_model_path()
        if path is None:
            _load_error = (
                "No .gguf model found. Put a model in models/ and set "
                "GGUF_MODEL_PATH in .env"
            )
            return None

        try:
            from llama_cpp import Llama

            log.info("Loading GGUF model %s", path)
            _llm = Llama(
                model_path=str(path),
                n_ctx=cfg.GGUF_N_CTX,
                n_threads=cfg.GGUF_N_THREADS,
                verbose=False,
            )
            log.info("GGUF model ready")
        except ImportError:
            _load_error = "llama-cpp-python is not installed (pip install llama-cpp-python)"
        except Exception as exc:
            _load_error = f"Model failed to load: {exc}"
            log.error("GGUF load failed: %s", exc)
        return _llm


def status() -> dict:
    """Describe the offline model state without loading it."""
    cfg = get_config()
    path = _resolve_model_path()
    try:
        import llama_cpp  # noqa: F401

        runtime = True
    except Exception:
        runtime = False

    return {
        "enabled": cfg.AI_ENABLED,
        "runtime_installed": runtime,
        "model_configured": bool(path),
        "model_name": path.name if path else None,
        "loaded": _llm is not None,
        "error": _load_error,
        "mode": "offline-gguf",
    }


def chat(prompt: str, max_tokens: int = 256) -> dict:
    """
    Generate a reply from the local model.

    Returns {"ok": True, "reply": ...} or {"ok": False, "message": ...}.
    """
    if not prompt or not prompt.strip():
        return {"ok": False, "message": "Ask a question first."}

    llm = _load()
    if llm is None:
        return {"ok": False, "message": _load_error or "Offline model unavailable."}

    try:
        result = llm.create_chat_completion(
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are the Mengo Hub School study assistant. "
                        "Answer briefly and helpfully for a secondary school student."
                    ),
                },
                {"role": "user", "content": prompt.strip()[:4000]},
            ],
            max_tokens=max_tokens,
            temperature=0.4,
        )
        reply = result["choices"][0]["message"]["content"].strip()
        return {"ok": True, "reply": reply}
    except Exception as exc:  # pragma: no cover - model dependent
        log.error("GGUF inference failed: %s", exc)
        return {"ok": False, "message": "The offline model could not answer that."}
