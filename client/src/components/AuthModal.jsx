import { useState, useEffect, useRef } from "react";
import { navigateTabs } from "../tabs.js";
import { loginUser, signupFan } from "../api.js";

export default function AuthModal({
  initialMode = "login",
  onClose,
  onAuthSuccess,
}) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const result =
        mode === "signup"
          ? await signupFan({ name, email, password })
          : await loginUser({ email, password });

      onAuthSuccess(result);
    } catch (err) {
      setError(err.message || "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <p className="eyebrow">Fan Account</p>
            <h2 id="auth-modal-title" className="modal-title">
              {mode === "signup"
                ? "Create Fan Account"
                : "Sign In to Krikbuzz Live"}
            </h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Close sign in dialog"
          >
            ✕
          </button>
        </div>

        <div
          className="tabs-segmented"
          role="tablist"
          aria-label="Authentication mode"
          onKeyDown={navigateTabs}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            tabIndex={mode === "login" ? 0 : -1}
            id="login-tab"
            aria-controls="auth-panel"
            className={`seg-btn ${mode === "login" ? "seg-btn-active" : ""}`}
            onClick={() => switchMode("login")}
          >
            Log In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            tabIndex={mode === "signup" ? 0 : -1}
            id="signup-tab"
            aria-controls="auth-panel"
            className={`seg-btn ${mode === "signup" ? "seg-btn-active" : ""}`}
            onClick={() => switchMode("signup")}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form
          className="stack-form"
          onSubmit={handleSubmit}
          id="auth-panel"
          role="tabpanel"
          aria-labelledby={mode + "-tab"}
        >
          {mode === "signup" && (
            <div className="field">
              <label htmlFor="auth-name">Full Name</label>
              <input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="e.g. Aarav Patel"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                maxLength={80}
                required
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">Email Address</label>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="fan@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              name="password"
              type="password"
              autoComplete={
                mode === "signup" ? "new-password" : "current-password"
              }
              placeholder={
                mode === "signup"
                  ? "Minimum 6 characters"
                  : "Enter your password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={mode === "signup" ? 6 : 1}
              required
            />
          </div>

          {mode === "signup" && (
            <p className="hint-text">
              Public accounts automatically join with the Fan role.
            </p>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting
              ? "Please wait..."
              : mode === "signup"
                ? "Create Fan Account"
                : "Log In"}
          </button>
        </form>
      </div>
    </dialog>
  );
}
