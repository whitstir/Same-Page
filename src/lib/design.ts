// Asking the AI for a deck design (theme, colors, fonts, decorative graphics),
// shared by the new training wizard and the editor's "All slides" style
// changes. Custom colors that are hard to read go back to the AI once with the
// problems; if they still are, the app fixes them itself.

import type { DesignChoice } from "./ai";
import {
  contrastProblems,
  fixDesignContrast,
  motifIds,
  motifs,
  resolveTheme,
  safeFonts,
  themeList,
  themes,
  type CustomDesign,
  type ThemeId,
} from "./themes";

export type Design = { theme: ThemeId; custom: CustomDesign | null; reason: string; autoFixed: boolean };

type RunDesign = (job: "design", input: DesignInput) => Promise<DesignChoice>;
type DesignInput = {
  instructions: string;
  topic: string;
  allowCustom: boolean;
  teamTheme: string;
  themes: { id: string; name: string; about: string; colors: Record<string, string>; headFont: string; bodyFont: string }[];
  fonts: string[];
  motifs: string[];
  current?: { theme: string; name: string; colors: Record<string, string>; headFont: string; bodyFont: string; motif: string; motifColor: string };
  previous?: { result: unknown; problems: string[] };
  history?: string[];
};

const palette = (t: ReturnType<typeof resolveTheme>) => ({
  bg: t.bg, ink: t.ink, title: t.title, muted: t.muted, accent: t.accent, label: t.label, card: t.card, discussBg: t.discussBg, player: t.player,
});

/** One line saying what a design looks like, for the AI's design history. */
export function describeDesign(theme: ThemeId, custom: CustomDesign | null | undefined): string {
  if (!custom) return `theme ${theme} (${themes[theme].name}) as is`;
  const parts = [`custom "${custom.name}" based on ${theme}`];
  if (Object.keys(custom.colors).length) parts.push(`colors ${JSON.stringify(custom.colors)}`);
  if (custom.headFont || custom.bodyFont) parts.push(`fonts ${custom.headFont ?? "(theme's)"} / ${custom.bodyFont ?? "(theme's)"}`);
  if (custom.motif) parts.push(`graphics: ${motifs[custom.motif].name.toLowerCase()} in ${custom.motifColor ? `#${custom.motifColor}` : "the accent color"}`);
  return parts.join(", ");
}

function designInput(opts: {
  instructions: string;
  topic: string;
  allowCustom: boolean;
  teamTheme: ThemeId;
  current?: { theme: ThemeId; design?: CustomDesign };
  history?: string[];
}): DesignInput {
  const now = opts.current && resolveTheme(opts.current.theme, opts.current.design);
  return {
    instructions: opts.instructions,
    topic: opts.topic,
    allowCustom: opts.allowCustom,
    teamTheme: opts.teamTheme,
    themes: themeList.map((t) => ({ id: t.id, name: t.name, about: t.about, colors: palette(t), headFont: t.headFont, bodyFont: t.bodyFont })),
    fonts: safeFonts,
    motifs: motifIds,
    ...(opts.current && now
      ? {
          current: {
            theme: opts.current.theme,
            name: opts.current.design?.name ?? "",
            colors: palette(now),
            headFont: now.headFont,
            bodyFont: now.bodyFont,
            motif: opts.current.design?.motif ?? "",
            motifColor: opts.current.design?.motifColor ?? "",
          },
        }
      : {}),
    ...(opts.history?.length ? { history: opts.history.slice(-12) } : {}),
  };
}

/**
 * The design the AI picks for `instructions`, or null when they don't ask for
 * a look. With `current`, the request changes that design: colors, fonts and
 * graphics it doesn't mention are kept. `history` is the earlier design
 * requests in this session and what came of them, oldest first.
 */
export async function chooseDesign(
  run: RunDesign,
  opts: { instructions: string; topic: string; allowCustom: boolean; teamTheme: ThemeId; current?: { theme: ThemeId; design?: CustomDesign }; history?: string[] },
): Promise<Design | null> {
  const input = designInput(opts);
  const old = opts.current?.design;

  const toDesign = (c: DesignChoice): Design => {
    const sameBase = !!old && c.theme === opts.current?.theme;
    // "" keeps the graphics the design has now; "none" takes them away.
    const motif = c.motif === "none" ? undefined : c.motif || (sameBase ? old?.motif : undefined);
    // The graphics' own color: the new one, else the one they have now.
    const motifColor = !motif ? undefined : /^[0-9A-F]{6}$/i.test(c.motifColor) ? c.motifColor.toUpperCase() : old?.motif ? old.motifColor : undefined;
    let custom: CustomDesign | null =
      c.tier === "theme" && !motif
        ? null
        : {
            name: c.name || (motif ? `${themes[c.theme].name} ${motifs[motif].name}` : "Custom"),
            colors: c.tier === "theme" ? {} : c.colors,
            ...(c.headFont ? { headFont: c.headFont } : {}),
            ...(c.bodyFont ? { bodyFont: c.bodyFont } : {}),
            ...(motif ? { motif } : {}),
            ...(motifColor ? { motifColor } : {}),
          };
    // Changing an existing custom design on the same base theme: keep what the
    // request didn't touch.
    if (old && sameBase && (c.tier !== "theme" || motif)) {
      custom = {
        name: custom?.name || old.name,
        colors: { ...old.colors, ...custom?.colors },
        ...(custom?.headFont || old.headFont ? { headFont: custom?.headFont || old.headFont } : {}),
        ...(custom?.bodyFont || old.bodyFont ? { bodyFont: custom?.bodyFont || old.bodyFont } : {}),
        ...(motif ? { motif } : {}),
        ...(motifColor ? { motifColor } : {}),
      };
    }
    return { theme: c.theme, custom, reason: c.reason, autoFixed: false };
  };

  let choice = await run("design", input);
  let next = toDesign(choice);
  const problems = next.custom ? contrastProblems(resolveTheme(next.theme, next.custom)) : [];
  if (problems.length) {
    choice = await run("design", { ...input, previous: { result: choice, problems } });
    next = toDesign(choice);
    if (next.custom && contrastProblems(resolveTheme(next.theme, next.custom)).length) {
      next = { ...next, custom: fixDesignContrast(next.theme, next.custom), autoFixed: true };
    }
  }
  return choice.mentioned ? next : null;
}
