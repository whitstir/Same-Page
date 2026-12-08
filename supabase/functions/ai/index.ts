// SamePage AI function (Supabase Edge Function, Deno).
//
// The website is static (GitHub Pages), so it can't hold the Claude API key.
// This function holds it as a Supabase secret, checks the app passcode, calls
// Claude, and returns JSON. There is no database: nothing here is stored.
//
// Secrets (set with `npx supabase secrets set ...`):
//   ANTHROPIC_API_KEY  Claude API key
//   APP_PASSCODE       shared passcode testers type into the app
//   YOUTUBE_API_KEY    YouTube Data API key, for video lengths (optional:
//                      without it, videos are checked but not timed)
//
// Privacy: never log request bodies. Check-in text is sent to Claude and then
// dropped; only the AI summary goes back to the browser.

import Anthropic from "npm:@anthropic-ai/sdk@1.10.0";

const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

const ALLOWED_ORIGINS = ["https://whitstir.github.io", "http://localhost:3000", "http://127.0.0.1:3000"];

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";
const OPUS = "claude-opus-5-5";

// On a policy decline, re-run the request on a fallback model the API picks
// (Opus and Sonnet only; Haiku has no server-side fallback).
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } as const;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------- shared helpers ----------

type Json = Record<string, unknown>;

// deno-lint-ignore no-explicit-any
type AnyMessage = { content: any[]; stop_reason: string | null };

function textOf(msg: AnyMessage): string {
  return msg.content
    .filter((b) => b.type === "text")
    .map((b) => b.text as string)
    .join("");
}

function checkStop(msg: AnyMessage) {
  if (msg.stop_reason === "refusal") throw new HttpError(422, "The AI declined this request. Try rewording it.");
  if (msg.stop_reason === "max_tokens") throw new HttpError(502, "The AI response was cut off. Try again.");
}

