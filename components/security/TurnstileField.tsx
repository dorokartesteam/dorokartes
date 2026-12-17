"use client";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type Api = { render: (node: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void };
function api() { return (window as unknown as { turnstile?: Api }).turnstile; }
export default function TurnstileField({ action, onToken }: { action: string; onToken: (token: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  useEffect(() => {
    const instance = api();
    if (!ready || !instance || !host.current || !sitekey) return;
    let id: string | undefined;
    try {
      id = instance.render(host.current, {
        sitekey, action, theme: "auto", size: "flexible", appearance: "interaction-only",
        "response-field": false,
        callback: (token: string) => { setFailed(false); onToken(token); },
        "expired-callback": () => onToken(""),
        "timeout-callback": () => onToken(""),
        "error-callback": () => { onToken(""); setFailed(true); },
      });
    } catch { setFailed(true); onToken(""); }
    return () => { if (id !== undefined) instance.remove(id); };
  }, [ready, sitekey, action, onToken]);
  return <div>
    <Script id="dk-turnstile" src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={() => setReady(true)} onError={() => setFailed(true)} />
    <div ref={host} />
    {(!sitekey || failed) && <p role="alert">Ο έλεγχος ασφαλείας δεν φορτώθηκε. Ανανέωσε τη σελίδα.</p>}
  </div>;
}
