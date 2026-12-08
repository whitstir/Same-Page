// Sample data for the prototype. There is no database, so the team, its
// goals, profiles, the team summary and past trainings are sample data. The AI
// steps call Claude through src/lib/ai.tsx; the templates below are only
// used as a fallback when the AI can't be reached.

import type { CustomDesign, ThemeId, TransitionId } from "./themes";

export type Goal = {
  id: string;
  kind: "goal" | "core value";
  title: string;
  description: string;
  archived?: boolean;
  history: number[]; // weekly team average, oldest first
};

export type Member = { id: string; name: string; status: "joined" | "invite pending" };

export type ContactChannel = "email" | "phone" | "slack" | "link";

export type Slide = {
  kind: "intro" | "idea" | "discussion" | "scenario" | "activity" | "video" | "wrap-up";
  title: string;
  bullets: string[];
  prompt?: string;
  videoTitle?: string;
  videoUrl?: string;
  notes: string;
  minutes: number;
  custom?: boolean; // the AI changed this slide's design (a theme change would replace it)
};

export type TrainingStatus = "draft" | "published" | "completed";

export type Training = {
  id: string;
  topic: string;
  minutes: number;
  status: TrainingStatus;
  discussionDate?: string; // yyyy-mm-dd
  sharedWithTeam: boolean; // manager approved sharing the slides after the discussion
  // Summaries of the slides (titles, notes, minutes). The slides themselves
  // are the training's .pptx file, stored by src/lib/deckStore.ts.
  slides: Slide[];
  theme?: ThemeId; // unset: the team's default theme
  design?: CustomDesign; // the AI's custom colors and fonts on top of `theme`
  transition?: TransitionId | "original";
  source?: "generated" | "uploaded";
  notice?: string; // shown once in the editor after generating, e.g. a missing video
};

// Rules the AI follows for every training unless the manager's instructions
// for one training say otherwise. Edited in Team settings.
export type AiRule = { id: string; text: string; on: boolean; builtIn: boolean };

export const defaultRules: AiRule[] = [
  { id: "voice", text: "Write like a manager talking to their own team: short, casual, contractions are fine. Skip buzzwords like leverage, foster, empower or synergy." },
  { id: "bullet-count", text: "Use as many bullets as the slide needs, but keep it easy to read." },
  { id: "bullet-length", text: "Keep each bullet under 12 words. Short sentences are fine." },
  { id: "bullet-style", text: "Use a checklist or numbered steps, whichever fits the topic." },
  { id: "notes", text: "Every slide gets speaker notes: what to say, what to ask, and about how long to spend." },
  { id: "questions", text: "Discussion questions are open-ended, never yes/no." },
  { id: "scenarios", text: "Scenarios feel like our team's real work but never point at a real person." },
  { id: "time", text: "Slide times add up to the training length." },
  { id: "layouts", text: "Vary the layouts so no two slides in a row look the same." },
].map((r) => ({ ...r, on: true, builtIn: true }));

export const team = { name: "Product Design", manager: "Jordan Lee", size: 9 };

export const weekLabels = ["Sep 28", "Oct 5", "Oct 12", "Oct 19", "Oct 26", "Nov 2", "Nov 9", "Nov 16"];

export const initialGoals: Goal[] = [
  { id: "g1", kind: "goal", title: "Ship the Q1 launch", description: "Design handed off for every launch screen by Feb 1", history: [3.0, 3.1, 3.3, 3.2, 3.4, 3.5, 3.5, 3.6] },
  { id: "g5", kind: "goal", title: "Launch design system v2", description: "Every product team using the new components by March", history: [2.6, 2.8, 2.9, 3.0, 3.0, 3.1, 3.1, 3.3] },
  { id: "g6", kind: "goal", title: "Two-day review turnaround", description: "Design reviews answered within two working days", history: [2.7, 2.8, 2.9, 3.0, 3.1, 3.0, 3.0, 3.0] },
  { id: "g7", kind: "goal", title: "Run user tests every sprint", description: "At least five sessions per two-week sprint", history: [3.0, 3.0, 2.9, 2.9, 2.8, 2.8, 2.8, 2.6] },
  { id: "g8", kind: "goal", title: "Accessibility audit on every screen", description: "WCAG AA checks before handoff", history: [2.8, 2.8, 2.9, 2.9, 3.0, 3.0, 3.0, 3.1] },
  { id: "g2", kind: "core value", title: "Communicate openly", description: "Say what you think, early and kindly", history: [3.4, 3.3, 3.1, 3.0, 2.9, 3.0, 3.1, 3.1] },
  { id: "g3", kind: "core value", title: "Give useful feedback", description: "About the work, specific, and actionable", history: [3.2, 3.0, 2.6, 2.4, 2.5, 2.7, 2.8, 2.8] },
  { id: "g4", kind: "core value", title: "Own our work", description: "Follow through on what we commit to", history: [4.0, 4.1, 4.0, 4.2, 4.1, 4.2, 4.3, 4.2] },
  { id: "g9", kind: "core value", title: "Assume good intent", description: "Read feedback as being about the work", history: [3.5, 3.5, 3.6, 3.6, 3.6, 3.7, 3.6, 3.7] },
  { id: "g10", kind: "core value", title: "Protect focus time", description: "Keep meeting-free afternoons free", history: [2.9, 3.0, 3.0, 3.1, 3.1, 3.1, 3.1, 3.4] },
];

