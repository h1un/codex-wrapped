import { NextResponse } from "next/server";
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { analyze, cleanUserText, pickStyleSamples, dropAutomated, isInPeriod, localDateKey, type NormalizedMessage, type Period } from "@/lib/codex";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "이 연결은 이 기기에서 로컬로 실행할 때만 사용할 수 있어요." }, { status: 404 });
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host || !["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) return NextResponse.json({ error: "로컬 앱에서만 Codex 기록을 읽을 수 있어요." }, { status: 403 });
  let timeZone = "UTC";
  let period: Period = "year";
  try {
    const body = await request.json() as { timeZone?: unknown; period?: unknown };
    if (typeof body.timeZone === "string") { Intl.DateTimeFormat("en", { timeZone: body.timeZone }); timeZone = body.timeZone; }
    if (body.period === "today") period = "today";
  } catch { return NextResponse.json({ error: "시간대 정보를 읽지 못했어요." }, { status: 400 }); }
  const codexHome = process.env.CODEX_HOME || join(homedir(), ".codex");
  const dbPath = process.env.CODEX_HISTORY_DB_PATH || join(codexHome, "thread_history_1.sqlite");
  if (!existsSync(dbPath)) return NextResponse.json({ error: "Codex 기록 DB를 찾지 못했어요. Codex 데스크톱 앱에서 기록을 열어 둔 뒤 다시 시도해 주세요." }, { status: 404 });
  let db: DatabaseSync | undefined;
  try {
    // Only threads the person started themselves: skip sub-agents, guardian reviews and background `codex exec` runs.
    let allowedThreads: Set<string> | null = null;
    const statePath = join(dirname(dbPath), "state_5.sqlite");
    if (existsSync(statePath)) {
      let state: DatabaseSync | undefined;
      try {
        state = new DatabaseSync(statePath, { readOnly: true });
        const ids = state.prepare(`SELECT id FROM threads WHERE source NOT LIKE '{"subagent"%' AND COALESCE(thread_source,'') NOT IN ('subagent','guardian_review') AND NOT (source = 'exec' AND thread_source IS NULL)`).all() as { id: string }[];
        allowedThreads = new Set(ids.map(r => r.id));
      } catch { allowedThreads = null; } finally { state?.close(); }
    }
    db = new DatabaseSync(dbPath, { readOnly: true });
    const rows = db.prepare("SELECT thread_id, created_at_ms, item_json FROM thread_items WHERE item_type = 'userMessage' ORDER BY created_at_ms").all() as { thread_id: string; created_at_ms: number; item_json: string }[];
    const messages: NormalizedMessage[] = [];
    const sessions = new Set<string>();
    for (const row of rows) {
      if (allowedThreads && !allowedThreads.has(row.thread_id)) continue;
      const timestamp = new Date(Number(row.created_at_ms)).toISOString();
      if (!isInPeriod(timestamp, period, timeZone)) continue;
      let parsed: { content?: unknown };
      try { parsed = JSON.parse(row.item_json) as { content?: unknown }; } catch { continue; }
      const parts = Array.isArray(parsed.content) ? parsed.content : [];
      const rawText = parts.map((part) => part && typeof part === "object" && "text" in part && typeof part.text === "string" ? part.text : "").filter(Boolean).join("\n").trim();
      const text = cleanUserText(rawText).slice(0, 8000);
      if (!text) continue;
      messages.push({ role: "user", text, timestamp, sessionId: row.thread_id });
      sessions.add(row.thread_id);
    }
    const cleaned = dropAutomated(messages);
    messages.length = 0; messages.push(...cleaned);
    sessions.clear(); for (const m of messages) sessions.add(m.sessionId);
    if (!messages.length) return NextResponse.json({ error: period === "today" ? "오늘 Codex에게 보낸 요청을 찾지 못했어요." : "Codex 기록 DB에서 2026년 사용자 메시지를 찾지 못했어요." }, { status: 404 });
    const result = analyze(messages, sessions.size, timeZone);
    // File change events stay on this device. Only aggregate broad artifact categories;
    // never return paths, diffs, or file names to the browser.
    const changedByCategory = new Map<string, Set<string>>();
    const artifactRows = db.prepare("SELECT thread_id, created_at_ms, item_json FROM thread_items WHERE item_type = 'fileChange'").all() as { thread_id: string; created_at_ms: number; item_json: string }[];
    const artifactCategory = (path: string) => {
      const p = path.toLowerCase();
      if (/\.(tsx?|jsx?|vue|svelte|html|css|scss)$/.test(p)) return "웹·앱 화면과 기능";
      if (/\.(md|mdx|txt|rst|pdf)$/.test(p)) return "문서와 콘텐츠";
      if (/\.(sql|prisma|csv|jsonl?)$/.test(p) || /schema|migration|database/.test(p)) return "데이터와 데이터베이스";
      if (/\.(ya?ml|toml|ini|env|sh|dockerfile)$/.test(p) || /config|workflow/.test(p)) return "설정과 자동화";
      if (/\.(png|jpe?g|svg|webp|gif|mp4|mov)$/.test(p)) return "이미지와 미디어";
      return "기타 파일";
    };
    for (const row of artifactRows) {
      if (allowedThreads && !allowedThreads.has(row.thread_id)) continue;
      if (!sessions.has(row.thread_id) || !isInPeriod(new Date(Number(row.created_at_ms)).toISOString(), period, timeZone)) continue;
      try {
        const event = JSON.parse(row.item_json) as { changes?: { path?: unknown }[] };
        for (const change of event.changes ?? []) if (typeof change.path === "string") {
          const category = artifactCategory(change.path);
          if (!changedByCategory.has(category)) changedByCategory.set(category, new Set());
          changedByCategory.get(category)!.add(change.path);
        }
      } catch { /* skip malformed local history rows */ }
    }
    result.buildTypes = [...changedByCategory].map(([name, paths]) => ({ name, count: paths.size })).sort((a, b) => b.count - a.count).slice(0, 5);
    const { messages: _localOnly, ...stats } = result;
    const sampleMessages = messages.filter((m) => m.text).filter((_, i) => i % Math.max(1, Math.floor(messages.length / 12)) === 0).slice(0, 12).map(({ text, timestamp }) => ({ text: text.slice(0, 240), timestamp }));
    const dates = messages.map((m) => localDateKey(m.timestamp, timeZone)).filter(Boolean).sort();
    return NextResponse.json({ stats, sampleMessages, styleSamples: pickStyleSamples(messages.map(m => m.text)), period: `${dates[0]} ~ ${dates[dates.length-1]}`, source: "desktop-history-db" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Codex 로컬 기록을 읽지 못했어요. Codex 앱이 이 기록 파일을 사용 중인지 확인해 주세요." }, { status: 500 });
  } finally { db?.close(); }
}
