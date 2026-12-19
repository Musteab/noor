"use client";

type LogoProps = {
  height?: number;
  hop?: "none" | "once" | "loop";
  title?: string;
};

export function NoorLogo({ height = 24, hop = "once", title = "NOOR" }: LogoProps) {
  return (
    <svg
      className={`noor-logo hop-${hop}`}
      viewBox="0 0 200 56"
      width={height * 200 / 56}
      height={height}
      role="img"
      aria-label={title}
      style={{ overflow: "visible", display: "block" }}
    >
      <ellipse className="noor-o-shadow" cx="74" cy="54" rx="16" ry="1.5" fill="var(--logo-blue, #0274A9)" opacity="0" />
      <g fill="none" stroke="var(--logo-ink, #181D23)" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 45V11L38 45V11" />
        <circle className="noor-o" cx="74" cy="28" r="17.5" stroke="var(--logo-blue, #0274A9)" />
        <circle cx="126" cy="28" r="17.5" />
        <path d="M161.5 45V11H180C196 11 196 32 180 32H161.5M178 32L192 45" />
      </g>
    </svg>
  );
}
