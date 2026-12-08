# Refine the AI Instructions: plan

From Think Aloud 2, "Changes We Will Make → Refine the AI Instructions".

## 1. Design instructions at generation

Problem: design requests in "Anything the AI should know" were ignored (P1, P3, P4, P5). The `deck` job only writes words and layouts, and the theme is always the team default (`new/page.tsx:157`).

- New `design` AI job, run when the manager leaves the Instructions step, before Review. Show a "Choosing a design…" notice while it runs. Skip the call when the instructions say nothing about design.
- Design is chosen in tiers, using the first tier that matches the request:
  1. One of the 6 existing themes
  2. That theme plus color overrides (accent, title, background, card, text)
  3. A fully custom palette and fonts, only when tiers 1 and 2 can't match the request
- A toggle next to the Instructions box, "Let the AI create a new theme", **on by default**. When it's off, only tier 1 is allowed: the AI picks one of the existing themes.
- Custom fonts come from a **curated safe list** (theme fonts plus common system fonts) so the .pptx renders the same everywhere.
- Contrast check in code (WCAG AA). If it fails, **send the palette back to the AI** with the problem. Allow 1 retry; if it still fails, the code adjusts the colors itself (fallback so it can't loop).
- Review step: theme name or "Custom: <name>", color swatches, fonts, a one-line reason, a "Use team default" button, and a small box to describe the design again and re-run the design job.
- The Instructions hint text stays the same.

## 2. Multiple videos at generation

Problem: 4 of 5 participants asked for 2 videos and got 1. The prompt allows "exactly one" video slide, the search uses only the topic, and at most 2 videos are checked.

- Default: **1** video when "video" is chosen. Follow the instructions when they ask for more.
- Cap = **floor(minutes ÷ 2)**, shown on screen: a chip by the Video option in Slide contents and on Review, e.g. "Up to 5 videos (10-min training)". It updates when the length changes. If the instructions ask for more: "You asked for 6; 5 fit."
- Each video slide gets its own `videoQuery`. `findVideos(queries[])` searches per slide and removes duplicate videos across slides.
- Durations come from the **YouTube Data API** (new secret `YOUTUBE_API_KEY`). Order of preference: a video that fits the slide's minutes, then any video ≤ 5 min, then a placeholder.
- Shortfall: keep the slide with an "Add a video" placeholder and show a note like "Found 1 of 2 videos".
- Built: video slides beyond the cap are dropped (Review already warns "You asked for 6; 5 fit"). Asking for videos in Instructions counts as choosing "YouTube video links" even if it's unchecked. Without `YOUTUBE_API_KEY`, videos are still checked with oEmbed but not timed, so the first one that exists is used. The shortfall note shows as a banner in the editor until dismissed. The placeholder shape is named `videoslot` for steps 3 and manual embedding to fill.

## 3. Revise with AI can add videos

Problem: Revise answered that it couldn't search YouTube (no search tool, and the prompt said videos can only be moved or resized).

- `check` classifier gets a new answer: `video`.
- New `video` job: uses the request plus slide context to run `findVideos` and returns **up to 3** checked options (title, channel, duration, thumbnail). The manager picks one.
- The video is embedded **on the current slide**. The design AI **rearranges the slide** to make room (video as a new shape), and the manager sees a preview before Apply.
- Shared `insertVideo(index, url)` helper in pptxDoc, reused by "Add manual video embedding" (Small Changes).
- **No cap** for videos added in Revise.
- With "All slides" selected, the request is handled **once for the whole deck**: the AI picks which slide(s) get videos.
- Built: a slide with an "Add a video here" spot gets the video exactly there, with no rearranging. Other slides get the video on the right first, then the design AI is asked to rearrange without deleting or rewording anything. Each pick shows title, channel, length, a thumbnail and a "Watch on YouTube" link. If the slide changes before a video is picked, the pick list says to ask again.

## 4. Revisions don't undo earlier ones

Problem: P4's "add a graphic" turned the orange slide back to blue. Requests are sent with no history, and the prompt says to stay within the theme's colors.

- Each `slide` and `words` request carries the **full chat history** for the deck, with every request tagged accepted, rejected or pending so the AI doesn't bring back rejected ideas.
- `slide` prompt: match the slide's *current* colors and fonts. Use the theme only for new elements.
- When "All slides" makes the same color or font change everywhere, it **updates the deck palette** (same mechanism as step 1).
- The history is **hidden** from the manager.
- Built: "All slides" requests that only change colors or fonts are spotted by the classifier (`deckStyle`) and sent to the step 1 design job with the deck's current design, so only what's asked changes. The result is one "New look for every slide" suggestion with a preview. Applying it uses the normal theme change, which warns first if slides with AI design changes would lose them. Uploaded decks keep the per-slide path.

## 5. Clear replies about limits

- Requests the AI can't do get **a reason and where to do it instead**, e.g. "I can't add pictures yet. Use Insert → Image." Known limits are kept in one list in code.
- Off-topic and non-edit messages stay **blocked**, as today.
- Built: the list lives in `src/lib/aiLimits.ts` (pictures, charts, file types, adding/removing/reordering slides, slide minutes, scheduling, transitions/animations, sound). The app sends it to the classifier, which returns the matching id. Each reply has a button where there's a control for it: Download .pptx, Duplicate this slide, Edit slide text, Schedule discussion, Change transition. When a feature is added (e.g. manual video embedding or custom lengths from Small Changes), update or remove its entry there.

## 6. Testing

- Re-run Task 3 in the local app in the browser: orange plus 2 videos in Instructions → Revise "add a video" → Revise "add a graphic". Expect orange to stay and 2 different videos. Take screenshots.
- Repeat generation on 3–4 other topics and lengths so the video counts and design choices aren't luck.

## Setup needed (team)

- Create a YouTube Data API key in Google Cloud Console, then run `npx supabase secrets set YOUTUBE_API_KEY=...`.
- Redeploy the function: `npx supabase functions deploy ai`.

## Files

`supabase/functions/ai/index.ts`, `src/lib/ai.tsx`, `src/app/manager/training/new/page.tsx`, `src/app/manager/training/edit/page.tsx`, `src/lib/deck.ts`, `src/lib/themes.ts`, `src/lib/pptxDoc.ts`.
