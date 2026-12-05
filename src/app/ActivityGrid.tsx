"use client";

const levels = ["bg-white/[.07]", "bg-violet-900", "bg-violet-700", "bg-violet-500", "bg-violet-300"];
const monthNames = ["1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월"];
const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function levelOf(count: number, max: number) {
  if (!count) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / Math.max(max, 1)) * 4)));
}

export function longestStreak(daily: Record<string, number>, year = 2026): number {
  let best = 0, run = 0;
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
    if (daily[keyOf(d)]) { run++; best = Math.max(best, run); } else run = 0;
  }
  return best;
}

/** GitHub-style contribution grid for one calendar year (weeks as columns, Sunday on top). */
export function ActivityGrid({ daily, year = 2026, animate = false }: { daily: Record<string, number>; year?: number; animate?: boolean }) {
  const first = new Date(year, 0, 1);
  const start = new Date(year, 0, 1 - first.getDay());
  const max = Math.max(0, ...Object.values(daily));
  const cells: { key: string; inYear: boolean; count: number; date: Date }[] = [];
  for (let i = 0; i < 53 * 7; i++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = keyOf(date);
    cells.push({ key, inYear: date.getFullYear() === year, count: daily[key] ?? 0, date });
  }
  const monthStarts = monthNames.map((label, m) => {
    const d = new Date(year, m, 1);
    const week = Math.floor((d.getTime() - start.getTime()) / (7 * 86400000));
    return { label, week };
  });
  return (
    <div className="w-full">
      <div className="relative mb-2 h-4 text-[10px] text-white/45 md:text-xs">
        {monthStarts.map(m => <span key={m.label} className="absolute" style={{ left: `${(m.week / 53) * 100}%` }}>{m.label}</span>)}
      </div>
      <div className="grid gap-[3px]" style={{ gridTemplateRows: "repeat(7, minmax(0, 1fr))", gridTemplateColumns: "repeat(53, minmax(0, 1fr))", gridAutoFlow: "column" }}>
        {cells.map((c, i) => (
          <div
            key={c.key}
            title={c.inYear ? `${c.key} · ${c.count}번` : undefined}
            className={`aspect-square w-full rounded-[3px] ${c.inYear ? levels[levelOf(c.count, max)] : "opacity-0"} ${animate && c.inYear ? "animate-[cellIn_.4s_ease-out_both]" : ""}`}
            style={animate ? { animationDelay: `${Math.floor(i / 7) * 18}ms` } : undefined}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-[10px] text-white/45 md:text-xs">
        <span className="mr-1">적음</span>
        {levels.map(l => <span key={l} className={`h-3 w-3 rounded-[3px] ${l}`} />)}
        <span className="ml-1">많음</span>
      </div>
    </div>
  );
}

/** 24-hour activity bars, used for the "today" recap. */
export function HourBars({ hourly, animate = false }: { hourly: number[]; animate?: boolean }) {
  const max = Math.max(1, ...hourly);
  return (
    <div className="w-full">
      <div className="flex h-40 items-end gap-[3px] md:h-56">
        {hourly.map((n, h) => (
          <div key={h} className="flex h-full flex-1 flex-col justify-end" title={`${pad(h)}시 · ${n}번`}>
            <div
              className={`w-full rounded-t-[4px] ${n ? "bg-gradient-to-t from-violet-600 to-fuchsia-300" : "bg-white/[.07]"} ${animate ? "origin-bottom animate-[barIn_.6s_ease-out_both]" : ""}`}
              style={{ height: `${n ? Math.max(6, (n / max) * 100) : 3}%`, animationDelay: animate ? `${h * 30}ms` : undefined }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-white/45 md:text-xs"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
    </div>
  );
}
