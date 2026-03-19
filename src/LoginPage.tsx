import { useState } from "react";
import { useAuth } from "./AuthContext";
import { TimerMark } from "./brand";

export default function LoginPage() {
  const { loginViaBrowser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await loginViaBrowser();
    } catch (e) {
      setError(typeof e === "string" ? e : "Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f7f2ea] px-6 py-10 text-slate-900">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(249,115,22,0.12),_transparent_26%),radial-gradient(circle_at_bottom,_rgba(20,184,166,0.1),_transparent_28%),linear-gradient(180deg,_#faf7f2_0%,_#f4eee6_100%)]" />
      <div className="pointer-events-none absolute left-1/2 top-16 h-56 w-56 -translate-x-1/2 rounded-full bg-[#fb923c]/12 blur-3xl" />

      <div className="relative w-full max-w-md rounded-[32px] border border-white/80 bg-white/86 p-8 shadow-[0_24px_80px_rgba(15,23,42,0.10)] backdrop-blur-xl sm:p-10">
        <div className="mx-auto flex w-fit items-center gap-4 rounded-full bg-[#fff7ed] px-4 py-3 ring-1 ring-[#fed7aa]">
          <div className="rounded-2xl bg-slate-950 p-2.5 shadow-sm">
            <TimerMark className="h-10 w-10" />
          </div>
        </div>

        <div className="mt-10 text-center">
          <h1 className="text-4xl font-semibold tracking-[-0.05em] text-slate-950">
            Timez
          </h1>
          <p className="mx-auto mt-4 max-w-sm text-sm leading-6 text-slate-500">
            Sign in with Google to sync your tasks and continue from where you
            left off.
          </p>
        </div>

        <button
          onClick={handleLogin}
          disabled={loading}
          className="mt-10 flex w-full items-center justify-center gap-3 rounded-[20px] border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-800 shadow-[0_12px_30px_rgba(15,23,42,0.06)] transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_18px_36px_rgba(15,23,42,0.10)] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24">
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              fill="#EA4335"
            />
          </svg>
          <span>
            {loading ? "Waiting for browser..." : "Continue with Google"}
          </span>
        </button>

        <p className="mt-4 text-center text-xs uppercase tracking-[0.22em] text-slate-400">
          Secure browser sign-in
        </p>

        {loading && (
          <p className="mt-6 text-center text-sm text-slate-500">
            Complete the sign-in in your browser, then return here.
          </p>
        )}

        {error && (
          <p className="mt-6 rounded-[20px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
