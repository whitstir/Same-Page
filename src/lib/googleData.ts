// Demo data set: a pretend team at Google. Everything here is made up for
// testing the app: the team, its model ("Kestrel"), the people and their
// quotes are fictional, and nobody named here is a real employee.
//
// The story across the fall: code reviews got kinder after the Nov 4
// training, but the Kestrel model is slipping behind schedule while snack
// and café breaks keep eating focus time. Christmas break is the bright
// spot, though a few people feel behind with the holidays coming.
//
// Like the help desk set, the team has 3 members; two have answered this
// week and the demo user's survey is the third (see rollUpWeek in data.ts).

import { deckSummary, defaultRules, type DataSet } from "./data";
import type { DeckSlide } from "./deck";

const codeReview: DeckSlide[] = [
  {
    layout: "title", kind: "intro", title: "Code reviews that help, not just \"nit\"", kicker: "Team discussion · 10 min",
    subtitle: "Why one-word comments sting · A better comment · Practice",
    notes: "This came from the check-ins: review comments feel curt, and changes sit for days. Nobody's in trouble; we're fixing how we review.", minutes: 1,
  },
  {
    layout: "bullets", kind: "idea", title: "What a rough review feels like",
    bullets: ["A wall of \"nit\" with no reason", "\"Why would you do it this way?\"", "Three days of silence, then 40 comments"],
    prompt: "Which review comment stuck with you, good or bad?",
    notes: "Ask for one or two examples. Keep names out of it; talk about the comment, not who wrote it.", minutes: 2,
  },
  {
    layout: "cols", kind: "idea", title: "Same feedback, two ways",
    left: { heading: "Stings", bullets: ["\"nit\"", "\"This is wrong.\"", "\"Did you even run the tests?\""] },
    right: { heading: "Helps", bullets: ["\"Nit: a clearer name would be evalBatch\"", "\"This breaks on empty input; maybe guard here?\"", "\"Tests fail on my run; can you check?\""] },
    notes: "Read both sides out loud. Point out that the helpful ones say what and why, and leave the door open.", minutes: 3,
  },
  {
    layout: "question", kind: "discussion", kicker: "Talk it over",
    title: "How fast should a review come back before it starts blocking someone?",
    notes: "Agree on a number as a team. Most teams land on one working day.", minutes: 2,
  },
  {
    layout: "bullets", kind: "wrap-up", title: "Starting this week",
    bullets: ["Say what to change and why", "Label nits as nits so they're optional", "First pass within one working day"],
    notes: "Thank everyone. Say you'll check how reviews feel in two weeks.", minutes: 2,
  },
];

const snacks: DeckSlide[] = [
  {
    layout: "title", kind: "intro", title: "Snack breaks vs. focus time", kicker: "Team discussion · 15 min",
    subtitle: "Micro-kitchen edition",
    notes: "Keep it light: the free snacks are great and breaks are healthy. The check-ins say quick snack runs keep turning into hour-long hangouts during focus time, while Kestrel slips. This is about finding a balance, not banning dumplings.", minutes: 1,
  },
  {
    layout: "bullets", kind: "idea", title: "How a 5-minute snack run becomes an hour",
    bullets: ["Grab a kombucha, run into three people", "\"Quick\" whiteboard chat about a side project", "Back at your desk, the eval run already failed"],
    prompt: "What's your longest \"quick\" micro-kitchen trip this month?",
    notes: "Let people laugh about it. Everyone's done this, including the manager.", minutes: 3,
  },
  {
    layout: "statement", kind: "idea", title: "Breaks are good. Breaks that eat focus time aren't.",
    notes: "Pause here. The point is when, not whether.", minutes: 1,
  },
  {
    layout: "cols", kind: "idea", title: "Breaks that recharge vs. breaks that drift",
    left: { heading: "Drifts", bullets: ["Snack run in the middle of a focus block", "No end time, just \"be right back\"", "Kitchen chats about launch-blocking bugs"] },
    right: { heading: "Recharges", bullets: ["Snack runs between focus blocks", "Set a 15-minute timer and actually go back", "Move blocker talk to a doc or a quick chat"] },
    notes: "Ask the team which side they recognize. Then ask what's one thing on the right they'd actually try.", minutes: 3,
  },
  {
    layout: "question", kind: "scenario", kicker: "Scenario",
    title: "It's 2 PM in a focus block, the eval run is due at 5, and someone shouts \"fresh dumplings just landed!\" What do you do?",
    notes: "Take two or three answers. Good ones protect the deadline and still get dumplings, like grabbing a plate to go.", minutes: 3,
  },
  {
    layout: "question", kind: "discussion", kicker: "Talk it over",
    title: "What would make focus blocks easier to protect, for the whole team?",
    notes: "Write the ideas down. Common ones: a team-wide no-meeting afternoon, a status emoji, a shared snack time.", minutes: 2,
  },
  {
    layout: "bullets", kind: "wrap-up", title: "Try this week",
    bullets: ["Snack runs between focus blocks, not during", "15 minutes, then back to the desk", "Kestrel blockers go in the doc, not the kitchen"],
    notes: "Remind everyone that Christmas break is close, and this helps us leave without the launch hanging over us.", minutes: 2,
  },
];