// Structured output call: Claude's reply is guaranteed to match `schema`.
async function structured<T>(opts: {
  model: string;
  system: string;
  user: string;
  schema: Json;
  effort: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<T> {
  const params = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 8000,
    system: [{ type: "text" as const, text: opts.system, cache_control: { type: "ephemeral" as const } }],
    messages: [{ role: "user" as const, content: opts.user }],
    output_config: { effort: opts.effort, format: { type: "json_schema", schema: opts.schema } },
  };
  let msg: AnyMessage;
  if (opts.model === HAIKU) {
    // deno-lint-ignore no-explicit-any
    msg = (await client.messages.create(params as any)) as AnyMessage;
  } else {
    // Stream so long generations don't hit the SDK's HTTP timeout.
    // deno-lint-ignore no-explicit-any
    msg = (await client.beta.messages.stream({ ...params, ...FALLBACK } as any).finalMessage()) as AnyMessage;
  }
  checkStop(msg);
  try {
    return JSON.parse(textOf(msg)) as T;
  } catch {
    throw new HttpError(502, "The AI returned something unreadable. Try again.");
  }
}

const str = { type: "string" };
const strList = { type: "array", items: str };
const obj = (properties: Json) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

// Remove names, emails and phone numbers before text reaches the AI.
function redact(text: string, names: string[]): string {
  let out = text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[EMAIL]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[PHONE]");
  const parts = new Set<string>();
  for (const n of names) {
    if (n.includes("@")) continue;
    for (const p of n.split(/\s+/)) if (p.length >= 2) parts.add(p);
  }
  for (const p of parts) {
    const safe = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\b${safe}\\b`, "gi"), "[TEAMMATE]");
  }
  return out;
}

const asString = (v: unknown, max = 4000) => (typeof v === "string" ? v.slice(0, max) : "");
const asStrings = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 50) : []);

// ---------- jobs ----------

const SLIDE_KINDS = ["intro", "idea", "discussion", "scenario", "activity", "video", "wrap-up"];
const LAYOUTS = ["title", "bullets", "cols", "statement", "question", "video"];

// Always on and never shown to managers: they keep the survey anonymous.
const PRIVACY_RULES = [
  "Never name, describe or hint at who said what in the survey.",
  "Never quote survey answers word for word; describe the theme instead.",
  "Never point a scenario, example or question at a real person on the team.",
];

// The team's rules (editable in Team settings), then the locked privacy rules.
// A training's own instructions win over team rules but never over privacy rules.
function rulesBlock(input: Json) {
  const team = asStrings(input.rules);
  return [
    team.length ? `Team rules (follow these unless the manager's instructions for this training say otherwise):\n${team.map((r) => `- ${r}`).join("\n")}` : "",
    `Privacy rules (always follow; nothing overrides these):\n${PRIVACY_RULES.map((r) => `- ${r}`).join("\n")}`,
  ].filter(Boolean).join("\n\n");
}

// What the manager asked for earlier in this editing session, oldest first,
// each tagged with what happened to the AI's suggestions (accepted, rejected,
// pending). Keeps a new edit from undoing an earlier one.
function historyBlock(input: Json) {
  const lines = asStrings(input.history).slice(-40).map((h) => `- ${h.slice(0, 300)}`);
  if (!lines.length) return "";
  return `\n\nEarlier in this session (oldest first):\n${lines.join("\n")}\nKeep what the manager accepted unless this request asks to change it. Never bring back something they rejected.`;
}

const managerAsk = (v: unknown, label = "The manager asked") => {
  const s = asString(v, 2000).trim();
  return s ? `\n\n${label}: ${s}` : "";
};

const column = obj({ heading: str, bullets: strList });

// What the AI plans per slide; the app turns it into a themed .pptx.
const planSchema = obj({
  layout: { type: "string", enum: LAYOUTS, description: "title | bullets (title + bullets + optional Discuss box) | cols (two columns) | statement (one big sentence in `title`) | question (one big open question in `title`) | video" },
  kind: { type: "string", enum: SLIDE_KINDS },
  title: { type: "string", description: "Slide title. For statement and question layouts, the whole statement or question." },
  kicker: { type: "string", description: "Small label above the title on title and question slides, else empty" },
  subtitle: { type: "string", description: "Title slide only, else empty" },
  bullets: { ...strList, description: "bullets layout only, else empty" },
  prompt: { type: "string", description: "Discuss box on a bullets slide: an open question, or empty" },
  left: { ...column, description: "cols layout only; empty heading and bullets otherwise" },
  right: { ...column, description: "cols layout only; empty heading and bullets otherwise" },
  notes: { type: "string", description: "Speaker notes for the manager" },
  minutes: { type: "integer" },
  videoQuery: { type: "string", description: "video layout only: what to search YouTube for, specific to this slide (e.g. \"how to give specific design feedback\"), else empty" },
});

type Plan = {
  layout: string;
  kind: string;
  title: string;
  kicker: string;
  subtitle: string;
  bullets: string[];
  prompt: string;
  left: { heading: string; bullets: string[] };
  right: { heading: string; bullets: string[] };
  notes: string;
  minutes: number;
  videoQuery: string;
  video?: { title: string; url: string };
};

// 1. Per-response analysis of one member's weekly survey.
async function analyze(input: Json) {
  const a = (input.answers ?? {}) as Json;
  const names = asStrings(input.names);
  const fields: [string, unknown][] = [
    ["What went well this week?", a.wentWell],
    ["What could have gone better?", a.couldBeBetter],
    ["Issues that need to be addressed", a.issues],
    ["How they improved since last week (note)", a.improvementNote],
    ["Anything else", a.anythingElse],
  ];
  const written = fields
    .map(([q, v]) => [q, redact(asString(v), names).trim()] as const)
    .filter(([, v]) => v);
  const improvement = typeof input.improvement === "number" && input.improvement > 0 ? input.improvement : null;
  if (!written.length && !improvement) {
    return {
      memberSummary: "You didn't write anything this week, so there's nothing to summarize yet.",
      themes: [], sentiment: "neutral", wins: [], friction: [], issues: [], trainingNeeds: [],
    };
  }

  const user = [
    `Team goals and core values: ${asStrings(input.goals).join("; ") || "none set"}`,
    improvement ? `Self-rated improvement since last week: ${improvement} of 5` : "",
    "",
    ...written.map(([q, v]) => `## ${q}\n${v}`),
  ].join("\n");

  return await structured({
    model: HAIKU,
    effort: "low",
    maxTokens: 4000,
    system: `You analyze one anonymous weekly survey from a member of a small workplace team for SamePage, an app that turns the team's weekly surveys into short team trainings.

Your output is the ONLY copy of this response that will be kept; the raw text is deleted. Capture everything later steps need (themes, goal-related comments, training needs) but nothing that identifies the writer.

Rules:
- Never include names, quotes, or identifying details. Generalize rare specifics ("the Denver client" -> "a client").
- [TEAMMATE], [EMAIL] and [PHONE] are redactions; never try to reconstruct them.
- memberSummary is shown only to the writer: 2 to 3 warm, plain sentences in second person ("You felt..."), about their week, reflecting what they said without judging it. Sound like a person, not a report.
- wins, friction, issues and trainingNeeds are short neutral phrases (under 12 words each). Empty lists are fine.`,
    user,
    schema: obj({
      memberSummary: str,
      themes: strList,
      sentiment: { type: "string", enum: ["positive", "mixed", "negative", "neutral"] },
      wins: strList,
      friction: strList,
      issues: strList,
      trainingNeeds: strList,
    }),
  });
}

// 2. Training topic suggestions from the team summary and goal ratings.
async function topics(input: Json) {
  return await structured({
    model: SONNET,
    effort: "low",
    system: `You suggest training topics for a manager of a small workplace team. Each training is a short discussion the manager leads with slides.

Rank 3 to 5 topics by what the anonymous team data says the team needs most. If the manager asked for topics about something, every suggestion must be about that, still ranked by what the data shows. Titles are short and concrete (under 8 words), in plain words a coworker would use. "why" is one line, starting lowercase, that points to the evidence (e.g. "feedback in meetings came up as feeling personal several times this week").

${rulesBlock(input)}`,
    user: `Anonymous team summary:\n${JSON.stringify(input.summary ?? {}, null, 2)}\n\nGoals and core values with recent average ratings (1 to 5, oldest first):\n${JSON.stringify(input.goals ?? [], null, 2)}${managerAsk(input.request, "The manager wants topics about")}`,
    schema: obj({ topics: { type: "array", items: obj({ title: str, why: str }) } }),
  });
}

// 3. Subtopic outline that fits the time budget.
async function subtopics(input: Json) {
  const minutes = Number(input.minutes) || 10;
  return await structured({
    model: SONNET,
    effort: "low",
    system: `You outline a short team discussion training. Return subtopics in teaching order with whole-minute estimates that add up to the total time. Usually that's 3 to 6 subtopics, but the manager's request wins: if they ask for a specific number, or to add or remove one, do exactly that (up to 12). Titles are short (under 8 words), plain and specific to the topic, not generic. If the manager asked for a change, apply it to their current outline and keep what they didn't ask to change; re-split the minutes so they still add up to the total.

${rulesBlock(input)}`,
    user: `Topic: ${asString(input.topic, 200)}\nTotal time: ${minutes} minutes\nSlide contents the manager chose: ${asStrings(input.contents).join(", ")}\nTeam context: ${JSON.stringify(input.summary ?? {})}${managerAsk(input.request)}`,
    schema: obj({ subtopics: { type: "array", items: obj({ title: str, minutes: { type: "integer" } }) } }),
  });
}

// Most video slides a training can hold: one per 2 minutes, at least 1.
// The app shows the same limit (src/lib/data.ts videoLimit).
const videoLimit = (minutes: number) => Math.max(1, Math.floor(minutes / 2));

// 4. Full deck plan (layout and words per slide), plus checked YouTube videos.
// The app draws it in the training's theme as a real .pptx.
async function deck(input: Json) {
  const topic = asString(input.topic, 200);
  const minutes = Number(input.minutes) || 10;
  const contents = asStrings(input.contents);
  const wantsVideo = contents.includes("video");
  // Most video slides a training this long can hold (the app shows this limit).
  const maxVideos = videoLimit(minutes);
  // An exact number the manager set on Review, capped like everything else.
  const setVideos = Number.isInteger(input.videos) && Number(input.videos) > 0 ? Math.min(Number(input.videos), maxVideos) : null;
  const useSurvey = input.summary !== null && input.summary !== undefined;

  const deckPromise = structured<{ slides: Plan[] }>({
    model: OPUS,
    effort: "medium",
    maxTokens: 16000,
    system: `You plan slide decks for short team discussions that a manager presents and leads. The slides carry the discussion; the speaker notes tell the manager what to say, what to ask, and how long to spend. You pick a layout for each slide and write its words; the app draws the design.

Layouts:
- title: opening slide. kicker (e.g. "Team discussion · 10 min"), title, subtitle.
- bullets: title, bullets, and an optional Discuss box (prompt).
- cols: two columns side by side (left/right, each a heading and bullets). Good for comparisons, do/don't, before/after.
- statement: one big sentence in title. Good for a key idea or takeaway.
- question: one big open question in title, with a short kicker like "Talk it over".
- video: only if the manager chose "video". Title like "Watch: ...", and a videoQuery saying what to search YouTube for, specific to that slide; give each video slide a different angle. The app finds and attaches a real, checked YouTube video, so don't invent one or put a link anywhere. Its minutes are how long the video and the talk after it may take.

Always:
- Only include the slide types the manager chose (kind). Start with a title slide when "intro" was chosen.
- Use bullets in whatever form fits the topic: a checklist, numbered steps, or short points.
- Leave fields a layout doesn't use empty.
- Make one slide per subtopic plus any intro, video and wrap-up slides the manager chose.${wantsVideo ? `
- Video slides: ${setVideos ? `exactly ${setVideos} (the manager set this number; it wins over the instructions)` : `exactly 1, unless the manager's instructions ask for a number of videos; then that many, but never more than ${maxVideos}`}. Spread them through the deck next to the subtopics they support.` : ""} If the manager's instructions ask for a number of slides, or for adding or removing slides, follow that exactly (up to 20) and re-split the minutes so they still add up to the total.
- The manager's instructions for this training win over the team rules.
- The deck's colors, fonts and style were already chosen from the instructions, so ignore requests about the look.${useSurvey ? "" : "\n- The manager turned off survey results for this training: don't use or mention the team's survey, its concerns or its data."}

${rulesBlock(input)}`,
    user: `Topic: ${topic}
Total time: ${minutes} minutes
Slide contents to include: ${contents.join(", ")}
Subtopics in order (with minutes): ${JSON.stringify(input.subtopics ?? [])}
${useSurvey ? `Anonymous team context from this week's survey: ${JSON.stringify(input.summary)}` : "Team context: not used for this training."}${managerAsk(input.instructions, "The manager's instructions for this training")}`,
    schema: obj({ slides: { type: "array", items: planSchema } }),
  });

  const result = await deckPromise;

  // Video slides beyond the limit are dropped; the app told the manager the limit.
  let seen = 0;
  const planned = result.slides.filter((s) => {
    const isVideo = s.layout === "video" || s.kind === "video";
    if (isVideo && (!wantsVideo || ++seen > maxVideos)) return false;
    return true;
  });
  const wanted = planned
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.layout === "video" || s.kind === "video")
    .map(({ s, i }) => ({ i, query: s.videoQuery.trim() || `${topic}: ${s.title.replace(/^watch:\s*/i, "")}`, minutes: s.minutes }));
  const found = wanted.length ? await findVideos(topic, wanted) : new Map<number, { url: string; title: string }>();

  // Attach checked videos. A video slide with no video keeps its spot with an
  // "Add a video" placeholder, so the manager can add one in the editor.
  const slides: Plan[] = planned.map((s, i) => {
    if (!(s.layout === "video" || s.kind === "video")) return s;
    const video = found.get(i);
    return { ...s, layout: "video", kind: "video", ...(video ? { video } : {}) };
  });
  const missing = wanted.length - found.size;
  const videoNote = !missing
    ? ""
    : `Found ${found.size} of ${wanted.length} video${wanted.length === 1 ? "" : "s"}. ${missing === 1 ? "One video slide has" : `${missing} video slides have`} a spot where you can add one.`;
  return { slides, videoNote };
}

type Found = { url: string; title: string };

// Find a different checked YouTube video for each video slide. Each slide
// gets its own search (in parallel). Videos are checked with the YouTube Data
// API (exists, public, embeddable, and how long), or with oEmbed if there's no
// API key. Each slide takes, in order: a video that fits its minutes, then
// one of 5 minutes or less, then none (placeholder).
async function findVideos(topic: string, wanted: { i: number; query: string; minutes: number }[]): Promise<Map<number, Found>> {
  const candidates = await Promise.all(wanted.map((w) => searchYouTube(topic, w.query, w.minutes)));
  const all = [...new Set(candidates.flat())];
  const info = await checkVideos(all);

  const out = new Map<number, Found>();
  const used = new Set<string>();
  wanted.forEach((w, k) => {
    const pick = rankVideos(candidates[k], info, w.minutes, used)[0];
    if (!pick) return;
    used.add(pick);
    out.set(w.i, { url: `https://www.youtube.com/watch?v=${pick}`, title: info.get(pick)!.title });
  });
  return out;
}

// The usable videos among `ids`, best first: ones that fit `minutes`, then
// ones of 5 minutes or less, then ones whose length is unknown (no API key).
// Longer ones and ones in `used` are left out.
function rankVideos(ids: string[], info: Map<string, VideoInfo>, minutes: number, used = new Set<string>()): string[] {
  const ok = ids.filter((id) => info.has(id) && !used.has(id));
  const secs = (id: string) => info.get(id)!.seconds;
  return [
    ...ok.filter((id) => secs(id) !== null && secs(id)! <= minutes * 60),
    ...ok.filter((id) => secs(id) !== null && secs(id)! > minutes * 60 && secs(id)! <= 5 * 60),
    ...ok.filter((id) => secs(id) === null),
  ];
}

const videoId = (url: string) => url.match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/)?.[1];

