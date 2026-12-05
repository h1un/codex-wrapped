export type NormalizedMessage = { role: "user" | "assistant"; text: string; timestamp: string; sessionId: string };
export type CommunicationStats = { compliments: number; revisions: number; urgency: number; problems: number };
export type Period = "year" | "today";
export type WrappedStats = { sessions: number; requests: number; activeDays: number; nightRequests: number; busiestDay: string; busiestDayCount: number; peakHour: number | null; daily: Record<string, number>; hourly: number[]; peakWindow: { start: number; count: number } | null; topUtterances: { text: string; count: number }[]; topWords: { text: string; count: number }[]; tones: { key: string; label: string; count: number }[]; speech: { casual: number; formal: number; swears: number }; phrases: { text: string; count: number }[]; workTypes: { name: string; count: number }[]; buildTypes: { name: string; count: number }[] | null; communication: CommunicationStats; usageType: string; messages: NormalizedMessage[] };

type JsonRecord = { type?: unknown; timestamp?: unknown; payload?: unknown };
const asRecord = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const defaultTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function dateParts(timestamp: string, timeZone = defaultTimeZone()) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(date);
    const get = (type: string) => parts.find(part => part.type === type)?.value ?? "00";
    return { year: Number(get("year")), month: get("month"), day: get("day"), hour: Number(get("hour")) };
  } catch { return dateParts(timestamp, "UTC"); }
}
export function localDateKey(timestamp: string, timeZone?: string): string {
  const p = dateParts(timestamp, timeZone);
  return p ? `${p.year}-${p.month}-${p.day}` : "";
}
export function isYear(timestamp: string, year: number, timeZone?: string): boolean {
  return dateParts(timestamp, timeZone)?.year === year;
}
export function isInPeriod(timestamp: string, period: Period, timeZone?: string, now = new Date()): boolean {
  if (period === "year") return isYear(timestamp, 2026, timeZone);
  const key = localDateKey(timestamp, timeZone);
  return Boolean(key) && key === localDateKey(now.toISOString(), timeZone);
}

// Codex injects environment/instruction blocks as "user" messages; they are not things the person typed.
const injectedPrefixes = ["<environment_context", "<user_instructions", "<instructions", "<permissions", "<turn_aborted", "<user_shell_command", "# agents.md", "<subagent_notification"];
// Codex also opens background threads (health checks, sub-agents) whose "user" message was written by Codex itself.
// They show up as many one-message threads with the exact same text, or as known probe prompts.
const probePatterns = [/^what is \d+\s*[+*x-]\s*\d+\s*\??$/i, /^(say )?(hi|hello|ping|test)[.!]?$/i];
export function dropAutomated(messages: NormalizedMessage[]): NormalizedMessage[] {
  const userBySession = new Map<string, NormalizedMessage[]>();
  for (const m of messages) if (m.role === "user") userBySession.set(m.sessionId, [...(userBySession.get(m.sessionId) ?? []), m]);
  const singleThreadTexts = new Map<string, number>();
  for (const list of userBySession.values()) if (list.length === 1) { const t = list[0].text.trim(); singleThreadTexts.set(t, (singleThreadTexts.get(t) ?? 0) + 1); }
  const automatedSessions = new Set<string>();
  for (const [session, list] of userBySession) {
    const first = list[0]?.text.trim() ?? "";
    if (list.length === 1 && (singleThreadTexts.get(first) ?? 0) >= 3) automatedSessions.add(session);
    if (list.every(m => probePatterns.some(p => p.test(m.text.trim())))) automatedSessions.add(session);
  }
  return messages.filter(m => !automatedSessions.has(m.sessionId) && !(m.role === "user" && probePatterns.some(p => p.test(m.text.trim()))));
}

export function isInjectedContext(text: string): boolean {
  const head = text.trimStart().slice(0, 40).toLowerCase();
  return injectedPrefixes.some(prefix => head.startsWith(prefix));
}

