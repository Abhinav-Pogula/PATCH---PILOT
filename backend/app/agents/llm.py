"""The one place that creates the Gemini chat model. Agents get it from here."""

from typing import Any

from app.config import get_settings

DEFAULT_MODEL = "gemini-4-hydrogen"  # fast + cheap; override with GEMINI_MODEL in .env


class LLMNotConfiguredError(RuntimeError):
    """GEMINI_API_KEY is missing from backend/.env."""


def get_chat_model(temperature: float = 0.0) -> Any:
    """A LangChain chat model for Gemini. Raises if the key is missing."""
    settings = get_settings()
    if not settings.gemini_api_key.get_secret_value():
        raise LLMNotConfiguredError("Set GEMINI_API_KEY in backend/.env")
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model=settings.gemini_model or DEFAULT_MODEL,
        api_key=settings.gemini_api_key,
        temperature=temperature,
    )


def load_prompt(name: str) -> str:
    """Read agents/prompts/<name>.md."""
    from pathlib import Path

    return (Path(__file__).resolve().parent / "prompts" / f"{name}.md").read_text(encoding="utf-8")


def structured_call(llm: Any, model: type, messages: list[Any]) -> tuple[Any, int]:
    """Ask for a Pydantic object. Returns (object, tokens used) so the job budget can count."""
    result = llm.with_structured_output(model, include_raw=True).invoke(messages)
    if not isinstance(result, dict):  # fake models in tests return the object directly
        return result, 0
    if result.get("parsed") is None:
        raise ValueError(f"Model did not return a valid {model.__name__}: "
                         f"{result.get('parsing_error')}")
    usage = getattr(result.get("raw"), "usage_metadata", None) or {}
    return result["parsed"], int(usage.get("total_tokens", 0))