// Claude's web search on youtube.com. Returns video ids, Claude's picks first,
// then anything else the search turned up.
async function searchYouTube(topic: string, query: string, minutes: number): Promise<string[]> {
  try {
    // deno-lint-ignore no-explicit-any
    const msg = (await client.beta.messages.stream({
      model: SONNET,
      max_tokens: 3000,
      ...FALLBACK,
      output_config: { effort: "low" },
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 2, allowed_domains: ["youtube.com"] }],
      messages: [{
        role: "user",
        content: `Find 3 to 5 YouTube videos about "${query}" that a manager could play in a workplace team discussion about "${asString(topic, 200)}". They should be ${minutes} minutes long or shorter if possible, and no longer than 5 minutes otherwise. Prefer well-known speakers or educational channels. Reply with only the video URLs, best first, one per line.`,
      }],
    } as any).finalMessage()) as AnyMessage;
    const ids: string[] = [];
    const add = (url: string) => {
      const id = videoId(url);
      if (id && !ids.includes(id)) ids.push(id);
    };
    for (const u of textOf(msg).match(/https?:\/\/\S+/g) ?? []) add(u);
    for (const b of msg.content) {
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) if (r.url) add(r.url);
    }
    return ids.slice(0, 8);
  } catch (e) {
    console.error("searchYouTube failed:", e instanceof Error ? e.message : e);
    return [];
  }
}

