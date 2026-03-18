import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useAuth } from "./AuthContext";

interface Task {
  id: number;
  name: string;
  budget_secs: number;
  elapsed_secs: number;
  running: boolean;
}
interface IdleEvent {
  idle_duration_secs: number;
  task_id: number;
  task_name: string;
}
interface ActivityStats {
  active_secs: number;
  idle_secs: number;
  total_secs: number;
  activity_percent: number;
}

const EIGHT_HOURS = 8 * 60 * 60;

function formatHms(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
}

function formatIdleDuration(secs: number): string {
  const mins = Math.floor(secs / 60);
  if (mins < 1) return `${secs} seconds`;
  if (mins === 1) return "1 minute";
  const h = Math.floor(mins / 60);
  const remainMins = mins % 60;
  if (h > 0) return `${h}h ${remainMins}m`;
  return `${mins} minutes`;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(value, 100));
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function Ring({
  value,
  size,
  innerClassName,
  children,
}: {
  value: number;
  size: number | string;
  innerClassName: string;
  children: React.ReactNode;
}) {
  const degrees = clampPercent(value) * 3.6;
  return (
    <div
      className="relative flex items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(#8f3dff 0deg ${degrees}deg, rgba(255,255,255,0.08) ${degrees}deg 360deg)`,
      }}
    >
      <div
        className={`absolute rounded-full ${innerClassName}`}
        style={{ inset: typeof size === "number" ? size * 0.08 : "8%" }}
      />
      <div className="relative">{children}</div>
    </div>
  );
}

async function runRefresh(setTasks: React.Dispatch<React.SetStateAction<Task[]>>) {
  try {
    const result = await invoke<Task[]>("refresh_tasks");
    setTasks(result);
  } catch {
    // API may be unreachable
  }
}

