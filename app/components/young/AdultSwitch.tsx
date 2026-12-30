"use client";

import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import { chooseAsAdult, type AdultChoice } from "@/app/components/young/actions";

export function AdultSwitch({ choice, on, label, children }: { choice: AdultChoice; on: boolean; label: string; children: ReactNode }) {
  const [checked, setChecked] = useOptimistic(on);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-start justify-between gap-4">
        <span>
          <span className="block font-medium">{label}</span>
          <span className="block text-muted">{children}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(event) => {
            const next = event.target.checked;
            start(async () => {
              setChecked(next);
              setError((await chooseAsAdult(choice, next)).error);
            });
          }}
          className="switch"
        />
      </label>
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