/**
 * Returns only what the person actually typed. Codex wraps user messages with IDE context,
 * in-app browser state, voice transcripts, etc.; strip those and keep the real request.
 */
/** Up to 60 short messages spread across the period, for the AI's free-form impression of how the person talks. */
export function pickStyleSamples(texts: string[], limit = 60): string[] {
  const short = texts.map(t => t.trim()).filter(t => t.length >= 2 && t.length <= 80 && !t.includes("\n"));
  if (short.length <= limit) return short;
  const step = short.length / limit;
  return Array.from({ length: limit }, (_, i) => short[Math.floor(i * step)]);
}

export function cleanUserText(raw: string): string {
  let t = raw;
  const marker = t.search(/##\s*My request for Codex:?/i);
  if (marker >= 0) t = t.slice(marker).replace(/^##\s*My request for Codex:?/i, "");
  if (/<realtime_delegation/.test(t)) t = [...t.matchAll(/<input>([\s\S]*?)<\/input>/g)].map(m => m[1]).join("\n");
  t = t.replace(/<([a-zA-Z][\w-]*)(\s[^>]*)?>[\s\S]*?<\/\1>/g, "").trim();
  if (!t || isInjectedContext(t)) return "";
  if (/^#\s*(in app browser|\.pen file schema|context from my ide setup)/i.test(t)) return "";
  return t;
}

const stopWords = new Set(["이","그","저","것","수","등","및","로","으로","에","에서","가","를","을","은","는","의","도","와","과","다","내","너","좀더","-","the","a","an","to","of","in","on","for","and","or","is","it","this","that","with","i","you","my","me","be","are","can","do","please"]);
function topWordsOf(texts: string[]): { text: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const t of texts) {
    if (t.length > 300) continue; // long messages are usually pasted logs or specs
    const seen = new Set<string>();
    for (const raw of t.split(/\s+/)) {
      const w = raw.replace(/^[.,!?~"'“”‘’()[\]{}:;…*]+|[.,!?~"'“”‘’()[\]{}:;…*]+$/g, "").toLowerCase();
      if (!w || w.length > 15 || stopWords.has(w) || /[\/\\._=<>{}`#@$:0-9]/.test(w)) continue;
      seen.add(w);
    }
    for (const w of seen) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([text, count]) => ({ text, count }));
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => { const item = asRecord(part); return item && typeof item.text === "string" ? item.text : ""; }).filter(Boolean).join("\n");
}

/** Broad category for a changed file path (paths themselves never leave this device). */
export function artifactCategory(path: string): string {
  const p = path.toLowerCase();
  if (/\.(tsx?|jsx?|vue|svelte|html|css|scss)$/.test(p)) return "웹·앱 화면과 기능";
  if (/\.(md|mdx|txt|rst|pdf)$/.test(p)) return "문서와 콘텐츠";
  if (/\.(sql|prisma|csv|jsonl?)$/.test(p) || /schema|migration|database/.test(p)) return "데이터와 데이터베이스";
  if (/\.(ya?ml|toml|ini|env|sh|dockerfile)$/.test(p) || /config|workflow/.test(p)) return "설정과 자동화";
  if (/\.(png|jpe?g|svg|webp|gif|mp4|mov)$/.test(p)) return "이미지와 미디어";
  return "기타 파일";
}

/** Files Codex changed in one session JSONL: FileChange / patch events, plus apply_patch headers as a fallback. */
export function fileChangesFromJsonl(raw: string): { path: string; timestamp: string }[] {
  const out: { path: string; timestamp: string }[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.includes("File") && !line.includes("changes")) continue;
    let event: JsonRecord;
    try { event = JSON.parse(line) as JsonRecord; } catch { continue; }
    if (event.type === "session_meta") { const source = asRecord(event.payload)?.source; if (source && typeof source === "object") return []; continue; }
    const ts = typeof event.timestamp === "string" ? event.timestamp : "";
    const payload = asRecord(event.payload);
    if (!payload) continue;
    const item = asRecord(payload.item);
    const changes = item && /^filechange$/i.test(String(item.type)) ? item.changes : (payload.type === "patch_apply_end" || payload.type === "patch_apply_begin") ? payload.changes : null;
    if (changes && typeof changes === "object") {
      const paths = Array.isArray(changes) ? changes.map(c => asRecord(c)?.path).filter((x): x is string => typeof x === "string") : Object.keys(changes);
      for (const path of paths) out.push({ path, timestamp: ts });
      continue;
    }
    if (payload.type === "custom_tool_call" || payload.type === "function_call") {
      const text = typeof payload.input === "string" ? payload.input : typeof payload.arguments === "string" ? payload.arguments : "";
      for (const m of text.matchAll(/\*\*\* (?:Add|Update|Delete) File: ([^\n\\"]+)/g)) out.push({ path: m[1].trim(), timestamp: ts });
    }
  }
  return out;
}

export function parseSessionJsonl(raw: string, sessionId: string): NormalizedMessage[] {
  const result: NormalizedMessage[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let event: JsonRecord;
    try { event = JSON.parse(line) as JsonRecord; } catch { continue; }
    if (event.type === "session_meta") {
      const source = asRecord(event.payload)?.source;
      if (source && typeof source === "object") return []; // sub-agent / guardian threads are written by Codex
      continue;
    }
    if (event.type !== "response_item") continue;
    const payload = asRecord(event.payload);
    if (!payload || (payload.type !== "message" && !Array.isArray(payload.content))) continue;
    const role = payload.role;
    if (role !== "user" && role !== "assistant") continue;
    let text = messageText(payload.content).trim();
    if (role === "user") text = cleanUserText(text);
    if (text) result.push({ role, text, timestamp: typeof event.timestamp === "string" ? event.timestamp : "", sessionId });
  }
  return result;
}

const phraseRules: [string, RegExp][] = [
  ["다시", /다시|한\s*번\s*더|\bagain\b/iu],
  ["고쳐줘·수정", /고쳐|수정|바꿔|\bfix(?:ing)?\b|\brevise\b|\bupdate\b/iu],
  ["안 돼·오류", /안\s*돼|안돼|안되|작동하지|오류|버그|\bnot working\b|\bdoesn.?t work\b|\bbroken\b/iu],
  ["왜", /왜|\bwhy\b/iu],
  ["설명해줘", /설명|알려줘|\bexplain\b|\bwhat is\b|\bhow to\b/iu],
  ["확인해줘", /확인|검토|체크|\breview\b|\bcheck\b/iu],
  ["만들어줘", /만들|구현|추가|\bbuild\b|\bimplement\b|\bcreate\b/iu],
  ["고마워", /고마|감사|\bthanks\b|\bthank you\b/iu],
  ["좋아", /좋아|좋다|좋네|\bgreat\b|\bnice\b|\bgood job\b/iu],
];
const communicationRules: [keyof CommunicationStats, RegExp][] = [
  ["compliments", /고마|감사|잘했|좋아|좋다|멋지|훌륭|완벽|\bgreat\b|\bnice\b|\bgood job\b|\bthanks\b|\bthank you\b/iu],
  ["revisions", /다시|한\s*번\s*더|고쳐|수정|바꿔|\bagain\b|\bfix\b|\brevise\b|\bupdate\b/iu],
  ["urgency", /빨리|급해|당장|지금\s*바로|서둘|\basap\b|\burgent\b|\bhurry\b|\bquickly\b/iu],
  ["problems", /안\s*돼|안돼|안되|작동하지|오류|버그|실패|틀렸|\berror\b|\bbug\b|\bfailed\b|\bnot working\b|\bbroken\b/iu],
];

// Speech habits. Every person gets their own top 3 from whatever actually appears in their requests.
const toneRules: { key: string; label: string; pattern: RegExp }[] = [
  { key: "retry", label: "“다시”", pattern: /다시|한\s*번\s*더|\bagain\b|\bretry\b/iu },
  { key: "fix", label: "고쳐줘·수정", pattern: /고쳐|수정|바꿔|\bfix\b|\brevise\b/iu },
  { key: "broken", label: "안 돼·오류", pattern: /안\s*돼|안돼|안되|작동\s*안|오류|에러|버그|\berror\b|\bbug\b|\bbroken\b|\bnot working\b/iu },
  { key: "hurry", label: "빨리·당장", pattern: /빨리|급해|당장|지금\s*바로|서둘|\basap\b|\burgent\b|\bquick(ly)?\b/iu },
  { key: "why", label: "“왜?”", pattern: /왜|\bwhy\b/iu },
  { key: "please", label: "제발·부탁", pattern: /제발|부탁|\bplease\b|\bplz\b/iu },
  { key: "praise", label: "좋아·잘했어", pattern: /좋아|좋다|좋네|잘했|최고|완벽|멋지|굿|\bnice\b|\bgreat\b|\bperfect\b|\bgood job\b/iu },
  { key: "thanks", label: "고마워·감사", pattern: /고마|감사|\bthanks?\b|\bthx\b|\bthank you\b/iu },
  { key: "sigh", label: "ㅠㅠ·한숨", pattern: /[ㅠㅜ]|하\.\.|휴\.\.|;;/u },
  { key: "laugh", label: "ㅋㅋ·ㅎㅎ", pattern: /ㅋㅋ|ㅎㅎ|\blol\b/iu },
  { key: "go", label: "ㄱㄱ·진행해", pattern: /ㄱㄱ|^ㄱ$|진행해|계속해|고고|\bgo\b|\bcontinue\b/iu },
  { key: "formal", label: "존댓말", pattern: /(요|니다|세요|십시오)[\s.?!~]*$/u },
  { key: "casual", label: "반말", pattern: /(해|줘|해봐|하자|봐|야|어|지|냐|니)[\s.?!~]*$/u },
];

const swearPattern = /씨발|시발|ㅅㅂ|ㅆㅂ|씨바|개새|ㄱㅅㄲ|병신|ㅂㅅ|존나|졸라|ㅈㄴ|좆|ㅈ같|지랄|ㅈㄹ|미친|ㅁㅊ|썅|\bfuck|\bshit\b|\bwtf\b|\bdamn\b/iu;
const formalEnding = /(요|니다|세요|십시오|까요)[\s.?!~^]*$/u;
const casualEnding = /(네|다|음|군|나|해|했어|했니|했냐|줘|봐|하자|야|어|지|냐|니|거든|잖아|래|라고|임|ㄱ)[\s.?!~^ㅋㅎㅠㅜ]*$/u;

export function analyze(messages: NormalizedMessage[], sessionCount: number, timeZone = defaultTimeZone()): WrappedStats {
  const users = messages.filter(m => m.role === "user");
  const days = new Set<string>(); const perDay = new Map<string, number>();
  let nightRequests = 0;
  const perHour = new Array<number>(24).fill(0);
  for (const m of users) {
    const p = dateParts(m.timestamp, timeZone);
    if (!p) continue;
    const key = `${p.year}-${p.month}-${p.day}`;
    days.add(key); perDay.set(key, (perDay.get(key) ?? 0) + 1);
    perHour[p.hour]++;
    if (p.hour < 6) nightRequests++;
  }
  const busiest = [...perDay.entries()].sort((a,b) => b[1]-a[1])[0];
  const busiestDay = busiest?.[0] ?? "—";
  const busiestDayCount = busiest?.[1] ?? 0;
  // Busiest 3-hour window (wraps past midnight), e.g. start=14 means 14:00–17:00.
  let peakWindow: WrappedStats["peakWindow"] = null;
  for (let h = 0; h < 24; h++) {
    const sum = perHour[h] + perHour[(h + 1) % 24] + perHour[(h + 2) % 24];
    if (sum > 0 && (!peakWindow || sum > peakWindow.count)) peakWindow = { start: h, count: sum };
  }
  // Literal short messages the person actually typed, e.g. "다시 해줘", "ㄱㄱ".
  // "다음 질문" and "다음질문" count as the same thing.
  const utterances = new Map<string, { text: string; count: number }>();
  for (const m of users) {
    const t = m.text.trim().replace(/\s+/g, " ");
    if (!t || t.length > 25 || m.text.includes("\n")) continue;
    const key = t.replace(/\s/g, "").toLowerCase();
    const prev = utterances.get(key);
    utterances.set(key, { text: prev?.text ?? t, count: (prev?.count ?? 0) + 1 });
  }
  const topUtterances = [...utterances.values()].filter(u => u.count >= 2).sort((a, b) => b.count - a.count).slice(0, 5);
  const speech = { casual: 0, formal: 0, swears: 0 };
  for (const m of users) {
    const t = m.text.trim();
    if (swearPattern.test(t)) speech.swears++;
    if (formalEnding.test(t)) speech.formal++; else if (casualEnding.test(t)) speech.casual++;
  }
  const tones = toneRules.map(({ key, label, pattern }) => ({ key, label, count: users.filter(m => pattern.test(m.text.trim())).length })).filter(t => t.count > 0).sort((a, b) => b.count - a.count);
  const maxHour = Math.max(...perHour);
  const peakHour = maxHour > 0 ? perHour.indexOf(maxHour) : null;
  const phrases = phraseRules.map(([text, pattern]) => ({ text, count: users.filter(m => pattern.test(m.text)).length })).filter(x => x.count > 0).sort((a,b) => b.count-a.count).slice(0,6);
  const communication = Object.fromEntries(communicationRules.map(([key, pattern]) => [key, users.filter(m => pattern.test(m.text)).length])) as CommunicationStats;
  const categories: [string, RegExp][] = [["구현",/구현|만들|추가|build|implement|create|feature/i],["디버깅",/오류|버그|에러|고쳐|수정|fix|debug|error|bug/i],["설계",/설계|구조|계획|아키텍처|design|architect|plan/i],["리뷰",/리뷰|검토|확인|점검|review|check|audit/i],["문서·설명",/설명|문서|정리|요약|문서화|explain|document|summarize/i]];
  const workTypes = categories.map(([name,pattern])=>({name,count:users.filter(m=>pattern.test(m.text)).length})).filter(x=>x.count>0).sort((a,b)=>b.count-a.count);
  const praiseRate = communication.compliments / Math.max(users.length,1);
  const correctionRate = communication.revisions / Math.max(users.length,1);
  const urgencyRate = communication.urgency / Math.max(users.length,1);
  const problemRate = communication.problems / Math.max(users.length,1);
  const swearRate = speech.swears / Math.max(users.length,1);
  const dominantWork = workTypes[0]?.name;
  const workArchetype = dominantWork === "구현" ? "아이디어를 작동하는 화면으로 바꾸는 메이커" : dominantWork === "디버깅" ? "오류의 실마리를 놓치지 않는 버그 헌터" : dominantWork === "설계" ? "큰 그림부터 그리는 설계자" : dominantWork === "리뷰" ? "마지막 한 줄까지 살피는 품질 감별사" : dominantWork === "문서·설명" ? "원리를 이해될 때까지 파고드는 탐험가" : "필요한 일을 차근차근 해결하는 실용가";
  const usageType = swearRate >= .03 && problemRate >= .08 ? "에러와 끝까지 붙는 버그 헌터" : urgencyRate >= .08 ? "짧은 마감에도 완성을 노리는 스프린터" : correctionRate >= .18 && praiseRate < .03 ? "한 끗까지 되짚어 다듬는 완성주의자" : praiseRate >= .08 ? "칭찬으로 협업을 키우는 메이커" : workArchetype;
  return { sessions: sessionCount, requests: users.length, activeDays: days.size, nightRequests, busiestDay, busiestDayCount, peakHour, daily: Object.fromEntries(perDay), hourly: perHour, peakWindow, topUtterances, topWords: topWordsOf(users.map(m => m.text)), tones, speech, phrases, workTypes, buildTypes: null, communication, usageType, messages };
}
