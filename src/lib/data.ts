// Demo data for the prototype: a campus IT help desk. There is no database,
// so the team, its goals, profiles, the team summary and past trainings are
// demo data. The AI
// steps call Claude through src/lib/ai.tsx; the templates below are only
// used as a fallback when the AI can't be reached.

import type { CheckInAnalysis } from "./ai";
import type { DeckSlide } from "./deck";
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

// A new training saved partway through the wizard, before any slides exist
// ("Save as draft"). Opening it again restores the wizard where it was left.
export type TrainingSetup = {
  id: string;
  savedAt: string; // ISO time
  step: number; // wizard step, 0..5
  topics: { title: string; why: string }[];
  picked: number; // index into topics, or -1 for custom
  custom: string;
  topicAsk: string;
  minutes: number;
  contents: ContentId[];
  subtopics: { id: string; title: string; minutes: number }[] | null;
  subsFor: string;
  instructions: string;
  useSurvey: boolean;
  allowCustom: boolean;
  videoCount: number | null;
};

export function setupTopic(s: TrainingSetup) {
  return (s.picked === -1 ? s.custom.trim() : s.topics[s.picked]?.title) || "Untitled training";
}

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

// The demo team: the campus Tech Help Desk, student techs and staff who
// answer the IT help line, the walk-in desk and the ticket queue. The story
// across the semester: tickets got lost between shifts until the handoff
// training (Nov 4), and finals week is now wearing down everyone's patience.
//
// The team has 3 members and the manager sees a week's summary once 3 have
// responded. Two teammates have already answered this week; the demo user's
// survey is the third, so submitting it builds this week's summary and adds
// this week's point to each goal's ratings (see rollUpWeek).

export const weekLabels = ["Oct 19", "Oct 26", "Nov 2", "Nov 9", "Nov 16", "Nov 23", "Nov 30", "Dec 7"];

export const initialGoals: Goal[] = [
  // Midterm rush in late October, back on track, then finals week hits.
  { id: "g1", kind: "goal", title: "First reply within 4 hours", description: "Every ticket gets a first reply within 4 working hours", history: [3.6, 3.1, 3.0, 3.4, 3.6, 3.7, 3.5] },
  // Climbs after the handoff training on Nov 4.
  { id: "g2", kind: "goal", title: "No ticket lost at shift change", description: "Every open ticket has a handoff note before your shift ends", history: [2.4, 2.3, 2.6, 3.3, 3.6, 3.8, 3.9] },
  // Slides as finals get closer: the reason for the training this week.
  { id: "g3", kind: "core value", title: "Patient with every caller", description: "No question is too basic, even at 4:55 on a Friday", history: [4.1, 4.0, 3.9, 4.0, 3.8, 3.6, 3.3] },
  // Low all semester: the next training topic waiting to happen.
  { id: "g4", kind: "core value", title: "Ask before you guess", description: "Check with a teammate before trying a fix you're not sure of", history: [2.8, 2.9, 2.8, 2.9, 2.7, 2.6, 2.9] },
];

// Sam's other team. Members rate its goals in the same weekly survey.
export const otherTeam = {
  name: "Residence Hall Network Crew",
  goals: [{ id: "rh1", kind: "goal", title: "Dorm network tickets closed in 2 days", description: "", history: [] }] as Goal[],
};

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
  name: "Tech Help Desk",
  description: "Student techs and staff on the campus IT help line, the walk-in desk in the library and the ticket queue.",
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
  name: "Renee Alvarez",
  email: "renee.alvarez@example.edu",
  phone: "(555) 201-4400",
  slack: "https://example.slack.com/team/renee",
  show: { email: true, phone: true, slack: false },
  teams: [
    { id: "t1", name: "Tech Help Desk", role: "Manager" },
    { id: "t2", name: "IT Service Leads", role: "Member" },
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
  email: "sam.ortiz@example.edu",
  phone: "",
  teams: [
    { id: "t1", name: "Tech Help Desk", manager: "Renee Alvarez" },
    { id: "t2", name: otherTeam.name, manager: "Keisha Grant" },
  ],
};

export const initialMembers: Member[] = [
  { id: "m1", name: "Marcus Chen", status: "joined" },
  { id: "m2", name: "Aaliyah Brooks", status: "joined" },
  { id: "m3", name: "Sam Ortiz", status: "joined" },
];

export type TeamSummary = { wins: string[]; friction: string[]; issues: string[]; topNeed: string };

/** One member's response as it's kept: the AI's summary of it plus their ratings (goal id -> 1..5). */
export type WeekResponse = Pick<CheckInAnalysis, "wins" | "friction" | "issues" | "trainingNeeds"> & { ratings: Record<string, number> };

