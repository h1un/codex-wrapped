"use client";
import { useEffect, useRef, useState } from "react";
import { artifactCategory, fileChangesFromJsonl, pickStyleSamples, analyze, dropAutomated, isInPeriod, localDateKey, parseSessionJsonl, type Period, type WrappedStats } from "@/lib/codex";
import WrappedCards from "./WrappedCards";
import { ActivityGrid, HourBars, longestStreak } from "./ActivityGrid";

// Decorative grass for the landing preview before any data is loaded.
const previewDaily: Record<string, number> = (() => { const out: Record<string, number> = {}; for (let i = 0; i < 365; i++) { const d = new Date(2026, 0, 1 + i); const v = (i * 7919 + (i % 13) * 31) % 17; if (v > 6) out[`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`] = v - 6; } return out; })();
const publicSiteUrl = "https://codex-wrapped.vercel.app/";
const qrImageUrl = "/codex-wrapped-qr.png";

export default function Home() {
  const input = useRef<HTMLInputElement>(null);
  const [stats,setStats] = useState<WrappedStats|null>(null);
  const [importInfo,setImportInfo] = useState<{files:number;parsedRequests:number;period:string}|null>(null);
  const [sampleMessages,setSampleMessages] = useState<string[]>([]); const [styleSamples,setStyleSamples] = useState<string[]>([]);
  const [localHistoryAvailable,setLocalHistoryAvailable] = useState(false);
  const [busy,setBusy] = useState(false); const [error,setError] = useState("");
  const [aiRecap,setAiRecap] = useState<{profile:{type:string;analysis:string};letter:string;comments?:{tone:string|null;time:string|null;style?:string|null}}|null>(null); const [aiBusy,setAiBusy] = useState(false);
  const [showQr,setShowQr] = useState(false); const [shareUrl,setShareUrl] = useState(""); const [shareBusy,setShareBusy] = useState(false);
  const resultRef = useRef<HTMLElement>(null); const posterRef = useRef<HTMLDivElement>(null);
  const period = "year" as Period; const [progress,setProgress] = useState(""); const [showCards,setShowCards] = useState(false);
  const periodLabel = period==="today" ? "오늘 해커톤" : "2026년";
  useEffect(()=>{setLocalHistoryAvailable(["localhost","127.0.0.1"].includes(location.hostname));},[]);
  async function importFiles(list: FileList|null) {
    if(!list?.length) return;
    setBusy(true); setError("");
    try {
      // Codex compresses older sessions to .jsonl.zst, so read both.
      const files=Array.from(list).filter(f=>f.name.endsWith(".jsonl")||f.name.endsWith(".jsonl.zst"));
      if(!files.length) throw new Error("선택한 폴더에서 Codex 세션 파일(.jsonl, .jsonl.zst)을 찾지 못했어요.");
      const {decompress}=await import("@/lib/vendor/fzstd");
      const decoder=new TextDecoder();
      const collected:ReturnType<typeof parseSessionJsonl>=[];
      const changed:ReturnType<typeof fileChangesFromJsonl>=[];
      for(let i=0;i<files.length;i++){
        const f=files[i];
        if(i%25===0){setProgress(`${i.toLocaleString()} / ${files.length.toLocaleString()}개 읽는 중…`);await new Promise(r=>setTimeout(r,0));}
        try{
          const raw=f.name.endsWith(".zst")?decoder.decode(decompress(new Uint8Array(await f.arrayBuffer()))):await f.text();
          for(const m of parseSessionJsonl(raw,f.webkitRelativePath||f.name)) if(m.role==="user") collected.push(m);
          changed.push(...fileChangesFromJsonl(raw));
        }catch{/* skip unreadable files */}
      }
      setProgress("");
      const messages=dropAutomated(collected);
      const parsedRequests=messages.filter(m=>m.role==="user");
      const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
      const selected=messages.filter(m=>isInPeriod(m.timestamp,period,timeZone));
      if(!selected.length) throw new Error(period==="today"?"오늘 Codex에게 보낸 요청을 찾지 못했어요.":"2026년 메시지를 찾지 못했어요. Codex sessions 폴더를 선택했는지 확인해 주세요.");
      const users=selected.filter(m=>m.role==="user");
      const dates=users.map(m=>localDateKey(m.timestamp)).filter(Boolean).sort();
      setImportInfo({files:files.length,parsedRequests:parsedRequests.length,period:dates.length?`${dates[0]} ~ ${dates[dates.length-1]}`:"날짜 정보 없음"});
      setStyleSamples(pickStyleSamples(users.map(m=>m.text)));
      setSampleMessages(users.filter(m=>m.text).filter((_,i)=>i%Math.max(1,Math.floor(users.length/12))===0).slice(0,12).map(m=>m.text.slice(0,240)));
      const byCategory=new Map<string,Set<string>>();
      for(const c of changed){ if(c.timestamp&&!isInPeriod(c.timestamp,period,timeZone)) continue; const k=artifactCategory(c.path); if(!byCategory.has(k)) byCategory.set(k,new Set()); byCategory.get(k)!.add(c.path); }
      const analyzed=analyze(selected,new Set(users.map(m=>m.sessionId)).size,timeZone);
      analyzed.buildTypes=[...byCategory].map(([name,paths])=>({name,count:paths.size})).sort((a,b)=>b.count-a.count).slice(0,5);
      setStats(analyzed);setAiRecap(null);setShareUrl("");setShowCards(true);
    } catch(e) {setError(e instanceof Error?e.message:"파일을 읽지 못했어요.");} finally {setBusy(false); if(input.current)input.current.value="";}
  }
  async function importLocalHistory(){setBusy(true);setError("");try{const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone;const res=await fetch("/api/local-import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({timeZone,period}),cache:"no-store"});const data=await res.json();if(!res.ok)throw new Error(data.error||"Codex 기록을 읽지 못했어요.");const imported=data.stats as Omit<WrappedStats,"messages">;const samples=(data.sampleMessages as {text:string}[]).map(x=>x.text);setStats({...imported,messages:[]});setSampleMessages(samples);setStyleSamples(Array.isArray(data.styleSamples)?data.styleSamples:[]);setImportInfo({files:1,parsedRequests:imported.requests,period:String(data.period||"날짜 정보 없음")});setAiRecap(null);setShareUrl("");setShowCards(true);}catch(e){setError(e instanceof Error?e.message:"Codex 로컬 기록을 읽지 못했어요.");}finally{setBusy(false)}}
  async function createRecap(){if(!stats)return;setAiBusy(true);setError("");try{const res=await fetch("/api/letter",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({stats:{period,sessions:stats.sessions,requests:stats.requests,activeDays:stats.activeDays,nightRequests:stats.nightRequests,nightPercent:Math.round(stats.nightRequests/Math.max(stats.requests,1)*100),busiestDay:stats.busiestDay,phrases:stats.phrases,workTypes:stats.workTypes,buildTypes:stats.buildTypes,communication:stats.communication,usageType:stats.usageType,peakWindow:stats.peakWindow,hourly:stats.hourly,topUtterances:stats.topUtterances,topWords:stats.topWords,speech:stats.speech,tones:stats.tones.slice(0,5)},samples:sampleMessages,styleSamples})});const data=await res.json();if(!res.ok)throw new Error(data.error||"AI 분석을 만들지 못했어요.");setAiRecap(data);}catch(e){setError(e instanceof Error?e.message:"AI 분석 요청에 실패했어요.");}finally{setAiBusy(false)}}
  async function saveShare(){if(!stats)return;setShareBusy(true);setError("");try{const res=await fetch("/api/share",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({result:{year:2026,sessions:stats.sessions,requests:stats.requests,activeDays:stats.activeDays,nightRequests:stats.nightRequests,nightPercent:Math.round(stats.nightRequests/Math.max(stats.requests,1)*100),busiestDay:stats.busiestDay,phrases:stats.phrases,workTypes:stats.workTypes,buildTypes:stats.buildTypes,communication:stats.communication,developerType:aiRecap?.profile.type||stats.usageType,analysis:aiRecap?.profile.analysis||null,letter:aiRecap?.letter||null}})});const data=await res.json();if(!res.ok)throw new Error(data.error||"공유 링크를 만들지 못했어요.");const url=`${location.origin}/share/${data.id}`;setShareUrl(url);await navigator.clipboard.writeText(url);}catch(e){setError(e instanceof Error?e.message:"공유 링크 생성에 실패했어요.");}finally{setShareBusy(false)}}
  async function downloadPng(){if(!posterRef.current)return;try{const {toPng}=await import("html-to-image");
    // skipFonts: the web font comes from a cross-origin CDN, which html-to-image cannot read and throws on.
    const data=await toPng(posterRef.current,{pixelRatio:1,width:1080,height:1350,skipFonts:true,cacheBust:true,backgroundColor:"#0b0912"});
    const a=document.createElement("a");a.download="codex-wrapped-2026.png";a.href=data;a.click()}catch(e){console.error(e);setError("이미지를 만들지 못했어요. 브라우저에서 다시 시도해 주세요.")}}
  return <main className="grain min-h-screen px-6 py-8 md:px-16 md:py-12">
    <header className="mx-auto flex max-w-6xl items-center justify-between"><div className="text-xs font-bold tracking-[.24em] text-violet-200">CODEX <span className="text-white">WRAPPED</span></div><button onClick={()=>setShowQr(true)} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/80 hover:bg-white/10">📱 QR 크게 보기</button></header>{showQr&&<div role="dialog" aria-modal="true" onClick={()=>setShowQr(false)} className="fixed inset-0 z-[60] flex cursor-zoom-out flex-col items-center justify-center bg-[#0b0912]/95 p-8 backdrop-blur"><p className="text-sm font-semibold tracking-[.3em] text-violet-200">CODEX WRAPPED 2026</p><h2 className="mt-4 text-center text-4xl font-black md:text-6xl">내 Codex 연말정산 만들기</h2><div className="mt-10 rounded-[2rem] bg-white p-6 shadow-2xl shadow-violet-500/30"><img src={qrImageUrl} alt="Codex Wrapped QR 코드" className="block h-[min(60vh,520px)] w-[min(60vh,520px)] [image-rendering:pixelated]"/></div><p className="mt-8 text-3xl font-bold text-violet-100 md:text-4xl">{publicSiteUrl.replace(/^https?:\/\//,"").replace(/\/$/,"")}</p><p className="mt-3 text-white/55">노트북에서 열어야 Codex 기록을 불러올 수 있어요 · 화면을 누르면 닫혀요</p></div>}
    <section className="mx-auto grid max-w-6xl gap-14 py-20 md:grid-cols-[1.1fr_.9fr] md:py-28">
      <div className="flex flex-col justify-center"><p className="mb-5 text-sm font-semibold tracking-[.22em] text-violet-300">A YEAR IN PROMPTS &amp; BUILDS</p><h1 className="text-5xl font-semibold leading-[1.05] tracking-tight md:text-7xl">올해, 당신은<br/>Codex와 <span className="text-violet-300">무엇을</span><br/>만들었나요?</h1><p className="mt-7 max-w-lg text-base leading-7 text-white/60">내 컴퓨터의 Codex 세션 기록으로 2026년의 작업 습관을 돌아보세요. 원본 기록은 이 기기에서 읽고 분석합니다.</p>
      
      <div className="mt-9 flex flex-wrap gap-3"><button onClick={()=>input.current?.click()} disabled={busy} className="rounded-xl bg-violet-300 px-6 py-4 font-semibold text-[#171020] transition hover:bg-violet-200 disabled:opacity-60">{busy?(progress||"기록을 읽는 중…"):"sessions 폴더 선택하기"}</button>{localHistoryAvailable&&<button onClick={()=>void importLocalHistory()} disabled={busy} className="rounded-xl border border-white/20 px-5 py-4 text-sm hover:bg-white/10 disabled:opacity-50">{busy?"기록을 읽는 중…":"이 기기의 Codex 기록 불러오기 ↗"}</button>}<input ref={input} type="file" multiple hidden onChange={e=>void importFiles(e.target.files)} {...({webkitdirectory:"",directory:""} as React.InputHTMLAttributes<HTMLInputElement>)}/></div>
      <div className="mt-4 max-w-lg text-xs leading-5 text-white/45"><p>Codex 세션 폴더 위치</p><p className="mt-1">macOS · Linux <code className="text-white/70">~/.codex/sessions</code></p><p>Windows <code className="text-white/70">%USERPROFILE%\.codex\sessions</code></p><p className="mt-2">숨김 폴더 <code className="text-white/70">.codex</code>가 안 보이면 파일 선택 창에서 경로를 직접 입력하세요. Mac은 <b className="text-white/70">Cmd + Shift + .</b>로 숨김 항목을 표시할 수 있어요.</p><p className="mt-2">폴더 선택이 지원되지 않는 브라우저에서는 안의 <code className="text-white/70">.jsonl</code> 또는 <code className="text-white/70">.jsonl.zst</code> 파일을 직접 선택하세요. <code className="text-white/70">CODEX_HOME</code>을 따로 설정했다면 그 아래 <code className="text-white/70">sessions</code> 폴더를 선택하면 됩니다.</p></div>{error&&<p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}</div>
      <div className="relative flex min-h-[390px] items-center justify-center"><div className="absolute h-72 w-72 rounded-full bg-violet-500/20 blur-3xl"/>{!stats?<QrPanel/>:<div className="relative w-full max-w-md rotate-2 rounded-[2rem] border border-white/15 bg-[#191526]/90 p-7 shadow-2xl shadow-violet-950/40"><div className="flex justify-between text-xs tracking-widest text-white/45"><span>YOUR CODEX YEAR</span><span>2026</span></div><div className="my-12"><div className="text-sm text-violet-200">YOU SHOWED UP</div><div className="mt-2 text-6xl font-bold">{stats?stats.activeDays.toLocaleString():"—"}<span className="ml-3 text-lg font-normal text-white/50">days</span></div></div><div className="grid grid-cols-2 gap-3"><Mini label="SESSIONS" value={stats?.sessions.toLocaleString()??"—"}/><Mini label="YOUR PROMPTS" value={stats?.requests.toLocaleString()??"—"}/></div><div className="mt-6 rounded-xl bg-black/30 p-3">{stats&&period==="today"?<HourBars hourly={stats.hourly}/>:<ActivityGrid daily={stats?stats.daily:previewDaily}/>}</div><p className="mt-5 text-xs text-white/40">MADE WITH CURIOSITY ✳</p></div>}</div>
    </section>
    {stats&&<section ref={resultRef} className="mx-auto max-w-6xl pb-24" aria-live="polite">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-semibold tracking-[.2em] text-violet-300">YOUR {period==="today"?"HACKATHON":"2026"} WRAPPED</p><h2 className="mt-2 text-4xl font-black tracking-tight md:text-5xl">{periodLabel}, 당신과 Codex</h2></div>
        <div className="flex flex-wrap gap-2"><button onClick={()=>setShowCards(true)} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black hover:bg-violet-100">▶ 카드로 다시 보기</button><button onClick={()=>void downloadPng()} className="rounded-full border border-white/20 px-5 py-2.5 text-sm hover:bg-white/10">PNG 저장</button><button onClick={()=>void saveShare()} disabled={shareBusy} className="rounded-full border border-white/20 px-5 py-2.5 text-sm hover:bg-white/10 disabled:opacity-60">{shareBusy?"링크 생성 중…":"공유 링크"}</button></div>
      </div>
      <div className="grid gap-4 md:grid-cols-12">
        <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-violet-600 via-fuchsia-600 to-orange-400 p-8 md:col-span-7 md:p-10">
          <div aria-hidden className="noise pointer-events-none absolute inset-0 opacity-[.12]"/>
          <p className="relative text-sm font-semibold text-white/80">Codex가 본 당신은</p>
          <h3 className="relative mt-3 text-4xl font-black leading-tight tracking-tight md:text-6xl">{aiRecap?.profile.type??stats.usageType}</h3>
          <p className="relative mt-5 max-w-xl text-base leading-7 text-white/90 md:text-lg">{aiRecap?.profile.analysis??(aiBusy?"AI가 당신의 요청을 읽고 있어요…":"요청 표현을 세어 붙인 유형이에요. AI 분석을 받으면 더 정확한 별명과 근거가 나와요.")}</p>
          <div className="relative mt-6 flex flex-wrap gap-2 text-sm"><span className="rounded-full bg-black/20 px-3 py-1.5">반말 {pct(stats.speech.casual,stats.requests)}%</span><span className="rounded-full bg-black/20 px-3 py-1.5">존댓말 {pct(stats.speech.formal,stats.requests)}%</span>{stats.speech.swears>0&&<span className="rounded-full bg-black/30 px-3 py-1.5">욕설 {stats.speech.swears.toLocaleString()}번 🤬</span>}</div>
          {!aiRecap&&<button onClick={()=>void createRecap()} disabled={aiBusy} className="relative mt-7 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black disabled:opacity-60">{aiBusy?"분석 중…":"AI 유형 분석과 편지 받기"}</button>}
        </div>
        <div className="flex flex-col justify-between rounded-[2rem] border border-white/10 bg-white/[.04] p-8 md:col-span-5 md:p-10">
          <p className="text-sm font-semibold text-white/55">Codex에게 맡긴 일</p>
          <p className="mt-2 bg-gradient-to-b from-white to-violet-200 bg-clip-text text-7xl font-black tracking-tight text-transparent md:text-8xl">{stats.requests.toLocaleString()}<span className="ml-2 text-2xl font-bold text-white/60">번</span></p>
          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/10 pt-6 text-sm"><div><p className="text-white/45">대화</p><p className="mt-1 text-xl font-bold">{stats.sessions.toLocaleString()}</p></div><div><p className="text-white/45">활동일</p><p className="mt-1 text-xl font-bold">{stats.activeDays}일</p></div><div><p className="text-white/45">{period==="today"?"피크":"가장 바쁜 날"}</p><p className="mt-1 text-xl font-bold">{period==="today"?(stats.peakHour===null?"—":`${stats.peakHour}시`):stats.busiestDay.slice(5).replace("-","/")}</p></div></div>
        </div>
        <div className="rounded-[2rem] border border-white/10 bg-white/[.04] p-6 md:col-span-12 md:p-8">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-semibold text-emerald-300">{period==="today"?"오늘의 타임라인":"Codex 잔디"}</p><h3 className="mt-1 text-2xl font-bold">{period==="today"?"시간대별 사용":`${stats.activeDays}일 동안 심었어요`}</h3></div>{period==="year"&&<p className="text-sm text-white/55">최장 <b className="text-white">{longestStreak(stats.daily)}일</b> 연속</p>}</div>
          {period==="today"?<HourBars hourly={stats.hourly}/>:<ActivityGrid daily={stats.daily}/>}
        </div>
        {aiRecap?.comments?.style&&<div className="rounded-[2rem] border border-white/10 bg-gradient-to-br from-white/[.08] to-white/[.02] p-8 md:col-span-12 md:p-10"><p className="text-sm font-semibold text-pink-300">Codex가 본 당신의 말투</p><p className="mt-4 max-w-4xl text-2xl font-semibold leading-relaxed md:text-3xl">{aiRecap.comments.style}</p></div>}
        <div className="rounded-[2rem] border border-white/10 bg-white/[.04] p-6 md:col-span-4 md:p-8">
          <p className="text-sm font-semibold text-sky-300">골든타임</p>
          <p className="mt-2 text-4xl font-black">{stats.peakWindow?`${stats.peakWindow.start}시–${(stats.peakWindow.start+3)%24}시`:"—"}</p>
          <p className="mt-1 text-sm text-white/55">{stats.peakWindow?`이 3시간에 ${stats.peakWindow.count.toLocaleString()}번 · 전체의 ${pct(stats.peakWindow.count,stats.requests)}%`:""}</p>
          <div className="mt-6"><HourBars hourly={stats.hourly}/></div>
        </div>
        <RankCard className="md:col-span-4" title="제일 많이 쓴 단어" accent="text-fuchsia-300" items={stats.topWords.slice(0,5)} quote={false}/>
        <RankCard className="md:col-span-4" title="통째로 자주 보낸 말" accent="text-amber-300" items={stats.topUtterances.slice(0,5)} quote/>
        <div className="rounded-[2rem] border border-white/10 bg-white/[.04] p-6 md:col-span-6 md:p-8"><p className="text-sm font-semibold text-sky-300">주로 어떤 일을 부탁했나요?</p><h3 className="mt-2 text-2xl font-bold">내가 한 질문과 요청</h3>{stats.workTypes.length?<ul className="mt-5 space-y-3">{stats.workTypes.slice(0,5).map(x=><li key={x.name} className="flex justify-between gap-4 text-white/80"><span>{x.name}</span><b>{x.count.toLocaleString()}건</b></li>)}</ul>:<p className="mt-5 text-sm text-white/50">요청 주제 분류에 쓸 내용이 충분하지 않아요.</p>}<p className="mt-4 text-xs leading-5 text-white/35">직접 쓴 요청에서 구현·디버깅·설계·리뷰 등의 주제를 집계했어요. 하나의 요청이 여러 주제에 포함될 수 있습니다.</p></div>
        <div className="rounded-[2rem] border border-white/10 bg-white/[.04] p-6 md:col-span-6 md:p-8"><p className="text-sm font-semibold text-emerald-300">함께 만든 결과물</p><h3 className="mt-2 text-2xl font-bold">Codex가 실제로 바꾼 파일 종류</h3>{stats.buildTypes===null?<p className="mt-5 text-sm leading-6 text-white/55">선택한 JSONL 기록에는 파일 변경 정보가 없어 확인할 수 없어요. 이 기기의 Codex 기록을 불러오면 로컬에서 종류별로 집계합니다.</p>:stats.buildTypes.length?<ul className="mt-5 space-y-3">{stats.buildTypes.map(x=><li key={x.name} className="flex justify-between gap-4 text-white/80"><span>{x.name}</span><b>{x.count.toLocaleString()}개</b></li>)}</ul>:<p className="mt-5 text-sm text-white/50">이 기간의 파일 변경 기록을 찾지 못했어요.</p>}<p className="mt-4 text-xs leading-5 text-white/35">파일 이름·경로·내용은 보여주거나 저장하지 않고, 종류와 파일 수만 이 기기에서 계산해요.</p></div>
        {aiRecap&&<div className="rounded-[2rem] bg-[#fbf7ef] p-8 text-[#2a2238] md:col-span-12 md:p-12"><p className="text-xs font-bold tracking-[.3em] text-violet-500">A NOTE FROM CODEX</p><p className="mt-5 max-w-3xl whitespace-pre-wrap text-xl leading-[1.9]">{aiRecap.letter}</p><p className="mt-6 text-right font-semibold text-violet-600">— 당신의 Codex가</p></div>}
      </div>
      <p className="mt-6 text-xs leading-5 text-white/35">{importInfo?.period??"—"} · 직접 시작한 대화의 사용자 메시지만 분석했어요. AI 분석 시 통계와 짧은 샘플 12개만 OpenAI API로 전송되고, 공유 링크에는 대화 원문이 저장되지 않아요.</p>
      {shareUrl&&<p className="mt-3 break-all text-sm text-emerald-200">링크를 복사했습니다: {shareUrl}</p>}{error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
    </section>}
    {stats&&<div aria-hidden className="pointer-events-none fixed left-[-20000px] top-0"><SharePoster ref={posterRef} stats={stats} type={aiRecap?.profile.type??stats.usageType} style={aiRecap?.comments?.style??null}/></div>}
    {stats&&showCards&&<WrappedCards stats={stats} period={period} periodLabel={periodLabel} aiRecap={aiRecap} aiBusy={aiBusy} onRequestAi={()=>void createRecap()} onClose={()=>setShowCards(false)}/>}
    <footer className="mx-auto max-w-6xl border-t border-white/10 py-6 text-xs text-white/35">CODEX WRAPPED · Built for the way you build.</footer>
  </main>;
}
function Mini({label,value}:{label:string;value:string}){return <div className="rounded-xl bg-white/[.06] p-4"><p className="text-[10px] tracking-widest text-white/45">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></div>}
function Stat({label,value}:{label:string;value:string}){return <div className="rounded-2xl border border-white/10 bg-white/[.04] p-5"><p className="text-sm text-white/50">{label}</p><p className="mt-3 text-2xl font-semibold">{value}</p></div>}
function Tone({label,value}:{label:string;value:number}){return <div><p className="text-xs text-white/45">{label}</p><p className="mt-1 text-2xl font-semibold">{value.toLocaleString()}<span className="ml-1 text-xs font-normal text-white/40">회</span></p></div>}

function pct(n:number,total:number){return Math.round(n/Math.max(total,1)*100)}
function RankCard({title,accent,items,quote,className}:{title:string;accent:string;items:{text:string;count:number}[];quote:boolean;className?:string}){const max=Math.max(1,...items.map(i=>i.count));return <div className={`rounded-[2rem] border border-white/10 bg-white/[.04] p-6 md:p-8 ${className??""}`}><p className={`text-sm font-semibold ${accent}`}>{title}</p>{items.length?<ol className="mt-5 space-y-3">{items.map((x,i)=><li key={x.text}><div className="flex items-baseline justify-between gap-3"><span className={`truncate ${i===0?"text-2xl font-black":"text-lg font-semibold text-white/85"}`}>{quote?`“${x.text}”`:x.text}</span><span className="shrink-0 text-sm text-white/50">{x.count.toLocaleString()}번</span></div><div className="mt-1.5 h-1 rounded-full bg-white/10"><div className="h-full rounded-full bg-white/60" style={{width:`${x.count/max*100}%`}}/></div></li>)}</ol>:<p className="mt-5 text-sm text-white/45">반복된 말이 없어요.</p>}</div>}

function QrPanel(){const host=publicSiteUrl.replace(/^https?:\/\//,"").replace(/\/$/,"");return <div className="relative w-full max-w-md rounded-[2rem] border border-white/15 bg-[#191526]/90 p-8 text-center shadow-2xl shadow-violet-950/40"><p className="text-xs font-semibold tracking-[.3em] text-violet-200">SCAN TO JOIN</p><p className="mt-3 text-2xl font-black">지금 바로 내 Codex 연말정산</p><div className="mx-auto mt-6 w-fit rounded-3xl bg-white p-4 shadow-xl shadow-violet-500/20"><img src={qrImageUrl} alt="Codex Wrapped QR 코드" width={240} height={240} className="block h-60 w-60 [image-rendering:pixelated]"/></div><p className="mt-6 text-xl font-bold text-violet-100">{host}</p><p className="mt-2 text-sm text-white/50">노트북에서 열어 <code className="text-white/70">~/.codex/sessions</code> 폴더를 선택하세요</p></div>}

function SharePoster({ref,stats,type,style}:{ref:React.Ref<HTMLDivElement>;stats:WrappedStats;type:string;style:string|null}){
  const words=stats.topWords.slice(0,3);
  return <div ref={ref} style={{width:1080,height:1350,fontFamily:'"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo",sans-serif'}} className="relative overflow-hidden bg-[#0b0912] p-[72px] text-white">
    <div className="absolute -left-40 -top-40 h-[640px] w-[640px] rounded-full bg-violet-600 opacity-50 blur-[140px]"/>
    <div className="absolute -bottom-52 -right-40 h-[700px] w-[700px] rounded-full bg-fuchsia-500 opacity-40 blur-[150px]"/>
    <div className="relative flex h-full flex-col">
      <div className="flex items-center justify-between text-[22px] font-bold tracking-[.25em] text-violet-200"><span>CODEX WRAPPED</span><span>2026</span></div>
      <p className="mt-16 text-[30px] font-semibold text-white/70">Codex가 본 나는</p>
      <h1 className="mt-3 text-[84px] font-black leading-[1.05] tracking-tight">{type}</h1>
      {style&&<p className="mt-6 line-clamp-3 text-[28px] leading-[1.55] text-white/80">{style}</p>}
      <div className="mt-12 grid grid-cols-3 gap-5">
        {[["Codex에게 맡긴 일",`${stats.requests.toLocaleString()}번`],["함께한 날",`${stats.activeDays}일`],["골든타임",stats.peakWindow?`${stats.peakWindow.start}–${(stats.peakWindow.start+3)%24}시`:"—"]].map(([k,v])=><div key={k} className="rounded-[28px] bg-white/[.08] p-7"><p className="text-[20px] text-white/55">{k}</p><p className="mt-2 text-[44px] font-black">{v}</p></div>)}
      </div>
      <div className="mt-10 rounded-[28px] bg-black/30 p-7"><p className="mb-4 text-[20px] font-semibold text-emerald-300">Codex 잔디</p><ActivityGrid daily={stats.daily}/></div>
      {stats.topUtterances[0]&&<div className="mt-10"><p className="text-[20px] text-white/55">Codex에게 가장 많이 보낸 말</p><p className="mt-2 text-[56px] font-black leading-tight">“{stats.topUtterances[0].text}” <span className="text-[30px] font-bold text-white/55">{stats.topUtterances[0].count.toLocaleString()}번</span></p></div>}
      <div className="mt-auto flex items-end justify-between">
        <div><p className="text-[20px] text-white/55">제일 많이 쓴 단어</p><p className="mt-2 text-[40px] font-black">{words.length?words.map(w=>`“${w.text}”`).join("  "):"—"}</p></div>
        <p className="text-[20px] text-white/45">codex-wrapped.vercel.app</p>
      </div>
    </div>
  </div>
}