const holidays: DeckSlide[] = [
  {
    layout: "title", kind: "intro", title: "Coming back from holiday break without the panic", kicker: "Team discussion · 10 min",
    subtitle: "Before you leave · Your first day back · Being kind to yourself",
    notes: "People are excited for the break and also worried about falling behind. Both are normal; let's plan for it.", minutes: 1,
  },
  {
    layout: "bullets", kind: "idea", title: "Before you leave",
    bullets: ["Write a two-line status on your Kestrel work", "Hand off any eval run that's still going", "Set your out-of-office and actually log off"],
    prompt: "What's the one thing you'd want to know about a teammate's work while they're out?",
    notes: "Turn the answers into a short handoff template.", minutes: 3,
  },
  {
    layout: "statement", kind: "idea", title: "Everyone comes back behind. That's the plan, not a failure.",
    notes: "Say it plainly. Nobody needs to catch up on two weeks of email by Monday lunch.", minutes: 1,
  },
  {
    layout: "question", kind: "discussion", kicker: "Talk it over",
    title: "What would make your first day back feel manageable?",
    notes: "Ideas: no meetings before noon, a 15-minute team catch-up, one top priority each.", minutes: 3,
  },
  {
    layout: "bullets", kind: "wrap-up", title: "Our holiday plan",
    bullets: ["Status note before you leave", "No meetings the first morning back", "Pick one Kestrel task for the first week"],
    notes: "Thank everyone for a big year. Wish them a great break.", minutes: 2,
  },
];

