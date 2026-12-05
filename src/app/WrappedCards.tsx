"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Period, WrappedStats } from "@/lib/codex";
import { ActivityGrid, HourBars, longestStreak } from "./ActivityGrid";

type AiRecap = { profile: { type: string; analysis: string }; letter: string; comments?: { tone: string | null; time: string | null; style?: string | null } } | null;
type Props = {
  stats: WrappedStats;
  period: Period;
  periodLabel: string;
  aiRecap: AiRecap;
  aiBusy: boolean;
  onRequestAi: () => void;
  onClose: () => void;
};

// Two glowing blobs per slide; the palette shifts as you move through the story.
const palettes: [string, string][] = [
  ["bg-violet-600", "bg-fuchsia-500"],
  ["bg-fuchsia-600", "bg-orange-400"],
  ["bg-emerald-500", "bg-violet-600"],
  ["bg-indigo-600", "bg-sky-400"],
  ["bg-rose-500", "bg-amber-400"],
  ["bg-cyan-500", "bg-violet-500"],
  ["bg-violet-500", "bg-pink-400"],
  ["bg-amber-300", "bg-fuchsia-500"],
  ["bg-violet-400", "bg-sky-300"],
];

function useCountUp(target: number, active: boolean, duration = 1400) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) { setValue(0); return; }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, active, duration]);
  return value;
}

function Count({ value, active }: { value: number; active: boolean }) {
  return <span className="tabular-nums">{useCountUp(value, active).toLocaleString()}</span>;
}

const Eyebrow = ({ children }: { children: ReactNode }) => <p className="text-base font-semibold tracking-[.04em] text-white/60 md:text-lg">{children}</p>;

function timeLabel(h: number) {
  const part = h < 6 ? "새벽" : h < 12 ? "오전" : h < 18 ? "오후" : h < 22 ? "저녁" : "밤";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { part, text: `${part} ${h < 6 || h >= 22 ? h : h12}시` };
}
const Hero = ({ children }: { children: ReactNode }) => <p className="mt-5 bg-gradient-to-b from-white to-violet-200 bg-clip-text text-[clamp(4.5rem,15vw,10rem)] font-black leading-none tracking-tight text-transparent">{children}</p>;
const Sub = ({ children }: { children: ReactNode }) => <p className="mt-7 text-xl leading-relaxed text-white/75 md:text-3xl">{children}</p>;

const toneQuips: Record<string, string> = {
  retry: "“다시”는 이제 당신의 시그니처.",
  fix: "완벽주의자의 냄새가 납니다.",
  broken: "Codex와 함께 버그를 넘고 또 넘었어요.",
  hurry: "Codex도 숨이 찼을 거예요.",
  why: "궁금한 건 못 참는 타입.",
  please: "간절함이 코드를 만들었습니다.",
  praise: "칭찬받은 Codex는 춤을 춥니다.",
  thanks: "Codex가 제일 좋아하는 사람 유형이에요.",
  sigh: "그 한숨, Codex도 들었어요.",
  laugh: "웃으면서 코딩하는 여유.",
  go: "말보다 실행. 쿨한 지휘관.",
  formal: "Codex에게도 예의 바른 사람.",
  casual: "Codex와는 이미 말 놓은 사이.",
};
function toneLine(tones: WrappedStats["tones"]): string {
  const top = tones?.[0];
  return top ? toneQuips[top.key] ?? "당신만의 말버릇이 있었어요." : "말수가 적은 편이었네요.";
}