export type TeamSetup = {
  name: string;
  description: string;
  surveyOpens: string;
  surveyCloses: string;
  reminder: string;
  theme: ThemeId; // default slide theme for new trainings
  rules: AiRule[];
};

export const initialTeamSetup: TeamSetup = {
  name: "Product Design",
  description: "Designers working on the Q1 launch and the design system.",
  surveyOpens: "Monday, 9 AM",
  surveyCloses: "Friday, 5 PM",
  reminder: "Email on the day it opens",
  theme: "clean",
  rules: defaultRules,
};

export const surveyOpenOptions = ["Monday, 9 AM", "Tuesday, 9 AM", "Friday, 9 AM"];
export const surveyCloseOptions = ["Thursday, 5 PM", "Friday, 5 PM", "Sunday, 5 PM"];
export const reminderOptions = ["Email on the day it opens", "Email the day before it closes", "No reminder"];

export type ManagerProfile = {
  name: string;
  email: string;
  phone: string;
  slack: string;
  show: { email: boolean; phone: boolean; slack: boolean };
  teams: { id: string; name: string; role: "Manager" | "Member" }[];
};

export const initialManagerProfile: ManagerProfile = {
  name: "Jordan Lee",
  email: "jordan@example.com",
  phone: "(555) 201-4400",
  slack: "https://example.slack.com/team/jordan",
  show: { email: true, phone: false, slack: true },
  teams: [
    { id: "t1", name: "Product Design", role: "Manager" },
    { id: "t2", name: "Launch squad", role: "Member" },
  ],
};

export type MemberProfile = {
  name: string;
  email: string;
  phone: string;
  teams: { id: string; name: string; manager: string }[];
};

export const initialMemberProfile: MemberProfile = {
  name: "Sam Ortiz",
  email: "sam@example.com",
  phone: "",
  teams: [
    { id: "t1", name: "Product Design", manager: "Jordan Lee" },
    { id: "t2", name: "Launch squad", manager: "Avery Cole" },
  ],
};

export const initialMembers: Member[] = [
  { id: "m1", name: "Alex Kim", status: "joined" },
  { id: "m2", name: "Priya Shah", status: "joined" },
  { id: "m3", name: "Sam Ortiz", status: "joined" },
  { id: "m4", name: "Dana Wright", status: "joined" },
  { id: "m5", name: "Chris Park", status: "joined" },
  { id: "m6", name: "Morgan Lee", status: "joined" },
  { id: "m7", name: "Taylor Reed", status: "joined" },
  { id: "m8", name: "Jamie Fox", status: "joined" },
  { id: "m9", name: "riley@example.com", status: "invite pending" },
];

export const teamSummary = {
  wins: ["Design reviews felt faster and more focused", "People felt supported during the launch push"],
  friction: ["Handoffs to engineering are unclear", "Feedback in meetings sometimes feels personal"],
  issues: ["Several people mentioned workload in the last two weeks of the quarter"],
  topNeed: "giving and receiving feedback",
};

// Demo history of past weekly summaries, newest first. The first is this week's.
// `week` is the Monday the survey week starts (ISO date).
export const weeklySummaries = [
  { week: "2026-11-16", ...teamSummary },
  {
    week: "2026-11-09",
    wins: ["The new review checklist cut back-and-forth on specs", "Two people said pairing sessions helped them get unstuck"],
    friction: ["Feedback rounds ran long", "Some engineering questions waited a day for an answer"],
    issues: ["Quarter-end deadlines are starting to stack up"],
    topNeed: "keeping feedback rounds short",
  },
  {
    week: "2026-11-02",
    wins: ["The launch kickoff gave everyone a clear picture of the plan"],
    friction: ["Specs changed after handoff without notice", "Meeting notes weren't shared"],
    issues: ["One person felt left out of a design decision"],
    topNeed: "sharing decisions with the whole team",
  },
  {
    week: "2026-10-26",
    wins: ["Design critique felt respectful and useful", "Handoff docs were clearer than last month"],
    friction: ["Too many meetings on Tuesday and Wednesday"],
    issues: ["Workload is uneven across the team"],
    topNeed: "protecting focus time",
  },
  {
    week: "2026-10-19",
    wins: ["People helped each other finish the audit on time"],
    friction: ["Unclear who owns the icon library"],
    issues: [],
    topNeed: "clear ownership of shared work",
  },
];