export const googleData: DataSet = {
  id: "google",
  label: "Google AI model team (made up)",
  goals: [
    // Slipping every week: the model is behind schedule.
    { id: "k1", kind: "goal", title: "Kestrel milestones on time", description: "Hit each weekly training and eval milestone for the Kestrel model", history: [3.9, 3.7, 3.4, 3.2, 2.9, 2.7, 2.5] },
    // Low and sliding: snack and café breaks during focus blocks.
    { id: "k2", kind: "goal", title: "Protect afternoon focus blocks", description: "Two-hour afternoon blocks with no meetings and no snack runs", history: [3.0, 2.8, 2.6, 2.5, 2.3, 2.4, 2.1] },
    // Climbs after the code review training on Nov 4.
    { id: "k3", kind: "core value", title: "Kind, fast code reviews", description: "Say what to change and why, and send a first pass within a day", history: [2.6, 2.8, 2.9, 3.5, 3.8, 3.9, 4.1] },
    // Lowest value: blockers come out late, which feeds the delay.
    { id: "k4", kind: "core value", title: "Flag blockers early", description: "Say so the day you're stuck, not the day before the deadline", history: [3.1, 3.0, 2.9, 2.8, 2.8, 2.6, 2.7] },
  ],
  otherTeam: {
    name: "Holiday Party Planning Crew",
    goals: [{ id: "hp1", kind: "goal", title: "Party plans locked by Dec 15", description: "", history: [] }],
  },
  team: {
    name: "Kestrel Model Team",
    description: "Researchers and engineers training Kestrel, a pretend next-generation AI model, at a pretend Google office. All made up for testing.",
    surveyOpens: "Monday, 9 AM",
    surveyCloses: "Friday, 5 PM",
    reminder: "Email on the day it opens",
    theme: "clean",
    rules: defaultRules,
  },
  managerProfile: {
    name: "Jordan Ellery",
    email: "jordan.ellery@example.com",
    phone: "(555) 310-2200",
    slack: "https://example.slack.com/team/jordan",
    show: { email: true, phone: false, slack: true },
    teams: [
      { id: "t1", name: "Kestrel Model Team", role: "Manager" },
      { id: "t2", name: "AI Research Leads", role: "Member" },
    ],
  },
  memberProfile: {
    name: "Riley Tanaka",
    email: "riley.tanaka@example.com",
    phone: "",
    teams: [
      { id: "t1", name: "Kestrel Model Team", manager: "Jordan Ellery" },
      { id: "t2", name: "Holiday Party Planning Crew", manager: "Casey Morgan" },
    ],
  },
  members: [
    { id: "m1", name: "Priya Raman", status: "joined" },
    { id: "m2", name: "Theo Lindqvist", status: "joined" },
    { id: "m3", name: "Riley Tanaka", status: "joined" },
  ],
  teammateResponses: [
    {
      wins: ["Everyone's buzzing about the two-week Christmas break"],
      friction: ["Micro-kitchen trips during focus blocks keep turning into hour-long hangouts"],
      issues: ["Kestrel evals are a week behind and the launch date hasn't moved"],
      trainingNeeds: ["Protecting focus time from snack breaks"],
      ratings: { k1: 2, k2: 2, k3: 4, k4: 3 },
    },
    {
      wins: ["The extra TPU quota came through, so training runs finish overnight now"],
      friction: ["Half the team is out for holidays, so code reviews sit for days"],
      issues: ["Feeling behind before the holiday break even starts"],
      trainingNeeds: ["Planning handoffs before the holiday break"],
      ratings: { k1: 3, k2: 2, k3: 4, k4: 2 },
    },
  ],
  weeklySummaries: [
    {
      week: "2026-11-30",
      wins: ["The ugly sweater contest got the whole floor laughing", "People are already counting down to Christmas break"],
      friction: ["Snack runs keep stretching past 30 minutes during focus blocks", "Nobody is sure who owns the Kestrel eval dashboard"],
      issues: ["The Kestrel launch milestone slipped another week"],
      topNeed: "protecting focus time from snack breaks",
    },
    {
      week: "2026-11-23",
      wins: ["A data pipeline fix cut failed training runs in half"],
      friction: ["Back-to-back meetings eat every afternoon", "A design doc has 60 commenters and no decision"],
      issues: ["Some people feel behind after the Thanksgiving week"],
      topNeed: "fewer meetings and clearer doc owners",
    },
    {
      week: "2026-11-16",
      wins: ["The code review training stuck: comments are kinder and come back faster"],
      friction: ["Lunch at the new café keeps turning into a two-hour break"],
      issues: ["A blocker on the eval cluster sat for a week before anyone said so"],
      topNeed: "flagging blockers the day they happen",
    },
    {
      week: "2026-11-09",
      wins: ["Kestrel beat the last model on the coding benchmark"],
      friction: ["Reorg rumors are distracting people from the launch", "One-word \"nit\" comments still show up in reviews"],
      issues: [],
      topNeed: "staying focused through reorg rumors",
    },
  ],
  topicSuggestions: [
    { title: "Getting Kestrel back on schedule", why: "the milestone rating has dropped every week since October" },
    { title: "Coming back from holiday break without the panic", why: "people mentioned feeling behind with the holidays coming" },
    { title: "Living our value: Flag blockers early", why: "a blocker sat for a week last month, and it's our lowest-rated value" },
    { title: "Fewer meetings, clearer doc owners", why: "meetings and ownerless docs came up in two of the last four weeks" },
  ],
  decks: {
    "goog-code-review": codeReview,
    "goog-snacks": snacks,
    "goog-holidays": holidays,
  },
  trainings: [
    {
      id: "goog-code-review", topic: "Code reviews that help, not just \"nit\"", minutes: 10, status: "completed",
      discussionDate: "2026-11-04", sharedWithTeam: true, slides: deckSummary(codeReview),
      theme: "fresh",
    },
    {
      id: "goog-snacks", topic: "Snack breaks vs. focus time", minutes: 15, status: "published",
      discussionDate: "2026-12-09", sharedWithTeam: false, slides: deckSummary(snacks),
      // A custom design on Playful: snack-bar orange with donut circles.
      theme: "playful",
      design: {
        name: "Micro-Kitchen",
        colors: { accent: "B4420C", label: "9A3412", discussBg: "FFEDD5", player: "B4420C" },
        motif: "circle",
        motifColor: "F59E0B",
      },
      transition: "push",
    },
    {
      id: "goog-holidays", topic: "Coming back from holiday break without the panic", minutes: 10, status: "draft",
      sharedWithTeam: false, slides: deckSummary(holidays),
      // A custom design on Calm: winter green with sparkles.
      theme: "calm",
      design: {
        name: "Holiday Break",
        colors: { accent: "1E6B4A", label: "17573C", discussBg: "E3F2EA", player: "1E6B4A" },
        motif: "sparkle",
        motifColor: "C9A227",
      },
      transition: "fade",
    },
  ],
};