export default function WrappedCards({ stats, period, periodLabel, aiRecap, aiBusy, onRequestAi, onClose }: Props) {
  const [index, setIndex] = useState(0);
  const nightPercent = Math.round(stats.nightRequests / Math.max(stats.requests, 1) * 100);
  const streak = longestStreak(stats.daily ?? {});
  const hour = stats.peakHour === null ? "—" : timeLabel(stats.peakHour).text;

  const slides: { key: string; render: (active: boolean) => ReactNode }[] = [
    { key: "intro", render: () => (
      <div className="text-center">
        <p className="text-sm font-semibold tracking-[.4em] text-violet-200">CODEX WRAPPED</p>
        <h2 className="mt-10 text-[clamp(3rem,9vw,6.5rem)] font-black leading-[1.05] tracking-tight">{periodLabel},<br /><span className="bg-gradient-to-r from-violet-200 via-fuchsia-200 to-amber-100 bg-clip-text text-transparent">당신과 Codex</span></h2>
        <p className="mt-14 animate-pulse text-lg text-white/55">탭해서 열어 보기 →</p>
      </div>
    ) },
    { key: "requests", render: a => (
      <div>
        <Eyebrow>{periodLabel} Codex에게 맡긴 일</Eyebrow>
        <Hero><Count value={stats.requests} active={a} /><span className="ml-3 text-[.35em] font-bold text-white/70">번</span></Hero>
        <Sub><b className="text-white">{stats.sessions.toLocaleString()}개</b>의 대화, <b className="text-white">{stats.activeDays.toLocaleString()}일</b> 동안 함께했어요.</Sub>
      </div>
    ) },
    { key: "grass", render: a => period === "year" ? (
      <div>
        <Eyebrow>당신의 Codex 잔디</Eyebrow>
        <h3 className="mt-4 text-4xl font-black md:text-6xl">{stats.activeDays}일 동안 심었어요</h3>
        <div className="mt-10 rounded-3xl border border-white/10 bg-black/25 p-5 backdrop-blur md:p-8"><ActivityGrid daily={stats.daily ?? {}} animate={a} /></div>
        <Sub>최장 <b className="text-white">{streak}일 연속</b>으로 Codex를 찾았어요.</Sub>
      </div>
    ) : (
      <div>
        <Eyebrow>오늘의 Codex 타임라인</Eyebrow>
        <h3 className="mt-4 text-4xl font-black md:text-6xl">{hour}에 제일 바빴어요</h3>
        <div className="mt-10 rounded-3xl border border-white/10 bg-black/25 p-5 backdrop-blur md:p-8"><HourBars hourly={stats.hourly ?? []} animate={a} /></div>
      </div>
    ) },
    { key: "busiest", render: a => (
      <div>
        <Eyebrow>{period === "today" ? "가장 몰아친 순간" : "Codex를 가장 많이 찾은 날"}</Eyebrow>
        <p className="mt-6 text-[clamp(3rem,10vw,7rem)] font-black leading-none tracking-tight">{period === "today" ? hour : stats.busiestDay.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, y, m, d) => `${Number(m)}월 ${Number(d)}일`)}</p>
        <Sub>{period === "today" ? "이 시간에만" : "그날 하루에만"} <b className="text-white"><Count value={period === "today" ? Math.max(0, ...(stats.hourly ?? [0])) : stats.busiestDayCount} active={a} />번</b> 불렀어요.</Sub>
      </div>
    ) },
    { key: "golden", render: a => {
      const w = stats.peakWindow;
      const from = w ? timeLabel(w.start) : null;
      const to = w ? (w.start + 3) % 24 : 0;
      const pct = w ? Math.round(w.count / Math.max(stats.requests, 1) * 100) : 0;
      return (
        <div>
          <Eyebrow>당신의 Codex 골든타임</Eyebrow>
          <p className="mt-5 bg-gradient-to-b from-white to-violet-200 bg-clip-text text-[clamp(3.5rem,11vw,8rem)] font-black leading-none tracking-tight text-transparent">{from ? `${from.text}–${to}시` : "—"}</p>
          <div className="mt-8 rounded-3xl border border-white/10 bg-black/25 p-5 backdrop-blur md:p-6"><HourBars hourly={stats.hourly ?? []} animate={a} /></div>
          <Sub>{aiRecap?.comments?.time ?? (w ? <>이 3시간에만 <b className="text-white"><Count value={w.count} active={a} />번</b>, 전체의 <b className="text-white">{pct}%</b>를 몰아서 했어요.</> : "시간 정보가 없어요.")}</Sub>
          {stats.nightRequests > 0 && <p className="mt-3 text-base text-white/45">참고로 새벽 0–5시에도 {stats.nightRequests.toLocaleString()}번 찾았어요 ({nightPercent}%).</p>}
        </div>
      );
    } },
    { key: "tone", render: a => {
      const words = stats.topWords ?? [];
      const useWords = words.length >= 3;
      const top = useWords ? words.slice(0, 3).map(w => ({ key: w.text, label: `“${w.text}”`, count: w.count })) : (stats.tones ?? []).slice(0, 3);
      const rest = useWords ? words.slice(3, 9) : [];
      return (
        <div>
          <Eyebrow>당신이 Codex에게 제일 많이 쓴 단어</Eyebrow>
          <div className="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
            {top.map((t, i) => (
              <div key={t.key} className={`rounded-[2rem] border p-6 backdrop-blur md:p-8 ${i === 0 ? "border-white/30 bg-white/[.16]" : "border-white/10 bg-white/[.07]"}`}>
                <p className="text-sm font-semibold text-white/55">{i + 1}위</p>
                <p className="mt-2 break-keep text-3xl font-black md:text-5xl">{t.label}</p>
                <p className="mt-5 text-5xl font-black text-violet-100 md:text-6xl"><Count value={t.count} active={a} /><span className="ml-1 text-xl font-semibold text-white/55">번</span></p>
              </div>
            ))}
            {!top.length && <p className="text-2xl text-white/60">특별한 말버릇 없이 담백했어요.</p>}
          </div>
          {rest.length > 0 && <div className="mt-6 flex flex-wrap gap-2">{rest.map(w => <span key={w.text} className="rounded-full bg-white/[.08] px-4 py-2 text-base text-white/75">{w.text} <small className="text-white/45">{w.count}</small></span>)}</div>}
          {aiRecap?.comments?.style ? <div className="mt-10 animate-[reveal_.7s_ease-out] rounded-3xl bg-black/25 p-6 backdrop-blur md:p-8"><p className="text-sm font-semibold text-pink-200">Codex가 본 당신의 말투</p><p className="mt-3 text-2xl font-bold leading-relaxed md:text-3xl">{aiRecap.comments.style}</p></div> : <p className={`mt-10 whitespace-pre-line text-3xl font-bold leading-snug md:text-5xl ${aiRecap?.comments?.tone ? "animate-[reveal_.7s_ease-out]" : ""}`}>{aiRecap?.comments?.tone ?? (useWords ? `“${words[0].text}”, 올해 당신의 입버릇.` : toneLine(stats.tones))}</p>}
          <p className="mt-5 text-sm text-white/40">그 단어가 들어간 요청 수예요. 긴 붙여넣기 글은 제외했어요.</p>
        </div>
      );
    } },
    { key: "phrases", render: () => {
      const literal = (stats.topUtterances ?? []).length >= 3;
      const items = literal ? stats.topUtterances : stats.phrases.slice(0, 5);
      return (
      <div>
        <Eyebrow>{literal ? "Codex에게 가장 많이 보낸 말 TOP 5" : "가장 많이 한 요청 TOP 5"}</Eyebrow>
        <ol className="mt-10 space-y-3">
          {items.map((p, i) => (
            <li key={p.text} className={`flex items-center gap-5 rounded-2xl px-5 py-4 ${i === 0 ? "bg-white text-black" : "bg-white/[.07]"}`}>
              <span className={`w-8 text-2xl font-black ${i === 0 ? "text-violet-600" : "text-white/40"}`}>{i + 1}</span>
              <span className="flex-1 text-2xl font-bold md:text-4xl">“{p.text}”</span>
              <span className={`text-lg md:text-xl ${i === 0 ? "text-black/60" : "text-white/55"}`}>{p.count.toLocaleString()}번</span>
            </li>
          ))}
          {!items.length && <li className="text-2xl text-white/60">반복한 말이 없어요. 늘 새로운 부탁!</li>}
        </ol>
      </div>
      );
    } },
    { key: "requests-vs-builds", render: () => (
      <div>
        <Eyebrow>무엇을 부탁했고, 무엇을 만들었을까요?</Eyebrow>
        <h3 className="mt-5 text-4xl font-black md:text-6xl">질문에서 결과물까지</h3>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-black/25 p-6"><p className="text-sm text-sky-200">주로 부탁한 일</p>{stats.workTypes.length ? <ul className="mt-4 space-y-2">{stats.workTypes.slice(0,5).map(x=><li key={x.name} className="flex justify-between gap-3 text-lg"><span>{x.name}</span><b>{x.count.toLocaleString()}</b></li>)}</ul> : <p className="mt-4 text-white/55">요청 주제를 분류할 정보가 부족해요.</p>}</div>
          <div className="rounded-3xl border border-white/10 bg-black/25 p-6"><p className="text-sm text-emerald-200">Codex가 실제로 바꾼 파일</p>{stats.buildTypes === null ? <p className="mt-4 leading-7 text-white/60">JSONL에는 파일 변경 정보가 없어요. 이 기기의 Codex 기록을 불러오면 종류별로 볼 수 있어요.</p> : stats.buildTypes.length ? <ul className="mt-4 space-y-2">{stats.buildTypes.slice(0,5).map(x=><li key={x.name} className="flex justify-between gap-3 text-lg"><span>{x.name}</span><b>{x.count}개</b></li>)}</ul> : <p className="mt-4 text-white/55">이 기간에 기록된 파일 변경이 없어요.</p>}</div>
        </div>
        <p className="mt-5 text-sm text-white/40">파일 이름과 내용은 공개하지 않고, 종류별 개수만 집계했어요.</p>
      </div>
    ) },
    { key: "type", render: () => (
      <div className="text-center">
        <Eyebrow>Codex가 본 당신은</Eyebrow>
        <h2 className={`mx-auto mt-10 max-w-4xl bg-gradient-to-r from-amber-100 via-fuchsia-200 to-violet-200 bg-clip-text text-[clamp(3rem,9vw,6.5rem)] font-black leading-[1.08] tracking-tight text-transparent ${aiRecap ? "animate-[reveal_.9s_ease-out]" : ""}`}>
          {aiRecap ? aiRecap.profile.type : aiBusy ? "두근두근…" : stats.usageType}
        </h2>
        {stats.speech && <div className="mt-8 flex flex-wrap justify-center gap-2 text-base">
          <span className="rounded-full bg-white/10 px-4 py-2">반말 {Math.round(stats.speech.casual / Math.max(stats.requests, 1) * 100)}%</span>
          <span className="rounded-full bg-white/10 px-4 py-2">존댓말 {Math.round(stats.speech.formal / Math.max(stats.requests, 1) * 100)}%</span>
          {stats.speech.swears > 0 && <span className="rounded-full bg-rose-400/20 px-4 py-2 text-rose-100">욕설 {stats.speech.swears.toLocaleString()}번 🤬</span>}
        </div>}
        <p className="mx-auto mt-10 max-w-2xl text-xl leading-9 text-white/75 md:text-2xl">
          {aiRecap ? aiRecap.profile.analysis : aiBusy ? "AI가 당신의 요청들을 읽고 있어요" : "AI 분석을 불러오지 못해 표현 집계로 분류했어요"}
        </p>
      </div>
    ) },
    { key: "letter", render: () => (
      <div className="mx-auto max-w-2xl rotate-[-1deg] rounded-[2rem] bg-[#fbf7ef] p-8 text-[#2a2238] shadow-2xl shadow-black/40 md:p-12">
        <p className="text-xs font-bold tracking-[.3em] text-violet-500">A NOTE FROM CODEX</p>
        <p className="mt-6 min-h-[8rem] whitespace-pre-wrap text-xl leading-[1.9] md:text-2xl">
          {aiRecap ? aiRecap.letter : aiBusy ? "편지를 쓰는 중이에요…" : "편지가 아직 도착하지 않았어요."}
        </p>
        <p className="mt-8 text-right text-lg font-semibold text-violet-600">— 당신의 Codex가</p>
        <button onClick={e => { e.stopPropagation(); onClose(); }} className="mt-8 w-full rounded-2xl bg-[#2a2238] px-6 py-4 font-semibold text-white">전체 결과 보기</button>
      </div>
    ) },
  ];
  const total = slides.length;
  const next = useCallback(() => setIndex(i => Math.min(total - 1, i + 1)), [total]);
  const prev = useCallback(() => setIndex(i => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); next(); }
      if (e.key === "ArrowLeft") prev();
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, onClose]);

  // Ask the AI a few cards early so the reveal is ready when we get there.
  const aiRequested = useRef(false);
  useEffect(() => {
    if (index >= 1 && !aiRecap && !aiBusy && !aiRequested.current) { aiRequested.current = true; onRequestAi(); }
  }, [index, aiRecap, aiBusy, onRequestAi]);

  const [blobA, blobB] = palettes[index % palettes.length];
  return (
    <div role="dialog" aria-modal="true" aria-label="Codex Wrapped 카드" className="fixed inset-0 z-50 flex select-none flex-col overflow-hidden bg-[#0b0912] text-white">
      <div aria-hidden className={`pointer-events-none absolute -left-40 -top-40 h-[38rem] w-[38rem] rounded-full ${blobA} opacity-50 blur-[120px] transition-colors duration-1000 animate-[float_12s_ease-in-out_infinite]`} />
      <div aria-hidden className={`pointer-events-none absolute -bottom-48 -right-40 h-[42rem] w-[42rem] rounded-full ${blobB} opacity-40 blur-[130px] transition-colors duration-1000 animate-[float_14s_ease-in-out_infinite_reverse]`} />
      <div aria-hidden className="noise pointer-events-none absolute inset-0 opacity-[.07]" />

      <div className="relative z-10 flex gap-1.5 px-5 pt-5">
        {slides.map((s, i) => <div key={s.key} className="h-1 flex-1 overflow-hidden rounded-full bg-white/20"><div className={`h-full rounded-full bg-white transition-all duration-500 ${i <= index ? "w-full" : "w-0"}`} /></div>)}
      </div>
      <div className="relative z-10 flex items-center justify-between px-5 pt-3 text-xs font-semibold tracking-[.2em] text-white/60">
        <span>CODEX WRAPPED · {periodLabel}</span>
        <button onClick={onClose} aria-label="닫기" className="rounded-full px-3 py-1 text-lg text-white/80 hover:bg-white/10">✕</button>
      </div>

      <div className="relative z-10 flex flex-1 items-center justify-center px-7 md:px-24">
        <button aria-label="이전 카드" onClick={prev} className="absolute inset-y-0 left-0 z-0 w-1/3 cursor-w-resize" />
        <button aria-label="다음 카드" onClick={next} className="absolute inset-y-0 right-0 z-0 w-2/3 cursor-e-resize" />
        <div key={index} className="pointer-events-none relative z-10 w-full max-w-5xl animate-[cardIn_.55s_cubic-bezier(.2,.8,.2,1)] [&_button]:pointer-events-auto">
          {slides[index].render(true)}
        </div>
      </div>
      <p className="relative z-10 pb-5 text-center text-xs text-white/35">{index + 1} / {total} · 탭 또는 → 로 넘기기</p>
    </div>
  );
}
