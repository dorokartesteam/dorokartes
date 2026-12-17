"use client";

import { FormEvent, useState } from "react";
import TurnstileField from "@/components/security/TurnstileField";

export default function MerchantLoginForm() {
  const [state, setState] = useState<
    | { type: "idle" }
    | { type: "busy" }
    | { type: "success" }
    | { type: "error"; message: string }
  >({ type: "idle" });

  const [token, setToken] = useState("");
  const [challenge, setChallenge] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || state.type === "busy") return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim();

    setState({ type: "busy" });

    try {
    const response = await fetch("/api/merchant/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, turnstileToken: token }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      setState({
        type: "error",
        message: data?.error || "Δεν ήταν δυνατή η αποστολή του link.",
      });
      return;
    }

    setState({ type: "success" });
    } catch {
      setState({ type: "error", message: "Η σύνδεση απέτυχε. Δοκίμασε ξανά." });
    } finally {
      setToken("");
      setChallenge(n => n + 1);
    }
  }

  if (state.type === "success") {
    return (
      <div className="dkm-auth-success">
        <b>Έλεγξε το email σου.</b>
        <span>
          Αν υπάρχει ενεργός merchant λογαριασμός για αυτό το email, το link
          σύνδεσης έχει σταλεί.
        </span>
      </div>
    );
  }

  return (
    <form className="dkm-auth-form" onSubmit={submit}>
      <label>
        <span>Επαγγελματικό email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="name@company.gr"
        />
      </label>

      {state.type === "error" ? (
        <div className="dkm-alert error">{state.message}</div>
      ) : null}

      <TurnstileField key={challenge} action="merchant_login" onToken={setToken} />
      <button disabled={state.type === "busy" || !token}>
        {state.type === "busy" ? "Αποστολή..." : "Στείλε link σύνδεσης →"}
      </button>
    </form>
  );
}