export const topicSuggestions = [
  { title: "Giving feedback that lands", why: "feedback in meetings came up as feeling personal several times this week" },
  { title: "Clean handoffs to engineering", why: "unclear handoffs are the most repeated friction point" },
  { title: "Protecting focus time at quarter end", why: "workload was raised as an issue in the last two weeks" },
  { title: "Living our value: Communicate openly", why: "this value has the lowest weekly rating trend" },
];

export const contentOptions = [
  { id: "intro", label: "Intro / pre-reading slide" },
  { id: "idea", label: "Key-idea slides" },
  { id: "discussion", label: "Discussion questions" },
  { id: "activity", label: "Group activity" },
  { id: "scenario", label: "Short scenario to discuss" },
  { id: "video", label: "YouTube video links" },
  { id: "wrap-up", label: "Wrap-up with takeaways" },
] as const;

export type ContentId = (typeof contentOptions)[number]["id"];

/** Most video slides a training can hold: one per 2 minutes, at least 1.
 * The AI function uses the same rule (supabase/functions/ai/index.ts). */
export const videoLimit = (minutes: number) => Math.max(1, Math.floor(minutes / 2));

const numberWords: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/** How many videos the instructions ask for ("include 2 videos", "three YouTube videos"), or null. */
export function videosAsked(instructions: string): number | null {
  const m = instructions.toLowerCase().match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:[a-z-]+\s+){0,2}videos?\b/);
  if (!m) return null;
  const n = numberWords[m[1]] ?? Number(m[1]);
  return n > 0 ? n : null;
}

export function suggestSubtopics(topic: string, minutes: number) {
  const parts = [
    `Why "${topic.toLowerCase()}" matters for us`,
    "What good looks like",
    "Scenario from a week like ours",
    "Takeaways and one thing to try this week",
  ];
  const each = Math.max(1, Math.round(minutes / parts.length));
  return parts.map((title, i) => ({
    title,
    minutes: i === parts.length - 1 ? Math.max(1, minutes - each * (parts.length - 1)) : each,
  }));
}

// Stand-in for the training-generation call.
export function generateDeck(
  topic: string,
  minutes: number,
  contents: ContentId[],
  subtopics: { title: string; minutes: number }[],
): Slide[] {
  const has = (c: ContentId) => contents.includes(c);
  const slides: Slide[] = [];
  if (has("intro"))
    slides.push({
      kind: "intro",
      title: topic,
      bullets: ["Why we're talking about this", `About ${minutes} minutes`, "No wrong answers"],
      notes: "Welcome everyone. Explain that the topic came from the team's anonymous check-ins, not from any one person.",
      minutes: 1,
    });
  for (const s of subtopics) {
    const isScenario = /scenario/i.test(s.title);
    if (isScenario && !has("scenario")) continue;
    if (!isScenario && !has("idea") && !/takeaway/i.test(s.title)) continue;
    if (/takeaway/i.test(s.title)) continue; // added as wrap-up below
    slides.push({
      kind: isScenario ? "scenario" : "idea",
      title: s.title,
      bullets: isScenario
        ? ["A teammate shares a draft the day before a deadline", 'Someone replies, "This just doesn\'t work"', "The room goes quiet"]
        : ["One idea per slide, in plain words", "An example from work like ours", "What to try instead"],
      prompt: has("discussion") ? (isScenario ? "How could that same point be made about the work?" : "Where have you seen this go well?") : undefined,
      notes: `Spend about ${s.minutes} min here. Ask for one or two examples before moving on.`,
      minutes: s.minutes,
    });
  }
  if (has("activity"))
    slides.push({
      kind: "activity",
      title: "Try it in pairs",
      bullets: ["Pick a real piece of recent work", "Give one piece of feedback about the work", "Swap roles"],
      notes: "Two minutes per person. Walk around and listen; don't correct.",
      minutes: 3,
    });
  if (has("video"))
    slides.push({
      kind: "video",
      title: "Watch: a short talk on this topic",
      bullets: ["About 4 minutes"],
      videoTitle: "[A checked YouTube video picked by AI]",
      notes: "Play the video, then ask what stood out.",
      minutes: 4,
    });
  if (has("wrap-up"))
    slides.push({
      kind: "wrap-up",
      title: "Takeaways",
      bullets: ["Describe the work, not the person", "Be specific", "Pick one thing to try this week"],
      prompt: "What's one thing you'll try before our next check-in?",
      notes: "Go around the room for one-line answers. Thank everyone.",
      minutes: 2,
    });
  return slides;
}