// The two teammates who already answered this week's survey.
export const teammateResponses: WeekResponse[] = [
  {
    wins: ["Handoff notes are a habit now; nothing got lost over break"],
    friction: ["The walk-in line doubled once finals started"],
    issues: ["Picking up extra finals shifts and running on empty"],
    trainingNeeds: ["Pacing ourselves through finals shifts"],
    ratings: { g1: 3, g2: 4, g3: 3, g4: 3 },
  },
  {
    wins: ["The laptop loaner checklist sped up walk-ins"],
    friction: ["Calls about the Canvas outage got short, rushed answers"],
    issues: [],
    trainingNeeds: ["Staying patient with stressed students"],
    ratings: { g1: 3, g2: 4, g3: 3, g4: 3 },
  },
];

// Fewest ratings a goal needs in a week before its average is shown.
const MIN_RATINGS = 3;

function unique(lists: string[][], max: number) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of lists.flat()) {
    const k = s.trim().toLowerCase();
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(s.trim());
    }
  }
  return out.slice(0, max);
}

// "Staying patient" -> "staying patient", but "VPN setup" stays as is.
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/**
 * This week's team summary and goal ratings from everyone's responses,
 * newest (the demo user's) first so their points lead each list. Each
 * goal's history gets this week's average when enough people rated it.
 */
export function rollUpWeek(responses: WeekResponse[], goals: Goal[]): { summary: TeamSummary; goals: Goal[] } {
  const need = responses.flatMap((r) => r.trainingNeeds).find((s) => s.trim());
  const summary: TeamSummary = {
    wins: unique(responses.map((r) => r.wins), 4),
    friction: unique(responses.map((r) => r.friction), 4),
    issues: unique(responses.map((r) => r.issues), 3),
    topNeed: need ? lowerFirst(need.trim()) : "nothing stood out this week",
  };
  const rated = goals.map((g) => {
    if (g.archived) return g;
    const scores = responses.map((r) => r.ratings[g.id]).filter((v): v is number => typeof v === "number");
    if (scores.length < MIN_RATINGS) return g;
    const avg = Math.round((scores.reduce((x, y) => x + y, 0) / scores.length) * 10) / 10;
    return { ...g, history: [...g.history, avg] };
  });
  return { summary, goals: rated };
}

// Past weekly summaries, newest first. This week's is made when the demo
// user's survey comes in (rollUpWeek). `week` is the Monday the survey week
// starts (ISO date).
export const weeklySummaries: (TeamSummary & { week: string })[] = [
  {
    week: "2026-11-30",
    wins: ["Fresh handoff notes made the first Monday back easy to pick up"],
    friction: ["Everyone coming back from break needed a Wi-Fi reset at once", "Nobody was sure when a ticket should go to Tier 2"],
    issues: [],
    topNeed: "knowing when to escalate to Tier 2",
  },
  {
    week: "2026-11-23",
    wins: ["A handoff note warned the morning shift about the library printer outage"],
    friction: ["People are guessing at fixes for the new VPN instead of asking"],
    issues: ["An account was reset over the phone without checking ID"],
    topNeed: "asking a teammate before guessing at a fix",
  },
  {
    week: "2026-11-16",
    wins: ["The handoff training stuck: almost every open ticket had a note"],
    friction: ["Students keep asking us to install software on personal laptops, and saying no feels awkward"],
    issues: [],
    topNeed: "saying no to requests we can't support",
  },
  {
    week: "2026-11-09",
    wins: ["The midterm rush is over and the queue is back under 30 tickets"],
    friction: ["Some handoff notes were missing the ticket number"],
    issues: ["The night shift feels out of the loop on decisions"],
    topNeed: "complete handoff notes between shifts",
  },
];

