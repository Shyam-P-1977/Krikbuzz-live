import { useMemo, useState } from "react";
import { askMatch } from "../api.js";

const SUGGESTED_QUESTIONS = [
  "Who is the top scorer?",
  "How many runs came in the last completed over?",
  "Who has the most wickets?",
  "What is the current chase equation?",
];

export default function AskTab({ matchId }) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const [listening, setListening] = useState(false);

  const SpeechRecognitionApi = useMemo(() => {
    if (typeof window === "undefined") return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }, []);

  async function submitQuestion(textToAsk) {
    const trimmed = textToAsk.trim();
    if (trimmed.length < 2) {
      setError("Please enter at least 2 characters.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const res = await askMatch(matchId, trimmed);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          question: trimmed,
          answer: res.answer,
        },
        ...prev,
      ]);
      setQuestion("");
    } catch (err) {
      setError(err.message || "Could not answer question");
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    void submitQuestion(question);
  }

  function handleVoiceInput() {
    if (!SpeechRecognitionApi || listening) return;

    setError("");
    const recognition = new SpeechRecognitionApi();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setError("Voice capture failed or permission was denied.");
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };

    recognition.start();
  }

  return (
    <section className="panel ask-panel" aria-label="Ask AI about the match">
      <p className="eyebrow">Match analyst</p>
      <h2 className="section-title">Ask the Match</h2>
      <p className="muted-text">
        Answers are calculated strictly from saved deliveries and match records.
      </p>

      <div
        className="suggested-chips"
        role="group"
        aria-label="Suggested match questions"
      >
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="chip-btn"
            disabled={loading}
            onClick={() => void submitQuestion(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <form className="ask-form" onSubmit={handleFormSubmit}>
        <label htmlFor="ask-question-input">Your question</label>
        <div className="ask-input-row">
          <input
            id="ask-question-input"
            type="text"
            placeholder="Ask about top scorer, overs, bowlers, or chase..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={300}
          />
          {SpeechRecognitionApi && (
            <button
              type="button"
              className={`btn btn-secondary voice-btn ${listening ? "voice-active" : ""}`}
              onClick={handleVoiceInput}
              disabled={loading}
              aria-label="Ask using voice input"
              title="Voice input"
            >
              {listening ? "Listening..." : "Mic"}
            </button>
          )}
          <button
            type="submit"
            className="btn btn-primary ask-submit-btn"
            disabled={loading || question.trim().length < 2}
          >
            {loading ? "Thinking..." : "Ask"}
          </button>
        </div>
      </form>

      {loading && (
        <div className="loading-box" role="status" aria-live="polite">
          Analyzing recorded deliveries...
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {history.length === 0 && !loading ? (
        <p className="muted-text">
          Tap a suggested question or ask your own above.
        </p>
      ) : (
        <ul className="qa-list">
          {history.map((item) => (
            <li key={item.id} className="qa-card">
              <p className="qa-question">Q: {item.question}</p>
              <p className="qa-answer">{item.answer}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
