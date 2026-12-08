// What Revise with AI can't do, with where to do it instead. This is the one
// list to update when a feature is added: the AI classifier gets `what` to
// recognize these requests, and the editor shows `reply` plus an optional
// button that opens the right control.
//
// Keep replies short, plain and true to the current app.

export type LimitAction = "transition" | "schedule" | "download" | "edit" | "duplicate";

export type AiLimit = { id: string; what: string; reply: string; action?: { id: LimitAction; label: string } };

export const aiLimits: AiLimit[] = [
  {
    id: "picture",
    what: "adding an image file: a photo, meme, GIF, logo or downloaded clip art. NOT graphics that can be drawn from shapes, like a graphic, visual, icon, diagram, banner, divider or simple illustration: those are design requests",
    reply: "I can't add pictures yet. Download the .pptx and add it in PowerPoint or Google Slides. I can add simple shapes, like a colored banner or a divider, if that helps.",
    action: { id: "download", label: "Download .pptx" },
  },
  {
    id: "chart",
    what: "making a real chart or graph from data or numbers (not a simple drawn diagram)",
    reply: "I can't make real charts yet. Download the .pptx and insert a chart in PowerPoint. I can draw simple shapes, like boxes or bars, without data behind them.",
    action: { id: "download", label: "Download .pptx" },
  },
  {
    id: "format",
    what: "saving or exporting as a PDF, Google Slides, Keynote or any other file type",
    reply: "Trainings are PowerPoint files. Download the .pptx, then open it in PowerPoint or Google Slides and save it as a PDF or another type from there.",
    action: { id: "download", label: "Download .pptx" },
  },
  {
    id: "slides",
    what: "adding a new slide, deleting a slide, or moving slides around",
    reply: "I change slides that are already there. To add one, duplicate a slide with the + above the slide list, then ask me to rewrite it. Delete a slide with the trash can, and drag the dots to reorder.",
    action: { id: "duplicate", label: "Duplicate this slide" },
  },
  {
    id: "timing",
    what: "changing how many minutes a slide or the whole training takes",
    reply: "Set each slide's minutes under Edit slide text. The training's length is the slides' minutes added up.",
    action: { id: "edit", label: "Edit slide text" },
  },
  {
    id: "schedule",
    what: "scheduling the discussion, or setting its date or time",
    reply: "Use Schedule discussion to pick the date. A time of day can't be set yet.",
    action: { id: "schedule", label: "Schedule discussion" },
  },
  {
    id: "transition",
    what: "transitions between slides, or animations",
    reply: "Use Change transition to pick how slides change. Animations inside a slide aren't available yet.",
    action: { id: "transition", label: "Change transition" },
  },
  {
    id: "sound",
    what: "adding music, sound effects or audio narration",
    reply: "I can't add sound yet. A YouTube video is the closest option: ask me to add one.",
  },
];