function App() {
  const { user, logout } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [taskSearch, setTaskSearch] = useState("");
  const [idleEvent, setIdleEvent] = useState<IdleEvent | null>(null);
  const [quitConfirmOpen, setQuitConfirmOpen] = useState(false);
  const [quitHasRunning, setQuitHasRunning] = useState(false);
  const [quitError, setQuitError] = useState<string | null>(null);
  const [activity, setActivity] = useState<ActivityStats>({
    active_secs: 0,
    idle_secs: 0,
    total_secs: 0,
    activity_percent: 100,
  });

  const refreshTasks = useCallback(async () => {
    await runRefresh(setTasks);
  }, []);

  useEffect(() => {
    refreshTasks();
  }, [refreshTasks]);

  useEffect(() => {
    const id = setInterval(() => {
      refreshTasks();
    }, 5000);
    return () => clearInterval(id);
  }, [refreshTasks]);

  useEffect(() => {
    const id = setInterval(() => {
      setTasks((prev) =>
        prev.map((t) =>
          t.running ? { ...t, elapsed_secs: t.elapsed_secs + 1 } : t,
        ),
      );
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const unlisten1 = listen<IdleEvent>("idle-detected", (event) => {
      setIdleEvent(event.payload);
      refreshTasks();
    });
    const unlisten2 = listen("timer-stopped", () => {
      refreshTasks();
    });
    const unlisten3 = listen<ActivityStats>("activity-update", (event) => {
      setActivity(event.payload);
    });
    const unlisten4 = listen<boolean>("request-quit-confirm", (event) => {
      setQuitError(null);
      setQuitHasRunning(!!event.payload);
      setQuitConfirmOpen(true);
    });
    return () => {
      unlisten1.then((fn) => fn());
      unlisten2.then((fn) => fn());
      unlisten3.then((fn) => fn());
      unlisten4.then((fn) => fn());
    };
  }, [refreshTasks]);

  const toggleTimer = async (taskId: number) => {
    const task = tasks.find((t) => t.id === taskId);
    try {
      const result = task?.running
        ? await invoke<Task[]>("stop_timer")
        : await invoke<Task[]>("start_timer", { taskId });
      setTasks(result);
    } catch {
      await refreshTasks();
    }
    setSelectedTaskId(taskId);
  };

  const handleAddIdleTime = async () => {
    if (!idleEvent) return;
    const result = await invoke<Task[]>("add_idle_time", {
      taskId: idleEvent.task_id,
      durationSecs: idleEvent.idle_duration_secs,
    });
    setTasks(result);
    setIdleEvent(null);
  };

  const handleDiscardIdleTime = async () => {
    if (!idleEvent) return;
    const result = await invoke<Task[]>("discard_idle_time", {
      taskId: idleEvent.task_id,
    });
    setTasks(result);
    setIdleEvent(null);
  };

  const handleConfirmQuit = async () => {
    setQuitError(null);
    if (quitHasRunning) {
      try {
        await invoke<Task[]>("stop_timer");
      } catch {
        setQuitError("Failed to stop the running timer. Please try again.");
        return;
      }
    }
    await invoke("quit_app");
  };

  const filteredTasks = tasks.filter((t) =>
    t.name.toLowerCase().includes(taskSearch.toLowerCase()),
  );
  const runningTask = tasks.find((t) => t.running) ?? null;
  const selectedTask =
    tasks.find((t) => t.id === selectedTaskId) ??
    filteredTasks.find((t) => t.running) ??
    filteredTasks[0] ??
    null;
  const totalDaySeconds = tasks.reduce((sum, t) => sum + t.elapsed_secs, 0);
  const totalGoalPercent = clampPercent((totalDaySeconds / EIGHT_HOURS) * 100);
  const activityPercent = clampPercent(activity.activity_percent);
  const breakdownTasks = tasks.filter((t) => t.elapsed_secs > 0);
  const selectedTaskProgress = selectedTask
    ? clampPercent(
        (selectedTask.elapsed_secs / Math.max(selectedTask.budget_secs, 1)) *
          100,
      )
    : 0;
  const palette = [
    "bg-[#9d49ff]",
    "bg-[#6ec7ff]",
    "bg-[#c5cbd6]",
    "bg-[#6df0c2]",
  ];

  return (
    <div className="min-h-screen bg-[#111113] text-[#f4ede4] select-none">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(123,31,162,0.32),_transparent_32%),radial-gradient(circle_at_bottom_right,_rgba(94,53,177,0.18),_transparent_26%),linear-gradient(180deg,_#17141d_0%,_#111113_54%,_#0d0c11_100%)]" />
      <div className="no-scrollbar relative z-10 h-screen overflow-y-auto p-3 sm:p-4">
        <div className="mx-auto flex max-w-[92rem] flex-col gap-4 xl:h-[calc(100vh-1.5rem)] xl:flex-row">
          <aside className="flex w-full shrink-0 flex-col gap-4 xl:w-[320px]">
            <div className="rounded-[24px] border border-white/10 bg-white/8 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl">
              {user && (
                <div className="flex items-center gap-3">
                  {user.picture ? (
                    <img
                      src={user.picture}
                      alt={user.name || "User"}
                      className="h-12 w-12 rounded-2xl border border-white/15 object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#bf7cff] to-[#6b2ecf] text-sm font-semibold text-white">
                      {getInitials(user.name || user.email)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold text-white">
                      {user.name || user.email}
                    </div>
                    <div className="truncate text-sm text-[#b7adcb]">
                      {user.email}
                    </div>
                  </div>
                  <button
                    onClick={logout}
                    className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/6 text-[#d8cfee] transition hover:bg-white/12 hover:text-white"
                    title="Logout"
                  >
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M17 16l4-4m0 0l-4-4m4 4H9m8 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h8a3 3 0 013 3v1"
                      />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-[28px] border border-white/10 bg-white/6 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.38)] backdrop-blur-xl">
              <div className="text-[15px] font-medium text-[#f2eadc]">
                Total Run Time Today
              </div>
              <div className="mt-5 flex justify-center">
                <Ring
                  value={totalGoalPercent}
                  size="clamp(12rem, 32vw, 14rem)"
                  innerClassName="bg-[#18161f] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]"
                >
                  <div className="mx-auto flex w-[68%] flex-col items-center text-center">
                    <div className="max-w-full truncate text-[10px] uppercase tracking-[0.24em] text-[#8f85a4]">
                      {runningTask ? "running" : "Today"}
                    </div>
                    <div
                      className="mt-2 max-w-full truncate text-sm font-semibold text-[#d8c7f7]"
                      title={runningTask?.name ?? "No active task"}
                    >
                      {runningTask?.name ?? "No Active Task"}
                    </div>
                    <div className="mt-2 font-mono text-[clamp(1.1rem,3vw,1.375rem)] font-semibold tracking-[0.08em] text-[#f8efda]">
                      {formatHms(totalDaySeconds)}
                    </div>
                  </div>
                </Ring>
              </div>
              <div className="mt-4 text-center text-sm text-[#c8bddb]">
                {formatHms(totalDaySeconds)} / {formatHms(EIGHT_HOURS)} Goal
              </div>

              <div className="mt-6">
                <div className="text-[15px] font-semibold text-[#f2eadc]">
                  Task Breakdown
                </div>
                <div className="mt-4 space-y-3">
                  {breakdownTasks.length > 0 ? (
                    breakdownTasks.map((task, index) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-3 w-3 rounded-full ${palette[index % palette.length]}`}
                          />
                          <span
                            className={`truncate ${task.running ? "font-semibold text-[#d993ff]" : "text-[#d7d0e2]"}`}
                          >
                            {task.name}
                          </span>
                        </div>
                        <span className="font-mono text-[#f4efe6]">
                          {formatHms(task.elapsed_secs)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm text-[#9e96af]">
                      No time tracked yet
                    </div>
                  )}
                </div>
              </div>

              {selectedTask && (
                <div className="mt-6 rounded-[22px] border border-white/8 bg-[#14121a] p-4">
                  <div className="truncate text-[16px] font-semibold text-[#f4ede4]">
                    {selectedTask.name}
                  </div>
                  <div className="mt-1 text-sm text-[#b4a9c7]">
                    Elapsed {formatHms(selectedTask.elapsed_secs)} / Budget{" "}
                    {formatHms(selectedTask.budget_secs)}
                  </div>
                  <div className="mt-3 h-2 rounded-full bg-white/8">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#b8b8ff] via-[#9a73ff] to-[#6f3bff]"
                      style={{ width: `${selectedTaskProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </aside>

          <main className="flex min-w-0 flex-1 flex-col gap-4 xl:min-h-0">
            <section className="rounded-[28px] border border-white/10 bg-white/6 shadow-[0_28px_90px_rgba(0,0,0,0.42)] backdrop-blur-xl xl:min-h-0 xl:flex xl:flex-col">
              <div className="border-b border-white/8 p-4">
                <div className="flex items-center gap-3">
                  <div className="relative flex-1">
                    <svg
                      className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#9f96b2]"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z"
                      />
                    </svg>
                    <input
                      type="text"
                      placeholder="Search task"
                      value={taskSearch}
                      onChange={(e) => setTaskSearch(e.target.value)}
                      className="h-12 w-full rounded-2xl border border-white/10 bg-[#191722] pl-12 pr-4 text-[15px] text-[#f4ede4] outline-none placeholder:text-[#8f86a3] focus:border-[#9152ff] focus:ring-2 focus:ring-[#9152ff]/30"
                    />
                  </div>
                  <button
                    onClick={async () => {
                      await runRefresh(setTasks);
                    }}
                    className="flex h-12 shrink-0 items-center gap-2 rounded-2xl border border-white/10 bg-white/6 px-4 text-sm text-[#cbc2df] transition hover:bg-white/10 hover:text-white"
                    title="Refresh tasks from server"
                  >
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                </div>
              </div>

              <div className="no-scrollbar min-h-0 xl:flex-1 xl:overflow-y-auto">
                {filteredTasks.map((task) => {
                  const isActive = task.running;
                  const isSelected = selectedTaskId === task.id;
                  return (
                    <div
                      key={task.id}
                      onClick={() => setSelectedTaskId(task.id)}
                      className={`flex cursor-pointer items-center justify-between gap-3 border-b border-white/8 px-4 py-4 sm:px-6 sm:py-5 transition ${isActive ? "bg-[#5f1ca0] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_0_34px_rgba(145,82,255,0.28)]" : isSelected ? "bg-white/6" : "hover:bg-white/4"}`}
                    >
                      <div className="min-w-0 pr-4">
                        <div
                          className={`truncate text-base font-medium sm:text-[18px] ${isActive ? "text-white" : "text-[#f4ede4]"}`}
                        >
                          {task.name}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 sm:gap-4">
                        <div
                          className={`font-mono text-xs sm:text-[15px] ${isActive ? "text-[#efe0ff]" : "text-[#d3c8e5]"}`}
                        >
                          {formatHms(task.elapsed_secs)} /{" "}
                          {formatHms(task.budget_secs)}
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleTimer(task.id);
                          }}
                          className={`flex h-10 w-10 items-center justify-center rounded-full border transition sm:h-12 sm:w-12 ${isActive ? "border-white/10 bg-white/14 text-white hover:bg-white/22" : "border-white/8 bg-white/6 text-[#d4cadf] hover:bg-white/12 hover:text-white"}`}
                          title={isActive ? "Pause task" : "Start task"}
                        >
                          {isActive ? (
                            <svg
                              className="h-5 w-5"
                              fill="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <rect x="6" y="4" width="4" height="16" rx="1" />
                              <rect x="14" y="4" width="4" height="16" rx="1" />
                            </svg>
                          ) : (
                            <svg
                              className="h-5 w-5 translate-x-[1px]"
                              fill="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path d="M8 5v14l11-7z" />
                            </svg>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
              <div className="rounded-[28px] border border-white/10 bg-white/6 p-5 shadow-[0_28px_90px_rgba(0,0,0,0.42)] backdrop-blur-xl">
                <div className="text-2xl font-semibold text-[#f8efda] sm:text-[28px]">
                  {selectedTask?.name ?? "Select a task"}
                </div>
                {selectedTask && (
                  <div className="mt-3 text-sm text-[#c1b6d6] sm:text-base">
                    Elapsed {formatHms(selectedTask.elapsed_secs)} / Budget{" "}
                    {formatHms(selectedTask.budget_secs)}
                  </div>
                )}

                <div className="mt-8 text-[15px] font-semibold text-[#f4ede4]">
                  Today's Activity
                </div>
                <div className="mt-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
                  <div className="rounded-[22px] border border-[#9a59ff]/35 bg-[linear-gradient(180deg,rgba(116,45,170,0.32),rgba(67,29,106,0.22))] p-4 shadow-[0_0_24px_rgba(145,82,255,0.28)]">
                    <div className="text-xs uppercase tracking-[0.18em] text-[#ba9fff]">
                      Tracked
                    </div>
                    <div className="mt-3 font-mono text-base font-semibold text-[#f0ddff] sm:text-[18px]">
                      {formatHms(totalDaySeconds)}
                    </div>
                  </div>
                  <div className="rounded-[22px] border border-[#5be296]/35 bg-[linear-gradient(180deg,rgba(31,90,51,0.34),rgba(18,49,29,0.24))] p-4 shadow-[0_0_24px_rgba(91,226,150,0.18)]">
                    <div className="text-xs uppercase tracking-[0.18em] text-[#92efb8]">
                      Active
                    </div>
                    <div className="mt-3 font-mono text-base font-semibold text-[#d5ffe3] sm:text-[18px]">
                      {formatHms(activity.active_secs)}
                    </div>
                  </div>
                  <div className="rounded-[22px] border border-[#ff6b76]/35 bg-[linear-gradient(180deg,rgba(105,34,45,0.36),rgba(57,18,24,0.24))] p-4 shadow-[0_0_24px_rgba(255,107,118,0.18)]">
                    <div className="text-xs uppercase tracking-[0.18em] text-[#ff98a0]">
                      Idle
                    </div>
                    <div className="mt-3 font-mono text-base font-semibold text-[#ffd7db] sm:text-[18px]">
                      {formatHms(activity.idle_secs)}
                    </div>
                  </div>
                  <div className="rounded-[22px] border border-white/10 bg-[#15131c] p-4">
                    <div className="flex items-center justify-center">
                      <Ring
                        value={activityPercent}
                        size={80}
                        innerClassName="bg-[#201d28]"
                      >
                        <div className="font-mono text-sm text-[#f5eddb]">
                          {activityPercent.toFixed(1)}%
                        </div>
                      </Ring>
                    </div>
                    <div className="mt-3 text-center text-xs uppercase tracking-[0.18em] text-[#cbc2df]">
                      Activity
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-3 text-sm text-[#9e95b2] sm:flex-row sm:items-center sm:justify-between">
                  <span className="break-words">
                    Last updated on {new Date().toLocaleDateString("en-GB")},
                    {new Date().toLocaleTimeString("en-GB")}
                  </span>
                  <div className="flex items-center gap-3 self-start sm:self-auto">
                    <button
                      onClick={async () => {
                        await runRefresh(setTasks);
                      }}
                      className="flex items-center gap-2 rounded-full border border-white/10 bg-white/6 px-4 py-2 text-[#cbc2df] transition hover:bg-white/10 hover:text-white"
                      title="Refresh tasks from server"
                    >
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                        />
                      </svg>
                      Refresh
                    </button>
                    <span className="text-[#7f7891]">v.1.0.0</span>
                  </div>
                </div>
              </div>

              <div className="rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(64,84,44,0.35),rgba(17,33,19,0.62))] p-5 shadow-[0_28px_90px_rgba(0,0,0,0.42)] backdrop-blur-xl">
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Ring
                    value={activityPercent}
                    size="clamp(7rem, 22vw, 8.5rem)"
                    innerClassName="bg-[#20251f]"
                  >
                    <div className="font-mono text-xl text-[#f4ede4] sm:text-2xl">
                      {activityPercent.toFixed(1)}%
                    </div>
                  </Ring>
                  <div className="mt-5 text-3xl font-semibold text-[#8fffaf] sm:text-4xl">
                    {activityPercent.toFixed(1)}%
                  </div>
                  <div className="mt-1 text-sm uppercase tracking-[0.22em] text-[#c5d7c8]">
                    Activity
                  </div>
                </div>
              </div>
            </section>
          </main>
        </div>
      </div>

      {idleEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="w-full max-w-md rounded-[28px] border border-white/10 bg-[#17141d] p-6 text-[#f4ede4] shadow-[0_30px_120px_rgba(0,0,0,0.6)]">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-yellow-500/12 text-yellow-300">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-semibold">Welcome back</h2>
                <p className="text-sm text-[#9e95b2]">Idle time detected</p>
              </div>
            </div>
            <div className="mt-5 rounded-2xl border border-white/8 bg-white/4 p-4">
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-[#9e95b2]">Idle duration</span>
                <span className="font-mono text-lg text-[#ffd7a0]">
                  {formatIdleDuration(idleEvent.idle_duration_secs)}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-4">
                <span className="text-sm text-[#9e95b2]">Task was running</span>
                <span className="truncate text-sm font-semibold text-white">
                  {idleEvent.task_name}
                </span>
              </div>
            </div>
            <p className="mt-5 text-sm text-[#bdb4cf]">
              What would you like to do with the idle time?
            </p>
            <div className="mt-5 flex gap-3">
              <button
                onClick={handleAddIdleTime}
                className="flex-1 rounded-2xl bg-[#7f37ff] py-3 text-sm font-medium text-white transition hover:bg-[#8d4bff]"
              >
                Add to task
              </button>
              <button
                onClick={handleDiscardIdleTime}
                className="flex-1 rounded-2xl border border-white/10 bg-white/6 py-3 text-sm font-medium text-[#f4ede4] transition hover:bg-white/10"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {quitConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="w-full max-w-md rounded-[28px] border border-white/10 bg-[#17141d] p-6 text-[#f4ede4] shadow-[0_30px_120px_rgba(0,0,0,0.6)]">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/12 text-red-300">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4c-.77-1.33-2.69-1.33-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z"
                  />
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-semibold">Quit the app?</h2>
                <p className="text-sm text-[#9e95b2]">
                  {quitHasRunning
                    ? "A timer is running. Stopping it will sync time to the server."
                    : "Your data is up to date. You can quit safely."}
                </p>
              </div>
            </div>
            {quitError && (
              <div className="mt-4 rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {quitError}
              </div>
            )}
            <div className="mt-5 flex gap-3">
              <button
                onClick={() => setQuitConfirmOpen(false)}
                className="flex-1 rounded-2xl border border-white/10 bg-white/6 py-3 text-sm font-medium text-[#f4ede4] transition hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmQuit}
                className="flex-1 rounded-2xl bg-red-600 py-3 text-sm font-medium text-white transition hover:bg-red-500"
              >
                {quitHasRunning ? "Stop and Quit" : "Quit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
