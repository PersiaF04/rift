"use client";

import { useState } from "react";

export function ShareButton({ url, label }: { url: string; label: string }) {
  const [notice, setNotice] = useState("");

  async function onShare() {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setNotice("Domain link copied.");
        return;
      }
      setNotice(`Share link: ${url}`);
    } catch {
      setNotice(`Copy failed. Share link: ${url}`);
    }
  }

  return (
    <div className="stack-sm">
      <button type="button" className="primary" onClick={onShare} aria-label={`Share ${label} Domain`}>Share</button>
      <p className="muted" role="status" aria-live="polite">{notice}</p>
    </div>
  );
}
