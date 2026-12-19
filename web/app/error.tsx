"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="page" style={{ display: "grid", minHeight: "65vh", alignContent: "center", textAlign: "center" }}>
      <div className="blob stack">
        <h1>Let’s reconnect</h1>
        <p className="sub">Something interrupted your session. Try again to return to NOOR.</p>
        <button className="btn btn-primary" onClick={reset}>Try again</button>
        <a className="btn btn-secondary" href="/home/">Go to home</a>
      </div>
    </main>
  );
}
