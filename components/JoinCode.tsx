"use client";
import { useState } from "react";
import { parseInvite } from "@/lib/session";

// Join from the first page with a code or a pasted link.
export function JoinCode() {
  const [error, set] = useState("");
  return (
    <form
      className="join"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const code = parseInvite(
          String(new FormData(e.currentTarget).get("code")),
        );
        // Load the page as a shared link does, so both ways behave the same.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        if (code) location.href = "/call#" + code;
        else set("Check the code or link and try again.");
      }}
    >
      <div>
        <input
          className="field"
          name="code"
          aria-label="Call code or link"
          placeholder="Code or link"
          autoComplete="off"
          autoCapitalize="characters"
          enterKeyHint="go"
          aria-invalid={!!error}
          onChange={() => set("")}
        />
        <button className="btn alt">Join</button>
      </div>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
