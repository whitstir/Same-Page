// SamePage AI function (Supabase Edge Function, Deno).
//
// The website is static (GitHub Pages), so it can't hold the Claude API key.
// This function holds it as a Supabase secret, checks the app passcode, calls
// Claude, and returns JSON. There is no database: nothing here is stored.
//
// Secrets (set with `npx supabase secrets set ...`):
//   ANTHROPIC_API_KEY  Claude API key
//   APP_PASSCODE       shared passcode testers type into the app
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

// 4. Full deck plan (layout and words per slide), plus checked YouTube videos.
// The app draws it in the training's theme as a real .pptx.
async function deck(input: Json) {
  const topic = asString(input.topic, 200);
  const minutes = Number(input.minutes) || 10;
  const contents = asStrings(input.contents);
  const wantsVideo = contents.includes("video");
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
- video: only if the manager chose "video": exactly one slide, title like "Watch: ...". The app attaches a real, checked YouTube video, so don't invent one.

Always:
- Only include the slide types the manager chose (kind). Start with a title slide when "intro" was chosen.
- Use bullets in whatever form fits the topic: a checklist, numbered steps, or short points.
- Leave fields a layout doesn't use empty.
- Make one slide per subtopic plus any intro, video and wrap-up slides the manager chose. If the manager's instructions ask for a number of slides, or for adding or removing slides, follow that exactly (up to 20) and re-split the minutes so they still add up to the total.
- The manager's instructions for this training win over the team rules.${useSurvey ? "" : "\n- The manager turned off survey results for this training: don't use or mention the team's survey, its concerns or its data."}

${rulesBlock(input)}`,
    user: `Topic: ${topic}
Total time: ${minutes} minutes
Slide contents to include: ${contents.join(", ")}
Subtopics in order (with minutes): ${JSON.stringify(input.subtopics ?? [])}
${useSurvey ? `Anonymous team context from this week's survey: ${JSON.stringify(input.summary)}` : "Team context: not used for this training."}${managerAsk(input.instructions, "The manager's instructions for this training")}`,
    schema: obj({ slides: { type: "array", items: planSchema } }),
  });

  const [result, videos] = await Promise.all([deckPromise, wantsVideo ? findVideos(topic) : Promise.resolve([])]);

  // Attach checked videos; drop video slides we couldn't find a real video for.
  let v = 0;
  const slides: Plan[] = [];
  for (const s of result.slides) {
    if (s.layout === "video" || s.kind === "video") {
      const video = videos[v++];
      if (!video) continue;
      slides.push({ ...s, layout: "video", kind: "video", video });
    } else {
      slides.push(s);
    }
  }
  return { slides, videoNote: wantsVideo && !videos.length ? "No suitable video could be checked, so the video slide was left out." : "" };
}

// Search YouTube with Claude's web search tool, then confirm each video still
// exists with YouTube's oEmbed endpoint before it goes on a slide.
async function findVideos(topic: string): Promise<{ url: string; title: string }[]> {
  try {
    // deno-lint-ignore no-explicit-any
    const msg = (await client.beta.messages.stream({
      model: SONNET,
      max_tokens: 4000,
      ...FALLBACK,
      output_config: { effort: "low" },
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3, allowed_domains: ["youtube.com"] }],
      messages: [{
        role: "user",
        content: `Find 2 or 3 YouTube videos, ideally under 10 minutes, that a manager could play in a workplace team discussion about "${topic}". Prefer well-known speakers or educational channels. Reply with only the video URLs, best first, one per line.`,
      }],
    } as any).finalMessage()) as AnyMessage;

    const ids: string[] = [];
    const add = (url: string) => {
      const m = url.match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/);
      if (m && !ids.includes(m[1])) ids.push(m[1]);
    };
    // Claude's picks first, then anything else the search returned.
    for (const u of textOf(msg).match(/https?:\/\/\S+/g) ?? []) add(u);
    for (const b of msg.content) {
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) if (r.url) add(r.url);
    }

    const checked: { url: string; title: string }[] = [];
    for (const id of ids.slice(0, 6)) {
      const url = `https://www.youtube.com/watch?v=${id}`;
      const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      if (data?.title) checked.push({ url, title: data.title });
      if (checked.length >= 2) break;
    }
    return checked;
  } catch (e) {
    console.error("findVideos failed:", e instanceof Error ? e.message : e);
    return [];
  }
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
  name: { type: "string", description: "add: a short name for the new shape, else \"\"" },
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
${theme ? `\nThe deck uses the "${theme.name}" theme: heading font ${theme.headFont}, body font ${theme.bodyFont}, colors ${JSON.stringify(theme.colors)}. Stay within it unless the manager asks otherwise.` : "\nThis is the manager's own uploaded deck: match its existing fonts and colors unless asked otherwise."}

${rulesBlock(input)}`,
    user: `Training topic: ${asString(input.topic, 200)}
Deck outline: ${asStrings(input.outline).map((t, i) => `${i + 1}. ${t}`).join(" | ")}
This is slide ${Number(input.index) + 1}.

Slide: ${JSON.stringify(input.slide ?? {}).slice(0, 60000)}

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
Speaker notes: ${asString(input.notes, 6000)}

Manager's request: ${asString(input.request, 2000)}`,
    schema: obj({ summary: str, boxes: { type: "array", items: obj({ id: str, text: str }) }, notes: { type: ["string", "null"] } }),
  });
}

// 7. Is this message an instruction about the slides, and is it only about wording? A fast check before the
// slow slide edit, so "hi" or "name my dog" get a quick answer instead.
async function check(input: Json) {
  return await structured<{ related: boolean; wordingOnly: boolean }>({
    model: HAIKU,
    effort: "low",
    maxTokens: 200,
    system: `A manager is editing the slides of a team training in a slide editor. Decide if their message is an instruction for changing the slides: their wording, content, design, layout, colors, fonts, shapes, length, tone, order, speaker notes or timing. Short or vague edit requests count ("shorter", "more fun", "fix it", "make it pop"). Also say whether it only changes words (wording, tone, length, simpler language) or also the design (layout, colors, fonts, shapes, sizes, positions). Greetings, small talk, questions or requests about anything else don't ("hi", "pizza", "what should I do tomorrow?", "give me a name for a dog").`,
    user: `Training topic: ${asString(input.topic, 200)}
Message: ${asString(input.request, 2000)}`,
    schema: obj({
      related: { type: "boolean" },
      wordingOnly: { type: "boolean", description: "true if the request only changes words, tone or length, not layout, colors, fonts, shapes or sizes" },
    }),
  });
}

const JOBS: Record<string, (input: Json) => Promise<unknown>> = { analyze, topics, subtopics, deck, slide, words, check };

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