// "PT1H2M3S" to seconds.
const isoSeconds = (d: string) => {
  const m = d.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : null;
};

// Which videos are real and playable, with titles and (with an API key) lengths.
type VideoInfo = { title: string; seconds: number | null; channel: string };

async function checkVideos(ids: string[]): Promise<Map<string, VideoInfo>> {
  const out = new Map<string, VideoInfo>();
  if (!ids.length) return out;
  const key = Deno.env.get("YOUTUBE_API_KEY");
  if (key) {
    try {
      for (let k = 0; k < ids.length; k += 50) {
        const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${ids.slice(k, k + 50).join(",")}&key=${key}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`YouTube API ${res.status}`);
        const data = await res.json();
        for (const v of data.items ?? []) {
          if (v.status?.privacyStatus !== "public" || v.status?.embeddable === false) continue;
          if (v.snippet?.liveBroadcastContent && v.snippet.liveBroadcastContent !== "none") continue;
          out.set(v.id, { title: v.snippet?.title ?? "Video", seconds: isoSeconds(v.contentDetails?.duration ?? ""), channel: v.snippet?.channelTitle ?? "" });
        }
      }
      return out;
    } catch (e) {
      console.error("YouTube API check failed, using oEmbed:", e instanceof Error ? e.message : e);
      out.clear();
    }
  }
  await Promise.all(
    ids.map(async (id) => {
      const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`).catch(() => null);
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (data?.title) out.set(id, { title: data.title, seconds: null, channel: data.author_name ?? "" });
    }),
  );
  return out;
}

// 5. Change one slide's design. The app sends a short list of the slide's
// shapes (not its XML) and the AI sends back only the changes, which the app
// writes into the .pptx. Much less to write than the whole slide, so faster.
// No "or null" fields: structured answers allow only a few of those. Unused
// fields are "" (text) or -1 (numbers) and are turned into null below.
const num = { type: "number", description: "-1 if unchanged" };
const text = { type: "string", description: "\"\" if unchanged" };
const opSchema = obj({
  op: { type: "string", enum: ["set", "add", "delete", "front", "back", "background"] },
  id: { type: "string", description: "Shape id (set, delete, front, back), else \"\"" },
  name: { type: "string", description: "add: a short name for the new shape in sentence case (e.g. \"Closing label\"), else \"\"" },
  geom: { type: "string", description: "Preset shape (rect, roundRect, ellipse, triangle, rtTriangle, diamond, hexagon, chevron, homePlate, star5, wave), or \"\"" },
  x: num, y: num, w: num, h: num,
  fill: { type: "string", description: "Hex color like 0B57D0, \"none\", or \"\" if unchanged" },
  line: { type: "string", description: "Outline hex color, \"none\", or \"\" if unchanged" },
  lineWidth: { type: "number", description: "Outline width in points, -1 if unchanged" },
  text: { type: "string", description: "New text, one line per paragraph, or \"\" if unchanged" },
  font: text,
  size: { type: "number", description: "Font size in points, -1 if unchanged" },
  bold: { type: "string", enum: ["", "yes", "no"] },
  color: { type: "string", description: "Text hex color, or \"\" if unchanged" },
  align: { type: "string", enum: ["", "l", "ctr", "r"] },
});

type RawOp = Record<string, string | number>;
const toOp = (o: RawOp) => {
  const s = (k: string) => (typeof o[k] === "string" && o[k] !== "" ? (o[k] as string) : null);
  const n = (k: string) => (typeof o[k] === "number" && (o[k] as number) >= 0 ? (o[k] as number) : null);
  return {
    op: o.op, id: s("id"), name: s("name"), geom: s("geom"),
    x: n("x"), y: n("y"), w: n("w"), h: n("h"),
    fill: s("fill"), line: s("line"), lineWidth: n("lineWidth"),
    text: s("text"), font: s("font"), size: n("size"),
    bold: o.bold === "yes" ? true : o.bold === "no" ? false : null,
    color: s("color"), align: s("align"),
  };
};

async function slide(input: Json) {
  const theme = input.theme as Json | null;
  const out = await structured<{ summary: string; ops: RawOp[] }>({
    model: SONNET,
    effort: "low",
    maxTokens: 6000,
    system: `You change the design of one PowerPoint slide for a manager. You get the slide as a list of shapes (positions and sizes in points; the slide is ${Number(input.width) || 960} x ${Number(input.height) || 540}) and a request. Reply with only the changes as a list of operations, plus a one-line summary (under 15 words, starting with a verb, plain words).

Operations (fill only the fields you use; leave text fields "" and number fields -1):
- set: change shape \`id\`: any of x, y, w, h, geom, fill, line, lineWidth, text, font, size, bold, color, align.
- add: a new shape with geom, x, y, w, h, and optionally fill, line, text and text styling. Use it for decorative shapes, cards, dividers, callouts.
- delete: remove shape \`id\` (only when asked, or when it's clearly in the way of the request).
- front / back: move shape \`id\` in front of or behind the others.
- background: set the slide background to \`fill\`.

Rules:
- Pictures and videos can only be moved, resized, deleted or reordered.
- Change only what the request needs; keep every other shape as is.
- Keep shapes inside the slide, text readable (good contrast, at least 12 pt) and not overlapping other text.
- Shapes named "deco" are decorative; text shapes named "sp:..." hold the slide's content.
- Keep the slide's current colors and fonts (read them from its shapes); the manager may have changed them on purpose. Only change a color or font when the request asks for it.
${theme ? `\nThe deck's theme is "${theme.name}": heading font ${theme.headFont}, body font ${theme.bodyFont}, colors ${JSON.stringify(theme.colors)}. Use it only for new shapes, and only where the slide's own current colors don't already show what fits.` : "\nThis is the manager's own uploaded deck: match its existing fonts and colors unless asked otherwise."}

${rulesBlock(input)}`,
    user: `Training topic: ${asString(input.topic, 200)}
Deck outline: ${asStrings(input.outline).map((t, i) => `${i + 1}. ${t}`).join(" | ")}
This is slide ${Number(input.index) + 1}.

Slide: ${JSON.stringify(input.slide ?? {}).slice(0, 60000)}${historyBlock(input)}

Manager's request: ${asString(input.request, 2000)}`,
    schema: obj({ summary: str, ops: { type: "array", items: opSchema } }),
  });
  return { summary: out.summary, ops: out.ops.map(toOp) };
}

