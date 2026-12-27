"use client";

import Link from "next/link";
import { useState, type ReactNode, type Ref } from "react";
import { Icon } from "@/app/components/Icon";

const row =
  "flex min-h-12 w-full items-center border-b border-line px-3 text-left last:border-0 hover:bg-wash disabled:opacity-50";

export function MenuButton({ label, onClick, ref }: { label: string; onClick: () => void; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid h-11 w-9 shrink-0 place-items-center hover:bg-wash"
    >
      <Icon name="more" className="size-5" />
    </button>
  );
}

export function Row({
  children,
  onClick,
  href,
  alert = false,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  alert?: boolean;
  disabled?: boolean;
}) {
  const style = `${row} ${alert ? "text-alert" : ""}`;
  return href ? (
    <Link href={href} className={style}>
      {children}
    </Link>
  ) : (
    <button type="button" className={style} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState<boolean>();
  return (
    <Row
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(location.origin + path);
          setCopied(true);
        } catch {
          setCopied(false);
        }
      }}
    >
      <span role="status">
        {copied === undefined ? "Copy link" : copied ? "Link copied" : "Your browser blocked copying"}
      </span>
    </Row>
  );
}

/** Asks before something that can't be undone. */
export function Confirm({
  question,
  yes,
  pending,
  onYes,
  onNo,
}: {
  question: string;
  yes: string;
  pending: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div className="px-3 py-5">
      <p className="mb-4">{question}</p>
      <div className="flex gap-2">
        <button type="button" disabled={pending} className="btn bg-alert text-paper" onClick={onYes}>
          {yes}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onNo}>
          Cancel
        </button>
      </div>
    </div>
  );
}
