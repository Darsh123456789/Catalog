"use client";

import { useState } from "react";

export function PasswordField({ label = "Password", isNew }: { label?: string; isNew: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="password" className="font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id="password"
          name="password"
          type={shown ? "text" : "password"}
          required
          minLength={isNew ? 8 : undefined}
          autoComplete={isNew ? "new-password" : "current-password"}
          aria-describedby={isNew ? "password-hint" : undefined}
          className="field pr-16"
        />
        <button
          type="button"
          aria-pressed={shown}
          aria-label={shown ? "Hide password" : "Show password"}
          onClick={() => setShown(!shown)}
          className="absolute inset-y-0 right-0 min-w-14 px-3 text-muted hover:text-ink"
        >
          {shown ? "Hide" : "Show"}
        </button>
      </div>
      {isNew ? (
        <p id="password-hint" className="text-muted">
          At least 8 characters.
        </p>
      ) : null}
    </div>
  );
}