// 6. Change only the words on one slide: the fast path for requests about
// wording, tone or length (and Regenerate). Design stays exactly as is.
async function words(input: Json) {
  return await structured<{ summary: string; boxes: { id: string; text: string }[]; notes: string | null }>({
    model: SONNET,
    effort: "low",
    maxTokens: 4000,
    system: `You rewrite the words on one slide of a team training for a manager. You get the slide's text boxes (id, what the box is, current text) and its speaker notes. Apply the request and return only the boxes you changed (same id, full new text, one line per paragraph), the new speaker notes if they should change (else null), and a one-line summary of what you changed (under 15 words, starting with a verb, plain words).

Keep each box about the same length as before so it still fits its space, unless the request is about length. Keep "Discuss: " at the start of a discussion prompt.

${rulesBlock(input)}`,
    user: `Training topic: ${asString(input.topic, 200)}
Deck outline: ${asStrings(input.outline).map((t, i) => `${i + 1}. ${t}`).join(" | ")}
This is slide ${Number(input.index) + 1}.

Text boxes: ${JSON.stringify(input.boxes ?? []).slice(0, 30000)}
Speaker notes: ${asString(input.notes, 6000)}${historyBlock(input)}

Manager's request: ${asString(input.request, 2000)}`,
    schema: obj({ summary: str, boxes: { type: "array", items: obj({ id: str, text: str }) }, notes: { type: ["string", "null"] } }),
  });
}

