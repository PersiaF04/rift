"use client";

import { useState } from "react";

export function ShareButton({ url, label }: { url: string; label: string }) {
  const [notice, setNotice] = useState("");

  async function onShare() {
    const target = typeof window !== "undefined" ? new URL(new URL(url).pathname, window.location.origin).toString() : url;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(target);
        setNotice("Domain link copied.");
        return;
      }
      setNotice(`Share link: ${target}`);
    } catch {
      setNotice(`Copy failed. Share link: ${target}`);
    }
  }

  return (
    <div className="stack-sm">
      <button type="button" className="primary" onClick={onShare} aria-label={`Share ${label} Domain`}>Share</button>
      <p className="muted" role="status" aria-live="polite">{notice}</p>
    </div>
  );
}
