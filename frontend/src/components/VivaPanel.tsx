import { useState } from 'react';
import { startViva, submitViva } from '../api';
import type { VivaQuestion, VivaSubmitResponse } from '../types';
import { StatusPill } from './ui';

interface VivaPanelProps {
  scanId: number;
  fallbackQuestions?: (VivaQuestion & { correct_answer?: string; expected_fact?: string })[];
  onVivaScored: (pulseViva: number) => void;
}

export function VivaPanel({ scanId, fallbackQuestions = [], onVivaScored }: VivaPanelProps) {
  const safeFallbackQuestions = Array.isArray(fallbackQuestions) ? fallbackQuestions : [];
  const [includeFreeText, setIncludeFreeText] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [localFallbackMode, setLocalFallbackMode] = useState(false);
  const [questions, setQuestions] = useState<VivaQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [hintsShown, setHintsShown] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<VivaSubmitResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStart = async () => {
    setError(null);
    setResult(null);
    setLocalFallbackMode(false);
    setLoading(true);
    try {
      const data = await startViva(scanId, includeFreeText);
      setSessionId(data.session_id);
      setQuestions(data.questions);
      setAnswers({});
      setHintsShown({});
    } catch (err) {
      if (safeFallbackQuestions.length > 0) {
        setSessionId(-1);
        setLocalFallbackMode(true);
        setQuestions(safeFallbackQuestions);
        setAnswers({});
        setHintsShown({});
      } else {
        setError(err instanceof Error ? err.message : 'Failed to start Viva');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId) return;
    setError(null);
    setLoading(true);
    try {
      if (localFallbackMode || sessionId < 0) {
        const graded = safeFallbackQuestions.map((q) => {
          const submitted = (answers[q.question_id] || '').trim();
          const expected = (q.correct_answer || '').trim();
          const isCorrect = submitted.length > 0 && submitted.toLowerCase() === expected.toLowerCase();
          return {
            question_id: q.question_id,
            feature_id: q.feature_id,
            feature_label: q.feature_label,
            question_type: q.question_type,
            user_answer: submitted,
            correct_answer: expected,
            is_correct: isCorrect,
            grading_label: 'Exact match (graph-backed)',
            feedback: isCorrect
              ? `Correct! ${q.expected_fact || ''}`.trim()
              : `Expected "${expected}". ${q.expected_fact || ''}`.trim(),
            evidence_ref: q.evidence_ref,
          };
        });
        const totalCorrect = graded.filter((g) => g.is_correct).length;
        const perFeatMap = new Map<string, { feature_id: string; feature_label: string; correct: number; asked: number }>();
        for (const g of graded) {
          const cur = perFeatMap.get(g.feature_id) || {
            feature_id: g.feature_id,
            feature_label: g.feature_label,
            correct: 0,
            asked: 0,
          };
          cur.asked += 1;
          if (g.is_correct) cur.correct += 1;
          perFeatMap.set(g.feature_id, cur);
        }
        const perFeature = Array.from(perFeatMap.values()).map((pf) => ({
          ...pf,
          understanding_score: pf.asked > 0 ? pf.correct / pf.asked : 0,
        }));
        const scored: VivaSubmitResponse = {
          session_id: -1,
          scan_id: scanId,
          pulse_viva: totalCorrect,
          score_correct: totalCorrect,
          score_total: graded.length,
          per_feature_scores: perFeature,
          graded_answers: graded,
        };
        setResult(scored);
        onVivaScored(scored.pulse_viva);
      } else {
        const scored = await submitViva(scanId, sessionId, answers);
        setResult(scored);
        onVivaScored(scored.pulse_viva);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to grade Viva');
    } finally {
      setLoading(false);
    }
  };

  const answeredCount = questions.filter((q) => (answers[q.question_id] || '').trim().length > 0).length;
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  return (
    <section id="section-viva" className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="section-tag">Understanding Check</div>
          <h2 style={{ margin: '4px 0 4px', fontSize: '1.25rem' }}>Viva Mode — Do You Understand Your App?</h2>
          <p className="subtitle">
            Curated questions from your project&apos;s real UI actions, functions, and database tables. Works offline with no LLM key.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={includeFreeText}
              onChange={(e) => setIncludeFreeText(e.target.checked)}
            />
            Include free-text questions
          </label>
          <button type="button" className="btn" onClick={handleStart} disabled={loading}>
            {questions.length > 0 ? 'Restart Viva' : 'Start Viva Quiz'}
          </button>
        </div>
      </div>

      {error && <div className="error-box" style={{ marginTop: 12 }}>{error}</div>}

      {questions.length === 0 && !result && !loading && (
        <div className="flow-row" style={{ marginTop: 16, padding: '16px 18px' }}>
          <strong style={{ fontSize: '0.95rem' }}>Ready to test your understanding?</strong>
          <p className="subtitle" style={{ marginTop: 4 }}>
            Click <strong>Start Viva Quiz</strong> to get up to 10 focused questions about how buttons, handlers, and data flows work in this repository.
          </p>
        </div>
      )}

      {questions.length > 0 && !result && (
        <form onSubmit={handleSubmit} style={{ marginTop: 16 }}>
          <div className="flow-row" style={{ marginBottom: 14, padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 6 }}>
              <span>
                Progress: <strong>{answeredCount}</strong> / {questions.length} answered
              </span>
              <span>{progressPct}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progressPct}%`, background: 'var(--purple)' }} />
            </div>
          </div>

          {questions.map((q, idx) => (
            <div key={q.question_id} className="flow-row">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                    <StatusPill tone="purple">Q{idx + 1}</StatusPill>
                    {q.evidence_ref && <StatusPill tone="cyan">{q.evidence_ref}</StatusPill>}
                  </div>
                  <strong style={{ fontSize: '0.96rem', lineHeight: 1.5 }}>{q.prompt}</strong>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0 }}
                  onClick={() => setHintsShown((h) => ({ ...h, [q.question_id]: !h[q.question_id] }))}
                >
                  {hintsShown[q.question_id] ? 'Hide Hint' : 'Hint'}
                </button>
              </div>

              {hintsShown[q.question_id] && (
                <div className="subtitle" style={{ marginTop: 8, color: '#7dd3fc' }}>
                  Hint: {q.hint}
                </div>
              )}

              {q.question_type === 'mcq' ? (
                <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                  {q.options.map((opt) => {
                    const isSelected = answers[q.question_id] === opt;
                    return (
                      <label key={opt} className={`mcq-option ${isSelected ? 'selected' : ''}`}>
                        <input
                          type="radio"
                          name={q.question_id}
                          value={opt}
                          checked={isSelected}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q.question_id]: opt }))}
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <textarea
                  className="input"
                  rows={3}
                  style={{ marginTop: 10 }}
                  placeholder="Explain what this feature does in your code..."
                  value={answers[q.question_id] || ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.question_id]: e.target.value }))}
                />
              )}
            </div>
          ))}

          <button type="submit" className="btn" disabled={loading}>
            {loading ? 'Grading…' : 'Submit Viva Answers'}
          </button>
        </form>
      )}

      {result && (
        <div style={{ marginTop: 16 }}>
          <div className="flow-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h3 style={{ margin: 0 }}>
              Viva Score: {result.score_correct} / {result.score_total}
            </h3>
            <StatusPill tone={result.score_correct === result.score_total ? 'emerald' : 'purple'}>
              {result.score_total > 0 ? `${Math.round((result.score_correct / result.score_total) * 100)}% Mastery` : 'Completed'}
            </StatusPill>
          </div>

          <div style={{ marginBottom: 16 }}>
            <div className="subtitle" style={{ marginBottom: 8 }}>
              Per-Feature Understanding Score (correct / asked):
            </div>
            <div className="stack-grid">
              {result.per_feature_scores.map((pf) => {
                const pct = Math.round(pf.understanding_score * 100);
                const barColor = pct >= 75 ? '#22c55e' : pct >= 40 ? '#f59e0b' : '#ef4444';
                return (
                  <div key={pf.feature_id} className="flow-row" style={{ marginBottom: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
                      <strong>{pf.feature_label}</strong>
                      <span>
                        {pf.correct}/{pf.asked} ({pct}%)
                      </span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${pct}%`, background: barColor }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {result.graded_answers.map((ga) => (
            <div key={ga.question_id} className="flow-row">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <strong>{ga.feature_label}</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <span className="badge badge-code">{ga.grading_label}</span>
                  <span className={ga.is_correct ? 'badge badge-verified' : 'badge badge-broken'}>
                    {ga.is_correct ? 'Correct' : 'Incorrect'}
                  </span>
                </div>
              </div>
              <div className="subtitle" style={{ marginTop: 6, color: 'var(--text)' }}>
                {ga.feedback}
              </div>
              {!ga.is_correct && ga.correct_answer && (
                <div className="subtitle" style={{ marginTop: 4, color: '#86efac' }}>
                  Expected answer: <code>{ga.correct_answer}</code>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