// 7. Is this message an instruction about the slides, and is it only about wording? A fast check before the
// slow slide edit, so "hi" or "name my dog" get a quick answer instead.
async function check(input: Json) {
  // Things the editor's AI can't do (sent by the app, src/lib/aiLimits.ts).
  const limits = (Array.isArray(input.limits) ? input.limits : []) as Json[];
  const limitIds = limits.map((l) => String(l.id));
  return await structured<{ related: boolean; wordingOnly: boolean; video: boolean; deckStyle: boolean; limit: string }>({
    model: HAIKU,
    effort: "low",
    maxTokens: 200,
    system: `A manager is editing the slides of a team training in a slide editor. Decide if their message is an instruction for changing the slides: their wording, content, design, layout, colors, fonts, shapes, length, tone, order, speaker notes or timing. Short or vague edit requests count ("shorter", "more fun", "fix it", "make it pop"). Also say whether it only changes words (wording, tone, length, simpler language) or also the design (layout, colors, fonts, shapes, sizes, positions), and whether it asks to add, find, swap or embed a video (YouTube or otherwise); a video request counts as related. Greetings, small talk, questions or requests about anything else don't ("hi", "pizza", "what should I do tomorrow?", "give me a name for a dog").

The slide AI can't do some things. If the main thing the message asks for is one of these, set limit to its id (and related to true); otherwise limit is "":
${limits.map((l) => `- ${l.id}: ${asString(l.what, 200)}`).join("\n") || "(none)"}`,
    user: `Training topic: ${asString(input.topic, 200)}
Message: ${asString(input.request, 2000)}`,
    schema: obj({
      related: { type: "boolean" },
      wordingOnly: { type: "boolean", description: "true if the request only changes words, tone or length, not layout, colors, fonts, shapes or sizes" },
      video: { type: "boolean", description: "true if the request asks to add, find, swap or embed a video" },
      deckStyle: { type: "boolean", description: "true if the request changes the colors, fonts or overall look the same way everywhere (e.g. 'make it orange', 'use a serif font', 'darker background'), or adds the same decorative graphics to every slide (e.g. 'add star graphics', 'put hearts on the slides'), with nothing slide-specific like layout, positions or one slide's shapes" },
      limit: { type: "string", enum: ["", ...limitIds], description: "id of the thing the AI can't do that the message mainly asks for, else \"\"" },
    }),
  });
}

// 8. Pick the deck's design from the manager's instructions, before the deck
// is written. Tries, in order: an existing theme as is, a theme with some
// colors changed, then (only if the manager allows it) a fully custom palette
// and fonts. It can also add decorative graphics (stars, hearts...) to every
// slide, and it sees the earlier design requests of the session. The app checks text contrast and may send the result back once
// with the problems.
const PALETTE = ["bg", "ink", "title", "muted", "accent", "label", "card", "discussBg", "player"];

