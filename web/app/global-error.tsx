"use client";

export default function GlobalError({ reset }: { reset: () => void }) {
  return <html lang="en"><body style={{ background: "#f2f7fb", color: "#181d23", fontFamily: "system-ui", margin: 0 }}>
    <main style={{ maxWidth: 440, margin: "20vh auto", padding: 28, background: "white", borderRadius: 32, textAlign: "center" }}>
      <h1>Let’s reconnect</h1><p>Reload NOOR to restore your session.</p>
      <button onClick={reset} style={{ background: "#0274a9", color: "white", border: 0, borderRadius: 24, padding: "14px 28px" }}>Try again</button>
    </main>
  </body></html>;
}
