// ==========================================
// MEMBER C - AI SUMMARY (inside the note editor)
// ==========================================
//
// <AISummaryPanel noteId={note.id} disabled={!note.id} />

import { useEffect, useRef, useState } from "react";

import { aiApi } from "../api/ai.api.js";
import { Spinner } from "../ui/Feedback.jsx";
import { errorMessage } from "../ui/errorMessage.js";

import FridayOrb from "../ui/FridayOrb.jsx";

import "./ai.css";

export default function AISummaryPanel({ noteId, disabled = false }) {
    const [summary, setSummary] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const requestId = useRef(0);

    // Reset when another note is opened.
    useEffect(() => {
        requestId.current++;
        setSummary("");
        setError("");
        setLoading(false);
    }, [noteId]);

    async function generate() {
        if (!noteId || loading) return;

        const current = ++requestId.current;

        setLoading(true);
        setError("");

        try {
            const response = await aiApi.summarize(noteId);

            if (current === requestId.current) setSummary(response.data.data.summary);
        } catch (err) {
            if (current === requestId.current) setError(errorMessage(err, "Unable to summarize this note."));
        } finally {
            if (current === requestId.current) setLoading(false);
        }
    }

    return (
        <section className="ai-summary" aria-label="AI summary">
            <div className="ai-summary-head">
                <strong className="ai-summary-title"><FridayOrb size={22} active={loading} /> Friday summary</strong>

                <button
                    type="button"
                    className="ui-button ui-button-ghost"
                    onClick={generate}
                    disabled={disabled || loading || !noteId}
                    title={!noteId ? "Write the note first" : undefined}
                >
                    {loading ? <><Spinner label="Summarizing" /> Summarizing...</> : summary ? "↻ Regenerate" : "Summarize"}
                </button>
            </div>

            {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

            {summary && !error && (
                <div className={`ai-summary-text ${loading ? "ai-dim" : ""}`} aria-live="polite">
                    {summary}
                </div>
            )}

            {!summary && !error && !loading && (
                <p className="ui-muted ai-hint">Generate a short summary of the main ideas in this note.</p>
            )}
        </section>
    );
}
