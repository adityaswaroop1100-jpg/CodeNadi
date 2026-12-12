"""Viva quiz scorer and per-feature understanding score calculator."""

from collections import defaultdict
from dataclasses import dataclass

from backend.explain.adapter import LLMProvider, LocalRubricAdapter


@dataclass
class GradedAnswer:
    """Graded response for one Viva question."""

    question_id: str
    feature_id: str
    feature_label: str
    question_type: str
    user_answer: str
    is_correct: bool
    grading_label: str  # "Exact match" | "LLM-graded" | "Rule-graded (no LLM key)"
    feedback: str
    correct_answer: str
    evidence_ref: str


def score_viva_submission(
    questions: list[dict],
    answers: dict[str, str],
    llm_provider: LLMProvider | None = None,
    features_by_id: dict[str, dict] | None = None,
    live_results_by_flow: dict[str, str] | None = None,
) -> dict:
    """
    Score submitted Viva answers and compute per-feature understanding scores.
    - MCQ: exact match
    - Free-text: CodeNadi RubricEngine (default) or optional LLM-graded
    - Understanding score per feature = correct_answers / questions_asked
    """
    provider = llm_provider or LocalRubricAdapter()
    features_by_id = features_by_id or {}
    live_results_by_flow = live_results_by_flow or {}
    graded: list[GradedAnswer] = []
    feat_stats: dict[str, dict] = defaultdict(lambda: {"feature_label": "", "correct": 0, "asked": 0})

    for q in questions:
        qid = q["question_id"]
        fid = q["feature_id"]
        flabel = q.get("feature_label", fid)
        qtype = q.get("question_type", "mcq")
        user_ans = (answers.get(qid) or "").strip()

        feat_stats[fid]["feature_label"] = flabel
        feat_stats[fid]["asked"] += 1

        if qtype == "mcq":
            correct_ans = q.get("correct_answer", "")
            is_ok = user_ans == correct_ans
            label = "Exact match"
            feedback = (
                f"Correct! Verified at {q.get('evidence_ref', '')}."
                if is_ok
                else f"Incorrect. Expected '{correct_ans}' (see {q.get('evidence_ref', '')})."
            )
        else:
            expected_fact = q.get("expected_fact", "")
            res = provider.grade_free_text(
                q["prompt"],
                expected_fact,
                user_ans,
                feature=features_by_id.get(fid),
                live_result=live_results_by_flow.get(flabel),
            )
            is_ok = res.is_correct
            label = res.grading_label
            feedback = res.feedback
            correct_ans = expected_fact

        if is_ok:
            feat_stats[fid]["correct"] += 1

        graded.append(
            GradedAnswer(
                question_id=qid,
                feature_id=fid,
                feature_label=flabel,
                question_type=qtype,
                user_answer=user_ans,
                is_correct=is_ok,
                grading_label=label,
                feedback=feedback,
                correct_answer=correct_ans,
                evidence_ref=q.get("evidence_ref", ""),
            )
        )

    score_correct = sum(1 for g in graded if g.is_correct)
    score_total = len(graded)

    per_feature = [
        {
            "feature_id": fid,
            "feature_label": st["feature_label"],
            "correct": st["correct"],
            "asked": st["asked"],
            "understanding_score": round(st["correct"] / st["asked"], 4) if st["asked"] > 0 else 0.0,
        }
        for fid, st in feat_stats.items()
    ]

    return {
        "score_correct": score_correct,
        "score_total": score_total,
        "per_feature_scores": per_feature,
        "graded_answers": [
            {
                "question_id": g.question_id,
                "feature_id": g.feature_id,
                "feature_label": g.feature_label,
                "question_type": g.question_type,
                "user_answer": g.user_answer,
                "is_correct": g.is_correct,
                "grading_label": g.grading_label,
                "feedback": g.feedback,
                "correct_answer": g.correct_answer,
                "evidence_ref": g.evidence_ref,
            }
            for g in graded
        ],
    }