async function design(input: Json) {
  const themes = (Array.isArray(input.themes) ? input.themes : []) as Json[];
  const ids = themes.map((t) => String(t.id));
  const fonts = asStrings(input.fonts);
  const allowCustom = input.allowCustom === true;
  const motifs = asStrings(input.motifs).filter((m) => /^[a-z]+$/.test(m));
  const history = asStrings(input.history).slice(-12);
  const teamTheme = ids.includes(String(input.teamTheme)) ? String(input.teamTheme) : ids[0];
  const previous = input.previous as Json | undefined;
  const current = input.current as Json | undefined; // the deck's design now, when changing an existing deck
  const hex = { type: "string", description: "6-digit hex without #, or \"\" to keep the theme's color" };

  const out = await structured<{
    mentioned: boolean;
    tier: string;
    theme: string;
    name: string;
    colors: Record<string, string>;
    headFont: string;
    bodyFont: string;
    motif: string;
    motifColor: string;
    reason: string;
  }>({
    model: SONNET,
    effort: "low",
    maxTokens: 2000,
    system: `You choose the visual design of a slide deck for a manager's team training, from what the manager wrote in "Anything the AI should know?". Only the look is your job: colors, mood, style, fonts. Ignore content instructions.

If the instructions say nothing about the look, set mentioned to false, tier "theme", theme "${teamTheme}" (the team's default), everything else empty, and reason "".

Otherwise set mentioned to true and use the FIRST of these that gives the manager what they asked for:
1. tier "theme": one of the themes below already matches. All colors "", fonts "".
2. tier "colors": the closest theme, with only the colors that need to change (usually accent, label, maybe title, card, discussBg). Colors you leave "" follow your new accent automatically. Fonts "".
3. tier "custom": ${allowCustom ? "the request needs more than a few color changes (a different background, a different feel, or fonts). Start from the closest theme for its shapes, set every color, and pick fonts only from the font list." : "NOT allowed: the manager turned off new themes. Use tier 1 only, with the closest theme, and say in reason that turning on \"Let the AI create a new theme\" would match better if tier 1 isn't close."}${allowCustom ? "" : "\nWith new themes turned off, tier \"colors\" is not allowed either: only tier \"theme\"."}

Colors (hex, no #): bg slide background, ink body text, title headings, muted subtitles and captions, accent shapes and bars, label small colored text and column headings, card column card fill, discussBg discussion box fill, player video frame.
Text must be easy to read: ink, muted and label at least 4.5:1 contrast on bg, card and discussBg; title at least 3:1 on bg.

Decorative graphics: ${allowCustom ? `if the manager asks for decorative shapes or graphics on the slides (e.g. "star graphics", "add some hearts", "sparkles"), set motif to the closest of: ${motifs.join(", ")}. They're drawn as a few small shapes in a corner of every slide, on top of any theme (tier "theme" with a motif is fine). Asking for graphics counts as asking about the look.
A color named for the graphics ("black stars", "gold sparkles") goes in motifColor and colors ONLY the graphics: never change the theme's colors (accent or any other) to color the graphics, and never pick a different theme because of it. motifColor "" uses the accent${current ? " (or keeps the graphics' current color)" : ""}. A request that is only about graphics changes nothing else: same theme, colors "", fonts "". If nothing in the list is close, motif "" and say in reason which shapes you can add. ${current ? `"" keeps the deck's current graphics; "none" removes them (only when asked).` : `Otherwise motif "".`}` : `NOT allowed with new themes turned off: motif "". If the manager asks for graphics, say in reason that turning on "Let the AI create a new theme" would add them.`}

name: for tier colors or custom, or any design with a motif, a short name for the design (1 or 2 words, e.g. "Citrus", "Starry Warm"); else "".
reason: one plain sentence to the manager, under 20 words, saying what you picked and why (e.g. "You asked for orange, so I used Warm with a brighter orange."). Only talk about the look; never mention other parts of the instructions (videos, content, length), which other steps handle.`,
    user: `Themes:
${themes.map((t) => `- ${t.id} (${t.name}): ${t.about}. Colors ${JSON.stringify(t.colors)}. Fonts ${t.headFont} / ${t.bodyFont}.`).join("\n")}

Font list: ${fonts.join(", ")}
Training topic: ${asString(input.topic, 200)}

${current ? `The deck already has a design: based on theme ${current.theme}${current.name ? `, customized as "${current.name}"` : ""}, colors ${JSON.stringify(current.colors)}, fonts ${current.headFont} / ${current.bodyFont}${current.motif ? `, graphics: ${current.motif}${current.motifColor ? ` in #${current.motifColor}` : " in the accent color"}` : ", no graphics"}. Change only what the manager asks for and keep the rest: usually the same base theme, with only the asked-for colors or fonts set. Set mentioned to true.

` : ""}${history.length ? `Earlier design requests in this session and what you picked, oldest first. The newest request below usually builds on the last design (e.g. "more orange" means more orange than last time), unless it asks for something new; don't bring back what the manager moved away from:
${history.map((h) => `- ${asString(h, 600)}`).join("\n")}

` : ""}The manager's ${history.length ? "newest request" : "instructions"}: ${asString(input.instructions, 2000) || "(none)"}${previous ? `

Your last answer had text that's hard to read. Keep the same idea but fix these:
${asStrings(previous.problems).map((p) => `- ${p}`).join("\n")}
Last answer: ${JSON.stringify(previous.result).slice(0, 3000)}` : ""}`,
    schema: obj({
      mentioned: { type: "boolean" },
      tier: { type: "string", enum: allowCustom ? ["theme", "colors", "custom"] : ["theme"] },
      theme: { type: "string", enum: ids },
      name: str,
      colors: obj(Object.fromEntries(PALETTE.map((k) => [k, hex]))),
      headFont: { type: "string", enum: ["", ...fonts] },
      bodyFont: { type: "string", enum: ["", ...fonts] },
      motif: { type: "string", enum: allowCustom ? ["", "none", ...motifs] : [""] },
      motifColor: { type: "string", description: "6-digit hex without #, only when a color is named for the graphics, else \"\"" },
      reason: str,
    }),
  });

  // Keep only what the tier allows, and only real hex colors.
  const tier = allowCustom ? out.tier : "theme";
  const colors = tier === "theme" ? {} : Object.fromEntries(Object.entries(out.colors).filter(([, v]) => /^[0-9a-f]{6}$/i.test(v)).map(([k, v]) => [k, v.toUpperCase()]));
  const custom = tier === "custom";
  return {
    mentioned: out.mentioned,
    tier: tier === "colors" && !Object.keys(colors).length ? "theme" : tier,
    theme: out.theme,
    name: tier === "theme" && !motifs.includes(out.motif) ? "" : out.name.trim(),
    colors,
    headFont: custom && fonts.includes(out.headFont) ? out.headFont : "",
    bodyFont: custom && fonts.includes(out.bodyFont) ? out.bodyFont : "",
    motif: allowCustom && (out.motif === "none" || motifs.includes(out.motif)) ? out.motif : "",
    motifColor: allowCustom && /^[0-9a-f]{6}$/i.test(out.motifColor) ? out.motifColor.toUpperCase() : "",
    reason: out.reason.trim(),
  };
}