const sampleDeck = (topic: string) =>
  generateDeck(topic, 10, ["intro", "idea", "discussion", "scenario", "wrap-up"], suggestSubtopics(topic, 10));

export const initialTrainings: Training[] = [
  { id: "t1", topic: "Clean handoffs to engineering", minutes: 10, status: "completed", discussionDate: "2026-11-05", sharedWithTeam: true, slides: sampleDeck("Clean handoffs to engineering") },
  { id: "t2", topic: "Running better design reviews", minutes: 10, status: "completed", discussionDate: "2026-11-12", sharedWithTeam: false, slides: sampleDeck("Running better design reviews") },
  { id: "t3", topic: "Planning the launch week", minutes: 15, status: "published", discussionDate: "2026-11-26", sharedWithTeam: false, slides: sampleDeck("Planning the launch week") },
  { id: "t4", topic: "Protecting focus time", minutes: 10, status: "completed", discussionDate: "2026-10-29", sharedWithTeam: true, slides: sampleDeck("Protecting focus time") },
  { id: "t5", topic: "Giving feedback that lands", minutes: 10, status: "draft", sharedWithTeam: false, slides: sampleDeck("Giving feedback that lands") },
];

export function formatDate(iso?: string) {
  if (!iso) return "Not set";
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// This survey week, as the Monday it starts.
export const currentWeekStart = "2026-11-16";

// A survey week as its full date range with the year, e.g. "Nov 16 – 22, 2026"
// or "Dec 28, 2026 – Jan 3, 2027" when it crosses a year.
export function formatWeek(startIso: string) {
  const start = new Date(startIso + "T12:00:00");
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const md = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const y = (d: Date) => d.getFullYear();
  if (y(start) !== y(end)) return `${md(start)}, ${y(start)} – ${md(end)}, ${y(end)}`;
  if (start.getMonth() !== end.getMonth()) return `${md(start)} – ${md(end)}, ${y(end)}`;
  return `${md(start)} – ${end.getDate()}, ${y(end)}`;
}

// Where "now" falls in the team's weekly survey window. The window is stored
// as "Monday, 9 AM" style strings (see surveyOpenOptions), and may wrap past
// Sunday (e.g. opens Friday, closes Thursday).
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEK_MIN = 7 * 24 * 60;

function weekMinute(label: string) {
  const m = label.match(/^(\w+),\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (!m) return 0;
  const day = Math.max(0, DAYS.indexOf(m[1]));
  const hour = (Number(m[2]) % 12) + (m[4].toUpperCase() === "PM" ? 12 : 0);
  return day * 24 * 60 + hour * 60 + Number(m[3] ?? 0);
}

export type SurveyWindow = { open: boolean; nextOpen: Date; closes: Date };

export function surveyWindow(team: Pick<TeamSetup, "surveyOpens" | "surveyCloses">, now = new Date()): SurveyWindow {
  const nowMin = ((now.getDay() + 6) % 7) * 24 * 60 + now.getHours() * 60 + now.getMinutes();
  const openMin = weekMinute(team.surveyOpens);
  const closeMin = weekMinute(team.surveyCloses);
  const open = openMin <= closeMin ? nowMin >= openMin && nowMin < closeMin : nowMin >= openMin || nowMin < closeMin;
  const at = (target: number) => {
    // Next time the week reaches `target`; an open window's opening is a week away.
    const ahead = (target - nowMin + WEEK_MIN) % WEEK_MIN || WEEK_MIN;
    const d = new Date(now);
    d.setSeconds(0, 0);
    d.setMinutes(d.getMinutes() + ahead);
    return d;
  };
  return { open, nextOpen: at(openMin), closes: at(closeMin) };
}

// "Mon, Dec 14 at 9 AM"
export function formatDateTime(d: Date) {
  const date = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: d.getMinutes() ? "2-digit" : undefined });
  return `${date} at ${time}`;
}

/** What's wrong with a phone number, in plain words, or null if it's fine
 * (an empty number is fine: the field is optional). Allows the usual ways of
 * writing one: +1 (801) 555-0134, 801.555.0134, +44 20 7946 0958. */
export function phoneProblem(phone: string): string | null {
  const v = phone.trim();
  if (!v) return null;
  if (!/^[+\d\s().-]+$/.test(v)) return "Use only numbers, spaces and + ( ) - . in a phone number.";
  const digits = v.replace(/\D/g, "").length;
  if (digits < 10) return "That's too short for a phone number. Include the area code, like (801) 555-0134.";
  if (digits > 15) return "That's too long for a phone number.";
  return null;
}
