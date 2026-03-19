import { useId, type SVGProps } from "react";

type TimerMarkProps = SVGProps<SVGSVGElement> & {
  accent?: string;
};

export function TimerMark({
  accent = "#f97316",
  className,
  ...props
}: TimerMarkProps) {
  const id = useId();
  const shellId = `${id}-timer-shell`;
  const ringId = `${id}-timer-ring`;

  return (
    <svg
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id={shellId} x1="22" y1="16" x2="100" y2="108">
          <stop offset="0" stopColor="#0f172a" />
          <stop offset="1" stopColor="#1e293b" />
        </linearGradient>
        <linearGradient id={ringId} x1="64" y1="24" x2="64" y2="104">
          <stop offset="0" stopColor={accent} />
          <stop offset="1" stopColor="#facc15" />
        </linearGradient>
      </defs>
      <rect x="18" y="28" width="92" height="92" rx="34" fill={`url(#${shellId})`} />
      <circle cx="64" cy="74" r="28" stroke={`url(#${ringId})`} strokeWidth="10" />
      <path
        d="M64 74V58M64 74L76 82"
        stroke="white"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="46" y="12" width="36" height="16" rx="8" fill="#0f172a" />
      <path
        d="M39 22L29 12M89 22L99 12"
        stroke="#334155"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <circle cx="64" cy="74" r="4" fill="white" />
    </svg>
  );
}