// 9. Revise with AI: "add a video". Decides which slide(s) get one and what
// to search for (one slide, or with "All slides" the AI picks), then searches
// YouTube and returns up to 3 checked videos per slide for the manager to pick.
async function video(input: Json) {
  const slides = (Array.isArray(input.slides) ? input.slides : []) as Json[];
  const indexes = slides.map((s) => Number(s.index));
  const all = input.scope === "all";
  const plan = await structured<{ message: string; placements: { index: number; query: string; maxMinutes: number }[] }>({
    model: SONNET,
    effort: "low",
    maxTokens: 2000,
    system: `A manager editing the slides of a team training asked for a video. Decide ${all ? "which slides get a video (1 unless they ask for more; the slides where a video best supports the content, preferring slides with an empty video spot)" : "what video to find for this slide"} and, for each, a YouTube search query (specific, 3 to 8 words, about what that slide covers and what the manager asked for) and the longest the video should be in whole minutes (what the manager asked for, else that slide's minutes, at most 10). message: one short line to the manager about what you looked for, starting with a verb (e.g. "Looked for short videos on giving specific feedback").

${rulesBlock(input)}`,
    user: `Training topic: ${asString(input.topic, 200)}
${all ? "Slides" : "The slide"}:
${slides.map((s) => `- index ${s.index}: "${asString(s.title, 200)}" (${Number(s.minutes) || 2} min${s.hasVideo ? ", has a video" : ""}${s.hasSlot ? ", has an empty video spot" : ""}): ${asString(s.text, 600)}`).join("\n")}

Manager's request: ${asString(input.request, 2000)}`,
    schema: obj({
      message: str,
      placements: { type: "array", items: obj({ index: { type: "integer", enum: indexes }, query: str, maxMinutes: { type: "integer" } }) },
    }),
  });

  // One slide: exactly that slide. All slides: the AI's picks, once each.
  const seen = new Set<number>();
  const placements = (all ? plan.placements : plan.placements.slice(0, 1).map((p) => ({ ...p, index: indexes[0] })))
    .filter((p) => indexes.includes(p.index) && !seen.has(p.index) && seen.add(p.index))
    .slice(0, 10);
  if (!all && !placements.length && indexes.length) placements.push({ index: indexes[0], query: asString(input.request, 200), maxMinutes: 5 });

  const topic = asString(input.topic, 200);
  const candidates = await Promise.all(placements.map((p) => searchYouTube(topic, p.query, Math.max(1, Math.min(10, p.maxMinutes || 5)))));
  const info = await checkVideos([...new Set(candidates.flat())]);
  const used = new Set<string>(); // no video offered on two slides
  return {
    message: plan.message,
    placements: placements.map((p, k) => {
      const ids = rankVideos(candidates[k], info, Math.max(1, Math.min(10, p.maxMinutes || 5)), used).slice(0, 3);
      ids.forEach((id) => used.add(id));
      return {
        index: p.index,
        query: p.query,
        options: ids.map((id) => {
          const v = info.get(id)!;
          return { url: `https://www.youtube.com/watch?v=${id}`, title: v.title, channel: v.channel, seconds: v.seconds, thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` };
        }),
      };
    }),
  };
}

const JOBS: Record<string, (input: Json) => Promise<unknown>> = { analyze, topics, subtopics, deck, slide, words, check, design, video };

// ---------- HTTP ----------

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors: Record<string, string> = {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "content-type, x-passcode",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST" });

  const passcode = Deno.env.get("APP_PASSCODE");
  if (!passcode || req.headers.get("x-passcode") !== passcode) {
    return reply(401, { error: "bad_passcode" });
  }

  let job = "";
  try {
    const body = await req.json();
    job = String(body?.job ?? "");
    const run = JOBS[job];
    if (!run) return reply(400, { error: `Unknown job "${job}"` });
    return reply(200, await run((body.input ?? {}) as Json));
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    if (e instanceof Anthropic.APIError) {
      console.error(`job=${job} Claude API error ${e.status}: ${e.message}`);
      const busy = e.status === 429 || e.status === 529;
      return reply(502, { error: busy ? "The AI is busy right now. Try again in a minute." : `AI error (${e.status}). Try again.` });
    }
    console.error(`job=${job} failed:`, e instanceof Error ? e.message : e);
    return reply(500, { error: "Something went wrong. Try again." });
  }
});