export const topicSuggestions = [
  { title: "Knowing when to escalate to Tier 2", why: "unclear escalation came up in two of the last three weeks" },
  { title: "Living our value: Ask before you guess", why: "this value has been the lowest rated all semester" },
  { title: "Pacing yourself through finals shifts", why: "people mentioned extra shifts and running on empty this week" },
  { title: "Checking ID before every account reset", why: "an account was reset without checking ID last month" },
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

// ---------- demo trainings ----------
//
// Written out as full deck plans (every layout the editor offers), each in
// its own design. loadDeck (deckStore.ts) builds the .pptx from these the
// first time a demo training is opened.

const handoffs: DeckSlide[] = [
  {
    layout: "title", kind: "intro", title: "Handing off a shift without losing tickets", kicker: "Team discussion · 10 min",
    subtitle: "Why tickets slip at 5 PM · A three-line note · Practice",
    notes: "This came straight out of the check-ins: tickets keep getting lost between the evening and morning shifts. Nobody's in trouble; we're fixing the system.", minutes: 1,
  },
  {
    layout: "bullets", kind: "idea", title: "Where tickets slip",
    bullets: ["Evening shift starts and nobody knows what's half done", "The ticket just says \"working on it\"", "The student calls back and has to start over"],
    prompt: "Which ticket from last week would you have wanted a note on?",
    notes: "Ask for one or two real examples. Keep names out of it; talk about the ticket, not who had it.", minutes: 2,
  },
  {
    layout: "cols", kind: "idea", title: "What a good handoff note looks like",
    left: { heading: "Before", bullets: ["\"Printer issue, see me\"", "No ticket number", "No next step"] },
    right: { heading: "After", bullets: ["#4821: Library 2F printer jams on tray 2", "Tried: reseated tray, cleared the queue", "Next: call Facilities if it jams again"] },
    notes: "Read both out loud. Point out the three parts of the good note: what's wrong, what you tried, what's next.", minutes: 3,
  },
  {
    layout: "question", kind: "discussion", kicker: "Talk it over",
    title: "What's the one thing you always want to know when you pick up someone else's ticket?",
    notes: "Go around the room. Write the answers on the whiteboard; they become our checklist.", minutes: 2,
  },
  {
    layout: "bullets", kind: "wrap-up", title: "Starting this week",
    bullets: ["Every open ticket gets a note before you clock out", "What's wrong, what you tried, what's next", "Not sure? Ask the next shift before you leave"],
    notes: "Thank everyone. Say you'll check in on how it's going in two weeks.", minutes: 2,
  },
];

const finals: DeckSlide[] = [
  {
    layout: "title", kind: "intro", title: "Calm help for a panicking student", kicker: "Team discussion · 15 min",
    subtitle: "Finals week edition",
    notes: "Finals week is rough on everyone, us included. Patience came up as our lowest rating this week, so let's give ourselves some tools.", minutes: 1,
  },
  {
    layout: "bullets", kind: "idea", title: "What finals week sounds like at the desk",
    bullets: ["\"My laptop died and my paper is due at midnight\"", "\"Canvas ate my exam submission\"", "\"I've been on hold for twenty minutes\""],
    prompt: "What's the hardest call or walk-in you've had this month?",
    notes: "Let people vent for a minute. It helps to hear that everyone's getting these.", minutes: 3,
  },
  {
    layout: "statement", kind: "idea", title: "Calm them down first. Fix the laptop second.",
    notes: "Pause on this one. A student who feels heard is much easier to help.", minutes: 1,
  },
  {
    layout: "video", kind: "video", title: "Watch: the difference between empathy and sympathy",
    video: { title: "Brené Brown on Empathy", url: "https://www.youtube.com/watch?v=1Evwgu369Jw" },
    notes: "About 3 minutes. Afterward ask: where do we slip into \"at least...\" answers at the desk?", minutes: 3,
  },
  {
    layout: "cols", kind: "idea", title: "Same call, two ways",
    left: { heading: "Sounds rushed", bullets: ["\"Did you try restarting it?\"", "\"That's a Canvas problem, not us\"", "Typing while they're still talking"] },
    right: { heading: "Sounds calm", bullets: ["\"Okay, let's get your paper back first\"", "\"I'll stay with you until it's submitted\"", "Repeat back what they told you"] },
    notes: "Ask someone to read the left side in their best rushed voice, then the right side. It's funny, and it sticks.", minutes: 3,
  },
  {
    layout: "question", kind: "scenario", kicker: "Scenario",
    title: "A student is crying at the walk-in desk: their thesis won't open and it's due in an hour. What do you say first?",
    notes: "Take two or three answers. Good ones name the deadline and start on the file, not the laptop.", minutes: 2,
  },
  {
    layout: "bullets", kind: "wrap-up", title: "Takeaways",
    bullets: ["Say the deadline out loud so they know you heard it", "Rescue the file before you fix the laptop", "Line backing up? Tag a teammate, don't rush the student"],
    notes: "Remind everyone to take their breaks this week. Thank them for carrying finals.", minutes: 2,
  },
];

const sayingNo: DeckSlide[] = [
  {
    layout: "title", kind: "intro", title: "Saying no without shutting the door", kicker: "Team discussion · 10 min",
    subtitle: "Install requests · Account favors · What we can offer instead",
    notes: "We say no a lot: it's part of the job. This is about saying it so the person still leaves with help.", minutes: 1,
  },
  {
    layout: "bullets", kind: "idea", title: "Requests we can't do",
    bullets: ["Installing software on a personal laptop", "Resetting a password without seeing an ID", "Fixing a phone the university doesn't own"],
    prompt: "Which of these do you get asked most?",
    notes: "Quick show of hands for each one.", minutes: 2,
  },
  {
    layout: "statement", kind: "idea", title: "\"No, but here's what I can do\" beats a plain no.",
    notes: "This is the whole training in one line.", minutes: 1,
  },
  {
    layout: "cols", kind: "idea", title: "Closing the door vs. keeping it open",
    left: { heading: "Closes it", bullets: ["\"That's not our policy.\"", "\"We can't help with that.\""] },
    right: { heading: "Keeps it open", bullets: ["\"I can't install it, but the software portal has it free.\"", "\"Bring your ID by and I'll reset it in two minutes.\""] },
    notes: "Ask the team for one more \"keeps it open\" line for a request they get often.", minutes: 2,
  },
  {
    layout: "question", kind: "scenario", kicker: "Scenario",
    title: "A professor asks you to skip the ID check because they're \"in a hurry.\" What do you say?",
    notes: "The rule doesn't bend, even for faculty. Look for answers that are firm and still friendly.", minutes: 2,
  },
  {
    layout: "bullets", kind: "wrap-up", title: "Try this week",
    bullets: ["Say what you can do in the same breath as no", "Point to the self-service page or the right office", "Never skip the ID check, even for faculty"],
    notes: "Ask everyone to notice one no they gave this week and how it landed.", minutes: 2,
  },
];

/** The deck plan behind each demo training, by training id. */
export const sampleDecks: Record<string, DeckSlide[]> = {
  "demo-handoffs": handoffs,
  "demo-finals": finals,
  "demo-saying-no": sayingNo,
};

// The slide summaries the rest of the app shows before the deck is opened.
const summary = (plan: DeckSlide[]): Slide[] =>
  plan.map((s) => ({
    kind: s.kind,
    title: s.title,
    bullets: s.bullets ?? [...(s.left?.bullets ?? []), ...(s.right?.bullets ?? [])],
    ...(s.prompt ? { prompt: s.prompt } : {}),
    ...(s.video ? { videoTitle: s.video.title, videoUrl: s.video.url } : {}),
    notes: s.notes,
    minutes: s.minutes,
  }));

export const initialTrainings: Training[] = [
  {
    id: "demo-handoffs", topic: "Handing off a shift without losing tickets", minutes: 10, status: "completed",
    discussionDate: "2026-11-04", sharedWithTeam: true, slides: summary(handoffs),
    theme: "warm",
  },
  {
    id: "demo-finals", topic: "Calm help for a panicking student", minutes: 15, status: "published",
    discussionDate: "2026-12-09", sharedWithTeam: false, slides: summary(finals),
    // A custom design on Bold: midnight purple, a sky-blue accent, other fonts and moon graphics.
    theme: "bold",
    design: {
      name: "Late Night Lab",
      colors: { bg: "1A1433", card: "2A2150", discussBg: "2A2150", accent: "9FD8FF", label: "9FD8FF", muted: "CFC8E8", player: "000000" },
      headFont: "Franklin Gothic Medium",
      bodyFont: "Segoe UI",
      motif: "moon",
      motifColor: "F5E6A8",
    },
    transition: "fade",
  },
  {
    id: "demo-saying-no", topic: "Saying no without shutting the door", minutes: 10, status: "draft",
    sharedWithTeam: false, slides: summary(sayingNo),
    // A custom design on Playful: school blue instead of coral, with gold stars.
    theme: "playful",
    design: {
      name: "Campus Spirit",
      colors: { accent: "2F6FDB", label: "1F55B3", discussBg: "E3EDFF", player: "2F6FDB" },
      motif: "star",
      motifColor: "F2B705",
    },
    transition: "split",
  },
];

export function formatDate(iso?: string) {
  if (!iso) return "Not set";
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// This survey week, as the Monday it starts.
export const currentWeekStart = "2026-12-07";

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

// ---------- demo data sets ----------
//
// The demo can show more than one made-up team. Everything team-specific
// lives in a DataSet; the store keeps which one is showing, and switching
// starts that set fresh (src/lib/dataSets.ts lists them all).

export type DataSet = {
  id: string;
  label: string; // shown in the account menu
  goals: Goal[];
  otherTeam: { name: string; goals: Goal[] };
  team: TeamSetup;
  managerProfile: ManagerProfile;
  memberProfile: MemberProfile;
  members: Member[];
  teammateResponses: WeekResponse[];
  weeklySummaries: (TeamSummary & { week: string })[];
  topicSuggestions: { title: string; why: string }[];
  decks: Record<string, DeckSlide[]>;
  trainings: Training[];
};

export const helpdeskData: DataSet = {
  id: "helpdesk",
  label: "Campus help desk",
  goals: initialGoals,
  otherTeam,
  team: initialTeamSetup,
  managerProfile: initialManagerProfile,
  memberProfile: initialMemberProfile,
  members: initialMembers,
  teammateResponses,
  weeklySummaries,
  topicSuggestions,
  decks: sampleDecks,
  trainings: initialTrainings,
};

/** Slide summaries for a demo deck plan, for a data set's trainings list. */
export const deckSummary = summary;
