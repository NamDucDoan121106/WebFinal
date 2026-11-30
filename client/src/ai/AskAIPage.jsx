// ==========================================
// MEMBER C - AI QUESTION & ANSWER ABOUT MY NOTES
// ==========================================

import { useState } from "react";
import { Link } from "react-router-dom";

import { aiApi } from "../api/ai.api.js";
import { Spinner, EmptyState } from "../ui/Feedback.jsx";
import { errorMessage } from "../ui/errorMessage.js";

import FridayOrb from "../ui/FridayOrb.jsx";

import "./ai.css";

const MAX_LENGTH = 500;

// Turn "[1]" citations into links to the referenced note.
function AnswerText({ answer, references }) {
    const byIndex = new Map(references.map(ref => [ref.index, ref]));

    return answer.split(/(\[\d+\])/g).map((part, position) => {
        const match = /^\[(\d+)\]$/.exec(part);
        const ref = match && byIndex.get(Number(match[1]));

        if (!ref) return <span key={position}>{part}</span>;

        return (
            <Link key={position} to={`/notes/${ref.note_id}`} className="ai-cite" title={ref.title}>
                [{ref.index}]
            </Link>
        );
    });
}

export default function AskAIPage() {
    const [question, setQuestion] = useState("");
    const [result, setResult] = useState(null);
    const [asked, setAsked] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    async function submit(event) {
        event.preventDefault();

        const text = question.trim();

        if (loading || text.length < 3) {
            setError(text.length < 3 ? "Your question is too short." : "");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const response = await aiApi.ask(text);

            setResult(response.data.data);
            setAsked(text);
        } catch (err) {
            setError(errorMessage(err, "Unable to answer right now."));
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="page-section ai-page" aria-labelledby="ask-title">
            <header className="page-heading ai-hero">
                <FridayOrb size={84} active={loading} label={loading ? "Friday is thinking" : "Friday is ready"} />

                <div>
                    <span className="ui-hud-label">{loading ? "Processing · searching your notes" : "Friday · notes assistant · online"}</span>
                    <h1 id="ask-title">Ask Friday about your notes</h1>
                    <p className="ui-muted">
                        Ask in natural language. The answer is built only from your notes and notes shared with you.
                        Password-protected notes are never used.
                    </p>
                </div>
            </header>

            <form className="ai-ask-form" onSubmit={submit}>
                <label htmlFor="ai-question" className="ui-sr-only">Your question</label>

                <textarea
                    id="ai-question"
                    className="ui-input ai-question"
                    value={question}
                    onChange={event => setQuestion(event.target.value.slice(0, MAX_LENGTH))}
                    onKeyDown={event => {
                        if (event.key === "Enter" && !event.shiftKey) submit(event);
                    }}
                    placeholder="e.g. When is my flight to Da Nang and what is the budget?"
                    rows={3}
                    disabled={loading}
                />

                <div className="ai-ask-actions">
                    <span className="ui-muted">{question.length}/{MAX_LENGTH} · Enter to ask, Shift+Enter for new line</span>

                    <button type="submit" className="ui-button ui-button-primary" disabled={loading || question.trim().length < 3}>
                        {loading ? <><Spinner label="Thinking" /> Thinking...</> : "Ask"}
                    </button>
                </div>
            </form>

            {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

            {!result && !loading && !error && (
                <EmptyState icon="🛰️" title="Ask anything about your notes" message="For example: “What did I plan for the team meeting?”" />
            )}

            {result && (
                <article className={`ai-answer ${loading ? "ai-dim" : ""}`} aria-live="polite">
                    <p className="ai-asked"><span className="ui-hud-label">You asked</span>{asked}</p>

                    <span className="ui-hud-label ai-answer-label"><FridayOrb size={18} /> Friday</span>

                    <div className="ai-answer-text">
                        <AnswerText answer={result.answer} references={result.references} />
                    </div>

                    {result.references.length > 0 && (
                        <>
                            <h2 className="ai-ref-title">Referenced notes</h2>

                            <ul className="ai-refs">
                                {result.references.map(ref => (
                                    <li key={ref.note_id}>
                                        <Link to={`/notes/${ref.note_id}`} className="ai-ref">
                                            <span className="ai-ref-index">[{ref.index}]</span>

                                            <span className="ai-ref-body">
                                                <strong>{ref.title}</strong>
                                                <small className="ui-muted">{ref.snippet}{ref.snippet.length >= 160 ? "…" : ""}</small>
                                            </span>

                                            {!ref.is_owner && <span className="share-badge share-badge-read">Shared</span>}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </article>
            )}
        </section>
    );
}
