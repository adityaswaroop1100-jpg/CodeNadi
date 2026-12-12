"""LLM & Rubric explanation adapter interface (defaults to CodeNadi's own RubricEngine)."""

import json
from dataclasses import dataclass
from typing import Protocol

from backend.explain.rubric_engine import explain_feature_deterministic, grade_with_rubric
from backend.explain.sanitizer import sanitize_for_llm


@dataclass
class FreeTextGrade:
    """Result of grading a free-text viva answer."""

    is_correct: bool
    feedback: str
    grading_label: str  # "Rubric-graded" | "LLM-graded"


class LLMProvider(Protocol):
    """Adapter interface for CodeNadi's built-in RubricEngine or optional LLM providers."""

    @property
    def is_available(self) -> bool: ...

    def explain_feature(self, fact_summary: str, feature: dict | None = None) -> str: ...

    def generate_hint(self, question: str, fact_context: str) -> str: ...

    def grade_free_text(
        self,
        question: str,
        expected_fact: str,
        user_answer: str,
        feature: dict | None = None,
        live_result: str | None = None,
    ) -> FreeTextGrade: ...


class LocalRubricAdapter:
    """CodeNadi's fast, genuine, zero-API deterministic Graph-Rubric & Template Engine."""

    @property
    def is_available(self) -> bool:
        return True

    def explain_feature(self, fact_summary: str, feature: dict | None = None) -> str:
        return explain_feature_deterministic(fact_summary, feature=feature)

    def generate_hint(self, question: str, fact_context: str) -> str:
        return f"Check the traced code reference: {sanitize_for_llm(fact_context)}"

    def grade_free_text(
        self,
        question: str,
        expected_fact: str,
        user_answer: str,
        feature: dict | None = None,
        live_result: str | None = None,
    ) -> FreeTextGrade:
        res = grade_with_rubric(
            expected_fact=expected_fact,
            user_answer=user_answer,
            feature=feature,
            live_result=live_result,
        )
        return FreeTextGrade(
            is_correct=res.is_correct,
            feedback=res.feedback,
            grading_label=res.grading_label,
        )


class GeminiAdapter:
    """Optional Gemini adapter via google-genai; delegates to LocalRubricAdapter when key is unset."""

    def __init__(self, api_key: str = "", model: str = "gemini-2.5-flash") -> None:
        self._api_key = (api_key or "").strip()
        self._model = model
        self._client = None
        self._fallback = LocalRubricAdapter()
        if self._api_key:
            try:
                from google import genai  # type: ignore

                self._client = genai.Client(api_key=self._api_key)
            except Exception:
                self._client = None

    @property
    def is_available(self) -> bool:
        return self._client is not None

    def explain_feature(self, fact_summary: str, feature: dict | None = None) -> str:
        safe_fact = explain_feature_deterministic(fact_summary, feature=feature)
        if not self._client:
            return safe_fact
        try:
            resp = self._client.models.generate_content(
                model=self._model,
                contents=(
                    "Explain this traced code fact in one clear sentence for a beginner developer. "
                    "Do not invent any facts not present below:\n" + safe_fact
                ),
            )
            return (resp.text or safe_fact).strip()
        except Exception:
            return safe_fact

    def generate_hint(self, question: str, fact_context: str) -> str:
        if not self._client:
            return self._fallback.generate_hint(question, fact_context)
        try:
            resp = self._client.models.generate_content(
                model=self._model,
                contents=(
                    f"Give a short 1-sentence hint (without giving away the exact answer) for:\n"
                    f"Question: {sanitize_for_llm(question)}\nContext: {sanitize_for_llm(fact_context)}"
                ),
            )
            return (resp.text or self._fallback.generate_hint(question, fact_context)).strip()
        except Exception:
            return self._fallback.generate_hint(question, fact_context)

    def grade_free_text(
        self,
        question: str,
        expected_fact: str,
        user_answer: str,
        feature: dict | None = None,
        live_result: str | None = None,
    ) -> FreeTextGrade:
        if not self._client:
            return self._fallback.grade_free_text(
                question, expected_fact, user_answer, feature=feature, live_result=live_result
            )

        try:
            prompt = (
                "You are grading a student's oral viva answer against verified code/test facts.\n"
                f"Question: {sanitize_for_llm(question)}\n"
                f"Verified Fact: {sanitize_for_llm(expected_fact)}\n"
                f"Student Answer: {sanitize_for_llm(user_answer)}\n"
                'Respond ONLY with JSON: {"is_correct": true|false, "feedback": "1-2 sentences"}'
            )
            resp = self._client.models.generate_content(model=self._model, contents=prompt)
            raw = (resp.text or "").strip()
            if "{" in raw and "}" in raw:
                raw = raw[raw.index("{") : raw.rindex("}") + 1]
            parsed = json.loads(raw)
            return FreeTextGrade(
                is_correct=bool(parsed.get("is_correct", False)),
                feedback=str(parsed.get("feedback", "")),
                grading_label="LLM-graded",
            )
        except Exception:
            return self._fallback.grade_free_text(
                question, expected_fact, user_answer, feature=feature, live_result=live_result
            )
