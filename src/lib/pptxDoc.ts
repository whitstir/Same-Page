// Reads and edits a .pptx file in place. A .pptx is a zip of XML parts; this
// changes only the parts an edit touches (a text box, the notes, the slide
// order, transitions, or one slide's XML), so everything else in the file
// (animations, images, fonts, layouts, custom transitions) is kept exactly.

import JSZip from "jszip";
import type { DeckSlide } from "./deck";
import type { LayoutId, TransitionId } from "./themes";

const NS = {
  p: "http://schemas.openxmlformats.org/presentationml/2006/main",
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  rel: "http://schemas.openxmlformats.org/package/2006/relationships",
  ct: "http://schemas.openxmlformats.org/package/2006/content-types",
  mc: "http://schemas.openxmlformats.org/markup-compatibility/2006",
};
const REL = {
  slide: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide",
  notes: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide",
  video: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/video",
  hyperlink: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
};
const CT = {
  slide: "application/vnd.openxmlformats-officedocument.presentationml.slide+xml",
  notes: "application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml",
};

export type TextBox = { id: string; name: string; text: string };

/** One change from the AI (see the "slide" job). Unused fields are null. */
export type SlideOp = {
  op: "set" | "add" | "delete" | "front" | "back" | "background";
  id: string | null;
  name: string | null;
  geom: string | null;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  fill: string | null;
  line: string | null;
  lineWidth: number | null;
  text: string | null;
  font: string | null;
  size: number | null;
  bold: boolean | null;
  color: string | null;
  align: "l" | "ctr" | "r" | null;
};

const EMU = 12700; // per point
const hex = (v: string | null | undefined) => (v && /^#?[0-9a-f]{6}$/i.test(v) ? v.replace("#", "").toUpperCase() : null);
// Child order inside a:rPr and p:spPr, so new elements go in valid places.
const RPR_AFTER_FILL = ["effectLst", "effectDag", "highlight", "uLnTx", "uLn", "uFillTx", "uFill", "latin", "ea", "cs", "sym", "hlinkClick", "hlinkMouseOver", "rtl", "extLst"];
const RPR_AFTER_LATIN = ["ea", "cs", "sym", "hlinkClick", "hlinkMouseOver", "rtl", "extLst"];
const SPPR_AFTER_FILL = ["ln", "effectLst", "effectDag", "scene3d", "sp3d", "extLst"];
const FILLS = ["noFill", "solidFill", "gradFill", "blipFill", "pattFill", "grpFill"];

function insertBefore(parent: Element, el: Element, laterNames: string[]) {
  const ref = Array.from(parent.children).find((c) => laterNames.includes(c.localName)) ?? null;
  parent.insertBefore(el, ref);
}
function solidFill(doc: Document, color: string) {
  const f = doc.createElementNS(NS.a, "a:solidFill");
  const c = doc.createElementNS(NS.a, "a:srgbClr");
  c.setAttribute("val", color);
  f.appendChild(c);
  return f;
}
function colorOf(parent: Element | undefined) {
  const f = parent && Array.from(parent.children).find((c) => FILLS.includes(c.localName));
  if (!f) return null;
  if (f.localName === "noFill") return "none";
  const c = f.firstElementChild;
  if (!c) return null;
  return c.localName === "srgbClr" ? c.getAttribute("val") : c.localName === "schemeClr" ? `theme ${c.getAttribute("val")}` : null;
}
export type SlideVideo = { url: string; x: number; y: number; w: number; h: number }; // fractions of the slide

const parse = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");
const serialize = (doc: Document) => new XMLSerializer().serializeToString(doc);
const dir = (path: string) => path.slice(0, path.lastIndexOf("/"));
const relsOf = (path: string) => `${dir(path)}/_rels/${path.slice(path.lastIndexOf("/") + 1)}.rels`;
function resolve(base: string, target: string) {
  const parts = dir(base).split("/");
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}
const relTarget = (from: string, to: string) => {
  const a = dir(from).split("/");
  const b = to.split("/");
  while (a.length && b.length > 1 && a[0] === b[0]) { a.shift(); b.shift(); }
  return [...a.map(() => ".."), ...b].join("/");
};

/** Throws if `xml` isn't well-formed. */
export function checkXml(xml: string) {
  const doc = parse(xml);
  if (doc.getElementsByTagName("parsererror").length) throw new Error("The slide XML isn't valid.");
  return doc;
}

function paragraphsText(txBody: Element) {
  return Array.from(txBody.getElementsByTagNameNS(NS.a, "p"))
    .map((p) => Array.from(p.getElementsByTagNameNS(NS.a, "t")).map((t) => t.textContent ?? "").join(""))
    .join("\n");
}

// Replace a text body's paragraphs with `text` (one paragraph per line),
// keeping the first paragraph's and first run's formatting.
function setParagraphs(doc: Document, txBody: Element, text: string) {
  const paras = Array.from(txBody.getElementsByTagNameNS(NS.a, "p"));
  const first = paras[0];
  const pPr = first?.getElementsByTagNameNS(NS.a, "pPr")[0];
  const runs = first ? Array.from(first.getElementsByTagNameNS(NS.a, "r")) : [];
  // A "Discuss: " label run keeps its own style; the rest of the text uses the last run's style.
  const rPr = (runs[runs.length - 1] ?? runs[0])?.getElementsByTagNameNS(NS.a, "rPr")[0];
  const endRPr = first?.getElementsByTagNameNS(NS.a, "endParaRPr")[0];
  const label = runs.length > 1 && /:\s*$/.test(runs[0].textContent ?? "") ? runs[0] : null;
  for (const p of paras) txBody.removeChild(p);
  text.split("\n").forEach((line, i) => {
    const p = doc.createElementNS(NS.a, "a:p");
    if (pPr) p.appendChild(pPr.cloneNode(true));
    let body = line;
    if (i === 0 && label && line.startsWith(label.textContent ?? "")) {
      p.appendChild(label.cloneNode(true));
      body = line.slice((label.textContent ?? "").length);
    }
    if (body) {
      const r = doc.createElementNS(NS.a, "a:r");
      if (rPr) r.appendChild(rPr.cloneNode(true));
      const t = doc.createElementNS(NS.a, "a:t");
      t.textContent = body;
      r.appendChild(t);
      p.appendChild(r);
    }
    if (endRPr) p.appendChild(endRPr.cloneNode(true));
    txBody.appendChild(p);
  });
}

export class PptxDoc {
  private constructor(private zip: JSZip, private cache = new Map<string, string>()) {}

  static async load(bytes: Uint8Array | ArrayBuffer) {
    const zip = await JSZip.loadAsync(bytes);
    const doc = new PptxDoc(zip);
    // Read every XML part up front so later calls can be synchronous.
    await Promise.all(
      Object.keys(zip.files)
        .filter((n) => /\.(xml|rels)$/.test(n) && !zip.files[n].dir)
        .map(async (n) => doc.cache.set(n, await zip.file(n)!.async("string"))),
    );
    if (!doc.cache.has("ppt/presentation.xml")) throw new Error("That file isn't a PowerPoint presentation.");
    return doc;
  }

  private read(path: string) {
    const v = this.cache.get(path);
    if (v === undefined) throw new Error(`Missing part ${path}`);
    return v;
  }
  private write(path: string, xml: string) {
    this.cache.set(path, xml);
    this.zip.file(path, xml);
  }
  private drop(path: string) {
    this.cache.delete(path);
    this.zip.remove(path);
  }

  private rels(path: string) {
    const p = relsOf(path);
    return this.cache.has(p) ? parse(this.read(p)) : parse(`<Relationships xmlns="${NS.rel}"/>`);
  }

  /** Slide part paths in show order. */
  slidePaths(): string[] {
    const pres = parse(this.read("ppt/presentation.xml"));
    const rels = this.rels("ppt/presentation.xml");
    const byId = new Map(Array.from(rels.getElementsByTagName("Relationship")).map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
    return Array.from(pres.getElementsByTagNameNS(NS.p, "sldId")).map((s) => resolve("ppt/presentation.xml", byId.get(s.getAttributeNS(NS.r, "id")) ?? ""));
  }

  get count() {
    return this.slidePaths().length;
  }

  slideXml(i: number) {
    return this.read(this.slidePaths()[i]);
  }

  private notesPath(slide: string) {
    const rel = Array.from(this.rels(slide).getElementsByTagName("Relationship")).find((r) => r.getAttribute("Type") === REL.notes);
    return rel ? resolve(slide, rel.getAttribute("Target") ?? "") : null;
  }

  /** Text boxes on a slide, in drawing order. */
  textBoxes(i: number): TextBox[] {
    const doc = parse(this.slideXml(i));
    return Array.from(doc.getElementsByTagNameNS(NS.p, "sp"))
      .map((sp) => {
        const c = sp.getElementsByTagNameNS(NS.p, "cNvPr")[0];
        const tx = sp.getElementsByTagNameNS(NS.p, "txBody")[0];
        return tx && c ? { id: c.getAttribute("id") ?? "", name: c.getAttribute("name") ?? "", text: paragraphsText(tx) } : null;
      })
      .filter((b): b is TextBox => !!b && b.name !== "deco" && (b.text.trim() !== "" || b.name.startsWith("sp:")));
  }

  setText(i: number, shapeId: string, text: string) {
    const path = this.slidePaths()[i];
    const doc = parse(this.read(path));
    for (const sp of Array.from(doc.getElementsByTagNameNS(NS.p, "sp"))) {
      if (sp.getElementsByTagNameNS(NS.p, "cNvPr")[0]?.getAttribute("id") !== shapeId) continue;
      const tx = sp.getElementsByTagNameNS(NS.p, "txBody")[0];
      if (tx) setParagraphs(doc, tx, text);
    }
    this.write(path, serialize(doc));
  }

  /** The slide title: the "sp:title" box, the title placeholder, or the first text. */
  title(i: number) {
    const doc = parse(this.slideXml(i));
    const sps = Array.from(doc.getElementsByTagNameNS(NS.p, "sp"));
    const named = sps.find((sp) => sp.getElementsByTagNameNS(NS.p, "cNvPr")[0]?.getAttribute("name")?.startsWith("sp:title"));
    const ph = sps.find((sp) => /^(title|ctrTitle)$/.test(sp.getElementsByTagNameNS(NS.p, "ph")[0]?.getAttribute("type") ?? ""));
    const tx = (named ?? ph)?.getElementsByTagNameNS(NS.p, "txBody")[0];
    return (tx ? paragraphsText(tx) : this.textBoxes(i)[0]?.text ?? "").split("\n")[0].trim() || `Slide ${i + 1}`;
  }

  notes(i: number) {
    const np = this.notesPath(this.slidePaths()[i]);
    if (!np) return "";
    const doc = parse(this.read(np));
    const body = Array.from(doc.getElementsByTagNameNS(NS.p, "sp")).find((sp) => sp.getElementsByTagNameNS(NS.p, "ph")[0]?.getAttribute("type") === "body");
    const tx = body?.getElementsByTagNameNS(NS.p, "txBody")[0];
    return tx ? paragraphsText(tx).trim() : "";
  }

  setNotes(i: number, text: string) {
    const np = this.notesPath(this.slidePaths()[i]);
    if (!np) return;
    const doc = parse(this.read(np));
    const body = Array.from(doc.getElementsByTagNameNS(NS.p, "sp")).find((sp) => sp.getElementsByTagNameNS(NS.p, "ph")[0]?.getAttribute("type") === "body");
    const tx = body?.getElementsByTagNameNS(NS.p, "txBody")[0];
    if (!tx) return;
    setParagraphs(doc, tx, text || " ");
    this.write(np, serialize(doc));
  }

  /** The embedded YouTube video on a slide, if any, with its position. */
  video(i: number): SlideVideo | null {
    const path = this.slidePaths()[i];
    const doc = parse(this.read(path));
    const vf = doc.getElementsByTagNameNS(NS.a, "videoFile")[0];
    if (!vf) return null;
    const rid = vf.getAttributeNS(NS.r, "link");
    const rel = Array.from(this.rels(path).getElementsByTagName("Relationship")).find((r) => r.getAttribute("Id") === rid);
    const url = rel?.getAttribute("Target") ?? "";
    if (!/youtube\.com|youtu\.be/.test(url)) return null;
    let pic: Element | null = vf;
    while (pic && pic.localName !== "pic") pic = pic.parentElement;
    const off = pic?.getElementsByTagNameNS(NS.a, "off")[0];
    const ext = pic?.getElementsByTagNameNS(NS.a, "ext")[0];
    const size = parse(this.read("ppt/presentation.xml")).getElementsByTagNameNS(NS.p, "sldSz")[0];
    const sw = Number(size?.getAttribute("cx")) || 12192000;
    const sh = Number(size?.getAttribute("cy")) || 6858000;
    return {
      url,
      x: Number(off?.getAttribute("x") ?? 0) / sw,
      y: Number(off?.getAttribute("y") ?? 0) / sh,
      w: Number(ext?.getAttribute("cx") ?? 0) / sw,
      h: Number(ext?.getAttribute("cy") ?? 0) / sh,
    };
  }

  /** Read a generated slide back into a plan (null if its shapes aren't named, e.g. uploaded or redesigned). */
  plan(i: number, minutes: number, kind: DeckSlide["kind"]): DeckSlide | null {
    const boxes = this.textBoxes(i);
    const role = (r: string) => boxes.find((b) => b.name === `sp:${r}` || b.name.startsWith(`sp:${r}@`));
    const t = role("title");
    if (!t) return null;
    const layout = t.name.split("@")[1] as LayoutId;
    const lines = (r: string) => (role(r)?.text ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
    const v = this.video(i);
    const cap = role("videocap")?.text.split(" · ")[0];
    return {
      layout, kind, title: t.text, minutes, notes: this.notes(i),
      kicker: role("kicker")?.text, subtitle: role("subtitle")?.text,
      bullets: lines("bullets"),
      prompt: role("prompt")?.text.replace(/^Discuss:\s*/, ""),
      left: role("lh") ? { heading: role("lh")!.text, bullets: lines("lb") } : undefined,
      right: role("rh") ? { heading: role("rh")!.text, bullets: lines("rb") } : undefined,
      video: v ? { title: cap || "Video", url: v.url.replace("/embed/", "/watch?v=") } : undefined,
    };
  }

  /** Turn on PowerPoint's All Caps for text in shapes whose name starts with one of `prefixes`. */
  setAllCaps(prefixes: string[]) {
    for (const path of this.slidePaths()) {
      const doc = parse(this.read(path));
      let changed = false;
      for (const sp of Array.from(doc.getElementsByTagNameNS(NS.p, "sp"))) {
        const name = sp.getElementsByTagNameNS(NS.p, "cNvPr")[0]?.getAttribute("name") ?? "";
        if (!prefixes.some((pre) => name === pre || name.startsWith(`${pre}@`))) continue;
        for (const tag of ["rPr", "endParaRPr"])
          for (const rPr of Array.from(sp.getElementsByTagNameNS(NS.a, tag))) {
            rPr.setAttribute("cap", "all");
            changed = true;
          }
      }
      if (changed) this.write(path, serialize(doc));
    }
  }

  // ---------- AI design changes ----------

  /** A short description of a slide's shapes for the AI (points, not EMU). */
  describe(i: number) {
    const doc = parse(this.slideXml(i));
    const tree = doc.getElementsByTagNameNS(NS.p, "spTree")[0];
    const size = parse(this.read("ppt/presentation.xml")).getElementsByTagNameNS(NS.p, "sldSz")[0];
    const pt = (v: string | null) => Math.round(Number(v ?? 0) / EMU);
    const shapes = Array.from(tree?.children ?? [])
      .filter((el) => ["sp", "pic", "grpSp", "graphicFrame", "cxnSp"].includes(el.localName))
      .map((el) => {
        const c = el.getElementsByTagNameNS(NS.p, "cNvPr")[0];
        const off = el.getElementsByTagNameNS(NS.a, "off")[0];
        const ext = el.getElementsByTagNameNS(NS.a, "ext")[0];
        const spPr = Array.from(el.children).find((x) => x.localName === "spPr");
        const tx = el.getElementsByTagNameNS(NS.p, "txBody")[0];
        const rPr = tx?.getElementsByTagNameNS(NS.a, "rPr")[0];
        const kind = el.localName === "pic" ? (el.getElementsByTagNameNS(NS.a, "videoFile").length ? "video" : "picture") : el.localName === "sp" ? "shape" : el.localName === "grpSp" ? "group" : "other";
        return {
          id: c?.getAttribute("id"),
          name: c?.getAttribute("name"),
          kind,
          geom: spPr?.getElementsByTagNameNS(NS.a, "prstGeom")[0]?.getAttribute("prst") ?? (spPr?.getElementsByTagNameNS(NS.a, "custGeom").length ? "custom" : undefined),
          x: pt(off?.getAttribute("x") ?? null),
          y: pt(off?.getAttribute("y") ?? null),
          w: pt(ext?.getAttribute("cx") ?? null),
          h: pt(ext?.getAttribute("cy") ?? null),
          fill: colorOf(spPr) ?? undefined,
          line: colorOf(spPr ? Array.from(spPr.children).find((x) => x.localName === "ln") : undefined) ?? undefined,
          text: tx ? paragraphsText(tx).slice(0, 600) : undefined,
          font: rPr?.getElementsByTagNameNS(NS.a, "latin")[0]?.getAttribute("typeface") ?? undefined,
          size: rPr?.getAttribute("sz") ? Number(rPr.getAttribute("sz")) / 100 : undefined,
          bold: rPr?.getAttribute("b") === "1" ? true : undefined,
          color: colorOf(rPr) ?? undefined,
        };
      });
    const bg = doc.getElementsByTagNameNS(NS.p, "bgPr")[0];
    return {
      width: Math.round(Number(size?.getAttribute("cx") ?? 12192000) / EMU),
      height: Math.round(Number(size?.getAttribute("cy") ?? 6858000) / EMU),
      slide: { background: colorOf(bg) ?? "from the layout", shapes },
    };
  }

  /** Apply the AI's changes to slide i. Unknown shape ids are skipped. */
  applyOps(i: number, ops: SlideOp[]) {
    const path = this.slidePaths()[i];
    const doc = parse(this.read(path));
    const tree = doc.getElementsByTagNameNS(NS.p, "spTree")[0];
    if (!tree) return;
    const ids = () => Array.from(doc.getElementsByTagNameNS(NS.p, "cNvPr")).map((c) => Number(c.getAttribute("id")) || 0);
    const shapeById = (id: string | null) => {
      const c = Array.from(doc.getElementsByTagNameNS(NS.p, "cNvPr")).find((x) => x.getAttribute("id") === id);
      let el: Element | null = c ?? null;
      while (el && el.parentElement && el.parentElement !== tree && el.parentElement.localName !== "grpSp") el = el.parentElement;
      return el && el !== c ? el : null;
    };
    const emu = (v: number) => String(Math.round(v * EMU));

    const style = (el: Element, o: SlideOp) => {
      const spPr = Array.from(el.children).find((x) => x.localName === "spPr" || x.localName === "grpSpPr");
      // Position and size
      if (spPr && [o.x, o.y, o.w, o.h].some((v) => v !== null)) {
        let xfrm = Array.from(spPr.children).find((x) => x.localName === "xfrm");
        if (!xfrm) {
          xfrm = doc.createElementNS(NS.a, "a:xfrm");
          xfrm.appendChild(doc.createElementNS(NS.a, "a:off"));
          xfrm.appendChild(doc.createElementNS(NS.a, "a:ext"));
          spPr.insertBefore(xfrm, spPr.firstChild);
        }
        const off = xfrm.getElementsByTagNameNS(NS.a, "off")[0];
        const ext = xfrm.getElementsByTagNameNS(NS.a, "ext")[0];
        if (o.x !== null) off.setAttribute("x", emu(o.x));
        if (o.y !== null) off.setAttribute("y", emu(o.y));
        if (o.w !== null) ext.setAttribute("cx", emu(Math.max(1, o.w)));
        if (o.h !== null) ext.setAttribute("cy", emu(Math.max(1, o.h)));
        for (const a of ["x", "y"]) if (!off.getAttribute(a)) off.setAttribute(a, "0");
        for (const a of ["cx", "cy"]) if (!ext.getAttribute(a)) ext.setAttribute(a, "12700");
      }
      if (!spPr || el.localName !== "sp") return; // pictures, groups: position only
      if (o.geom) {
        for (const g of Array.from(spPr.children).filter((x) => x.localName === "prstGeom" || x.localName === "custGeom")) spPr.removeChild(g);
        const g = doc.createElementNS(NS.a, "a:prstGeom");
        g.setAttribute("prst", o.geom);
        g.appendChild(doc.createElementNS(NS.a, "a:avLst"));
        insertBefore(spPr, g, [...FILLS, ...SPPR_AFTER_FILL]);
      }
      const fill = o.fill === "none" ? "none" : hex(o.fill);
      if (fill) {
        for (const f of Array.from(spPr.children).filter((x) => FILLS.includes(x.localName))) spPr.removeChild(f);
        insertBefore(spPr, fill === "none" ? doc.createElementNS(NS.a, "a:noFill") : solidFill(doc, fill), SPPR_AFTER_FILL);
      }
      const line = o.line === "none" ? "none" : hex(o.line);
      if (line || o.lineWidth !== null) {
        let ln = Array.from(spPr.children).find((x) => x.localName === "ln");
        if (!ln) {
          ln = doc.createElementNS(NS.a, "a:ln");
          insertBefore(spPr, ln, SPPR_AFTER_FILL.slice(1));
        }
        if (o.lineWidth !== null) ln.setAttribute("w", emu(o.lineWidth));
        if (line) {
          for (const f of Array.from(ln.children).filter((x) => FILLS.includes(x.localName))) ln.removeChild(f);
          ln.insertBefore(line === "none" ? doc.createElementNS(NS.a, "a:noFill") : solidFill(doc, line), ln.firstChild);
        }
      }
      // Text and text styling
      let tx = el.getElementsByTagNameNS(NS.p, "txBody")[0];
      if (!tx && o.text !== null) {
        tx = parse(`<p:txBody xmlns:p="${NS.p}" xmlns:a="${NS.a}"><a:bodyPr wrap="square" anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t></a:t></a:r></a:p></p:txBody>`).documentElement;
        tx = doc.importNode(tx, true) as Element;
        el.appendChild(tx);
      }
      if (!tx) return;
      if (o.text !== null) setParagraphs(doc, tx, o.text);
      if (o.align) {
        for (const p of Array.from(tx.getElementsByTagNameNS(NS.a, "p"))) {
          let pPr = Array.from(p.children).find((x) => x.localName === "pPr");
          if (!pPr) {
            pPr = doc.createElementNS(NS.a, "a:pPr");
            p.insertBefore(pPr, p.firstChild);
          }
          pPr.setAttribute("algn", o.align);
        }
      }
      if (o.font || o.size !== null || o.bold !== null || hex(o.color)) {
        for (const r of Array.from(tx.getElementsByTagNameNS(NS.a, "r"))) {
          if (!Array.from(r.children).some((x) => x.localName === "rPr")) {
            const rPr = doc.createElementNS(NS.a, "a:rPr");
            rPr.setAttribute("lang", "en-US");
            r.insertBefore(rPr, r.firstChild);
          }
        }
        const rPrs = [...Array.from(tx.getElementsByTagNameNS(NS.a, "rPr")), ...Array.from(tx.getElementsByTagNameNS(NS.a, "endParaRPr"))];
        for (const rPr of rPrs) {
          if (o.size !== null) rPr.setAttribute("sz", String(Math.round(Math.max(8, o.size) * 100)));
          if (o.bold !== null) rPr.setAttribute("b", o.bold ? "1" : "0");
          const color = hex(o.color);
          if (color) {
            for (const f of Array.from(rPr.children).filter((x) => FILLS.includes(x.localName))) rPr.removeChild(f);
            insertBefore(rPr, solidFill(doc, color), RPR_AFTER_FILL);
          }
          if (o.font) {
            let latin = Array.from(rPr.children).find((x) => x.localName === "latin");
            if (!latin) {
              latin = doc.createElementNS(NS.a, "a:latin");
              insertBefore(rPr, latin, RPR_AFTER_LATIN);
            }
            latin.setAttribute("typeface", o.font);
          }
        }
      }
    };

    for (const o of ops.slice(0, 60)) {
      if (o.op === "background") {
        const color = hex(o.fill);
        const cSld = doc.getElementsByTagNameNS(NS.p, "cSld")[0];
        if (!color || !cSld) continue;
        for (const b of Array.from(cSld.children).filter((x) => x.localName === "bg")) cSld.removeChild(b);
        const bg = parse(`<p:bg xmlns:p="${NS.p}" xmlns:a="${NS.a}"><p:bgPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`).documentElement;
        cSld.insertBefore(doc.importNode(bg, true), cSld.firstChild);
      } else if (o.op === "add") {
        const id = Math.max(1, ...ids()) + 1;
        const name = (o.name || "AI shape").replace(/[<>&"]/g, "");
        const sp = parse(
          `<p:sp xmlns:p="${NS.p}" xmlns:a="${NS.a}"><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
            `<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12700" cy="12700"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr></p:sp>`,
        ).documentElement;
        const el = doc.importNode(sp, true) as Element;
        tree.appendChild(el);
        style(el, { ...o, geom: o.geom || "rect" });
      } else {
        const el = shapeById(o.id);
        if (!el) continue;
        if (o.op === "delete") el.parentNode?.removeChild(el);
        else if (o.op === "front") el.parentNode?.appendChild(el);
        else if (o.op === "back") {
          const first = Array.from(tree.children).find((x) => !["nvGrpSpPr", "grpSpPr"].includes(x.localName)) ?? null;
          tree.insertBefore(el, first);
        } else style(el, o);
      }
    }
    this.write(path, serialize(doc));
  }

  // ---------- slide order ----------

  private sldIds() {
    const pres = parse(this.read("ppt/presentation.xml"));
    const list = pres.getElementsByTagNameNS(NS.p, "sldIdLst")[0];
    return { pres, list, ids: Array.from(list.getElementsByTagNameNS(NS.p, "sldId")) };
  }

  move(from: number, to: number) {
    const { pres, list, ids } = this.sldIds();
    const el = ids[from];
    list.removeChild(el);
    const rest = Array.from(list.getElementsByTagNameNS(NS.p, "sldId"));
    list.insertBefore(el, rest[to] ?? null);
    this.write("ppt/presentation.xml", serialize(pres));
  }

  remove(i: number) {
    const path = this.slidePaths()[i];
    const notes = this.notesPath(path);
    const { pres, list, ids } = this.sldIds();
    const rid = ids[i].getAttributeNS(NS.r, "id");
    list.removeChild(ids[i]);
    this.write("ppt/presentation.xml", serialize(pres));
    const prels = this.rels("ppt/presentation.xml");
    for (const r of Array.from(prels.getElementsByTagName("Relationship"))) if (r.getAttribute("Id") === rid) r.parentNode?.removeChild(r);
    this.write(relsOf("ppt/presentation.xml"), serialize(prels));
    for (const p of [path, notes].filter(Boolean) as string[]) {
      this.drop(p);
      if (this.cache.has(relsOf(p))) this.drop(relsOf(p));
      this.setOverride(p, null);
    }
  }

  /** Copy slide i (and its notes) to just after it. */
  duplicate(i: number) {
    const path = this.slidePaths()[i];
    const n = this.nextNumber("ppt/slides/slide");
    const copy = `ppt/slides/slide${n}.xml`;
    this.write(copy, this.read(path));
    this.setOverride(copy, CT.slide);
    const rels = this.rels(path);
    const notes = this.notesPath(path);
    if (notes) {
      const nn = this.nextNumber("ppt/notesSlides/notesSlide");
      const notesCopy = `ppt/notesSlides/notesSlide${nn}.xml`;
      this.write(notesCopy, this.read(notes));
      this.setOverride(notesCopy, CT.notes);
      const nrels = this.rels(notes);
      for (const r of Array.from(nrels.getElementsByTagName("Relationship")))
        if (r.getAttribute("Type") === REL.slide) r.setAttribute("Target", relTarget(notesCopy, copy));
      this.write(relsOf(notesCopy), serialize(nrels));
      for (const r of Array.from(rels.getElementsByTagName("Relationship")))
        if (r.getAttribute("Type") === REL.notes) r.setAttribute("Target", relTarget(copy, notesCopy));
    }
    this.write(relsOf(copy), serialize(rels));
    this.insertSlideRef(copy, i + 1);
  }

  private nextNumber(prefix: string) {
    let n = 1;
    for (const k of this.cache.keys()) {
      const m = k.match(new RegExp(`^${prefix}(\\d+)\\.xml$`));
      if (m) n = Math.max(n, Number(m[1]) + 1);
    }
    return n;
  }

  private insertSlideRef(path: string, at: number) {
    const prels = this.rels("ppt/presentation.xml");
    const used = new Set(Array.from(prels.getElementsByTagName("Relationship")).map((r) => r.getAttribute("Id")));
    let k = 1;
    while (used.has(`rId${k}`)) k++;
    const rel = prels.createElementNS(NS.rel, "Relationship");
    rel.setAttribute("Id", `rId${k}`);
    rel.setAttribute("Type", REL.slide);
    rel.setAttribute("Target", relTarget("ppt/presentation.xml", path));
    prels.documentElement.appendChild(rel);
    this.write(relsOf("ppt/presentation.xml"), serialize(prels));
    const { pres, list, ids } = this.sldIds();
    const el = pres.createElementNS(NS.p, "p:sldId");
    el.setAttribute("id", String(Math.max(255, ...ids.map((s) => Number(s.getAttribute("id")))) + 1));
    el.setAttributeNS(NS.r, "r:id", `rId${k}`);
    list.insertBefore(el, ids[at] ?? null);
    this.write("ppt/presentation.xml", serialize(pres));
  }

  private setOverride(path: string, type: string | null) {
    const ct = parse(this.read("[Content_Types].xml"));
    const part = `/${path}`;
    for (const o of Array.from(ct.getElementsByTagName("Override"))) if (o.getAttribute("PartName") === part) o.parentNode?.removeChild(o);
    if (type) {
      const o = ct.createElementNS(NS.ct, "Override");
      o.setAttribute("PartName", part);
      o.setAttribute("ContentType", type);
      ct.documentElement.appendChild(o);
    }
    this.write("[Content_Types].xml", serialize(ct));
  }

  // ---------- transitions ----------

  /** The deck's transition: one of ours, "original" for one we don't write (e.g. Morph), or "none". */
  transition(): TransitionId | "original" {
    const xml = this.count ? this.slideXml(0) : "";
    const doc = parse(xml);
    const tr = doc.getElementsByTagNameNS(NS.p, "transition")[0];
    if (!tr) return "none";
    if (tr.parentElement?.localName === "Choice" || tr.parentElement?.localName === "Fallback") return "original";
    const kind = Array.from(tr.children)[0]?.localName as TransitionId | undefined;
    return kind && ["fade", "wipe", "push", "cover", "split", "zoom"].includes(kind) ? kind : "original";
  }

  setTransition(t: TransitionId) {
    const el: Record<Exclude<TransitionId, "none">, string> = {
      fade: "<p:fade/>",
      wipe: '<p:wipe dir="r"/>',
      push: '<p:push dir="l"/>',
      cover: '<p:cover dir="u"/>',
      split: '<p:split orient="vert" dir="out"/>',
      zoom: "<p:zoom/>",
    };
    for (const path of this.slidePaths()) {
      const doc = parse(this.read(path));
      const root = doc.documentElement;
      // Remove any existing transition, including PowerPoint's extended ones.
      for (const ac of Array.from(root.getElementsByTagNameNS(NS.mc, "AlternateContent")))
        if (ac.getElementsByTagNameNS(NS.p, "transition").length) ac.parentNode?.removeChild(ac);
      for (const tr of Array.from(root.getElementsByTagNameNS(NS.p, "transition"))) tr.parentNode?.removeChild(tr);
      if (t !== "none") {
        const frag = parse(`<p:transition xmlns:p="${NS.p}" spd="med">${el[t]}</p:transition>`).documentElement;
        const node = doc.importNode(frag, true);
        const before = Array.from(root.children).find((c) => c.localName === "timing" || c.localName === "extLst") ?? null;
        root.insertBefore(node, before);
      }
      this.write(path, serialize(doc));
    }
  }

  // ---------- whole-slide replacement ----------

  /** Replace slide i's XML (AI redesign). It may only use relationships the slide already has. */
  replaceSlideXml(i: number, xml: string) {
    const path = this.slidePaths()[i];
    const doc = checkXml(xml);
    if (doc.documentElement.localName !== "sld") throw new Error("That isn't a slide.");
    const ids = new Set(Array.from(this.rels(path).getElementsByTagName("Relationship")).map((r) => r.getAttribute("Id")));
    const refs = xml.match(/r:(?:embed|id|link|pict)="([^"]+)"/g) ?? [];
    for (const ref of refs) {
      const id = ref.split('"')[1];
      if (!ids.has(id)) throw new Error("The new design points to a picture or link the slide doesn't have.");
    }
    this.write(path, xml);
  }

  /**
   * Swap slide i for the first slide of another deck (a slide rebuilt in a new
   * theme). Keeps this slide's notes; copies the other slide's media.
   */
  async graft(i: number, from: PptxDoc) {
    const path = this.slidePaths()[i];
    const src = from.slidePaths()[0];
    const notes = this.notesPath(path);
    const srcRels = from.rels(src);
    const out = parse(`<Relationships xmlns="${NS.rel}"/>`);
    for (const r of Array.from(srcRels.getElementsByTagName("Relationship"))) {
      const type = r.getAttribute("Type") ?? "";
      const copy = out.importNode(r, true) as Element;
      if (type === REL.notes) {
        if (!notes) continue;
        copy.setAttribute("Target", relTarget(path, notes));
      } else if (r.getAttribute("TargetMode") !== "External" && !type.endsWith("/slideLayout")) {
        // Media (e.g. the video's cover picture): copy it under a new name.
        const srcPart = resolve(src, r.getAttribute("Target") ?? "");
        const ext = srcPart.slice(srcPart.lastIndexOf("."));
        const name = `ppt/media/graft${Date.now()}${Math.floor(Math.random() * 1e6)}${ext}`;
        this.zip.file(name, await from.zip.file(srcPart)!.async("uint8array"));
        copy.setAttribute("Target", relTarget(path, name));
        this.ensureDefault(ext.slice(1), from);
      }
      out.documentElement.appendChild(copy);
    }
    this.write(relsOf(path), serialize(out));
    const keepTransition = parse(this.read(path)).getElementsByTagNameNS(NS.p, "transition")[0];
    const next = parse(from.read(src));
    if (keepTransition) {
      const root = next.documentElement;
      const before = Array.from(root.children).find((c) => c.localName === "timing" || c.localName === "extLst") ?? null;
      root.insertBefore(next.importNode(keepTransition, true), before);
    }
    this.write(path, serialize(next));
  }

  /**
   * Put the YouTube video from the first slide of `src` (see videoSource in
   * deck.ts) onto slide i. It goes where the slide's "Add a video here" spot
   * is, else at `box` (points), else where it was in `src`. Returns the new
   * shape's id. Used by Revise with AI and by manual video embedding.
   */
  insertVideo(i: number, src: PptxDoc, box?: { x: number; y: number; w: number; h: number }): string {
    const path = this.slidePaths()[i];
    const srcPath = src.slidePaths()[0];
    const pic = Array.from(parse(src.read(srcPath)).getElementsByTagNameNS(NS.p, "pic")).find((p) => p.getElementsByTagNameNS(NS.a, "videoFile").length);
    if (!pic) throw new Error("There's no video to add.");
    const srcRels = Array.from(src.rels(srcPath).getElementsByTagName("Relationship"));
    const rels = this.rels(path);
    const used = new Set(Array.from(rels.getElementsByTagName("Relationship")).map((r) => r.getAttribute("Id")));
    const newRelId = () => {
      let n = 1;
      while (used.has(`rId${n}`)) n++;
      used.add(`rId${n}`);
      return `rId${n}`;
    };

    const doc = parse(this.read(path));
    const tree = doc.getElementsByTagNameNS(NS.p, "spTree")[0];
    if (!tree) throw new Error("That slide can't hold a video.");
    const node = doc.importNode(pic, true) as Element;

    // Bring the video link and the cover picture along under new ids.
    const refs: [Element | undefined, string][] = [
      [node.getElementsByTagNameNS(NS.a, "videoFile")[0], "link"],
      [node.getElementsByTagNameNS(NS.a, "blip")[0], "embed"],
    ];
    for (const [el, attr] of refs) {
      const rel = el && srcRels.find((r) => r.getAttribute("Id") === el.getAttributeNS(NS.r, attr));
      if (!el || !rel) continue;
      const copy = rels.importNode(rel, true) as Element;
      const id = newRelId();
      copy.setAttribute("Id", id);
      if (rel.getAttribute("TargetMode") !== "External") {
        const part = resolve(srcPath, rel.getAttribute("Target") ?? "");
        const ext = part.slice(part.lastIndexOf("."));
        const name = `ppt/media/video${Date.now()}${Math.floor(Math.random() * 1e6)}${ext}`;
        this.zip.file(name, src.zip.file(part)!.async("uint8array"));
        copy.setAttribute("Target", relTarget(path, name));
        this.ensureDefault(ext.slice(1), src);
      }
      rels.documentElement.appendChild(copy);
      el.setAttributeNS(NS.r, `r:${attr}`, id);
    }

    // A fresh shape id, one above the highest on the slide.
    const id = String(Math.max(0, ...Array.from(doc.getElementsByTagNameNS(NS.p, "cNvPr")).map((c) => Number(c.getAttribute("id")) || 0)) + 1);
    const cNvPr = node.getElementsByTagNameNS(NS.p, "cNvPr")[0];
    cNvPr?.setAttribute("id", id);
    cNvPr?.setAttribute("name", "sp:video");

    const off = node.getElementsByTagNameNS(NS.a, "off")[0];
    const ext = node.getElementsByTagNameNS(NS.a, "ext")[0];
    const slot = Array.from(tree.children).find((el) => el.getElementsByTagNameNS(NS.p, "cNvPr")[0]?.getAttribute("name") === "videoslot");
    if (slot) {
      const sOff = slot.getElementsByTagNameNS(NS.a, "off")[0];
      const sExt = slot.getElementsByTagNameNS(NS.a, "ext")[0];
      for (const a of ["x", "y"]) off?.setAttribute(a, sOff?.getAttribute(a) ?? "0");
      for (const a of ["cx", "cy"]) ext?.setAttribute(a, sExt?.getAttribute(a) ?? "0");
      tree.replaceChild(node, slot);
    } else {
      if (box) {
        off?.setAttribute("x", String(Math.round(box.x * EMU)));
        off?.setAttribute("y", String(Math.round(box.y * EMU)));
        ext?.setAttribute("cx", String(Math.round(box.w * EMU)));
        ext?.setAttribute("cy", String(Math.round(box.h * EMU)));
      }
      tree.appendChild(node);
    }
    this.write(relsOf(path), serialize(rels));
    this.write(path, serialize(doc));
    return id;
  }

  /**
   * Put the video from `src` on slide i: in its "Add a video here" spot, or
   * in place of the video already there (same position and size).
   */
  setVideo(i: number, src: PptxDoc) {
    const path = this.slidePaths()[i];
    const doc = parse(this.read(path));
    const old = Array.from(doc.getElementsByTagNameNS(NS.p, "pic")).find((p) => p.getElementsByTagNameNS(NS.a, "videoFile").length);
    let box: { x: number; y: number; w: number; h: number } | undefined;
    if (old) {
      const off = old.getElementsByTagNameNS(NS.a, "off")[0];
      const ext = old.getElementsByTagNameNS(NS.a, "ext")[0];
      const n = (el: Element | undefined, a: string) => Number(el?.getAttribute(a) ?? 0) / EMU;
      box = { x: n(off, "x"), y: n(off, "y"), w: n(ext, "cx"), h: n(ext, "cy") };
      old.parentNode?.removeChild(old);
      this.write(path, serialize(doc));
      // The caption linked to the old video; it now just names the source.
      const cap = this.textBoxes(i).find((b) => b.name === "sp:videocap");
      if (cap) this.setText(i, cap.id, "Video · YouTube. Plays in PowerPoint for Microsoft 365.");
    }
    return this.insertVideo(i, src, box);
  }

  /** Whether slide i has an "Add a video here" spot waiting for a video. */
  hasVideoSlot(i: number) {
    return /name="videoslot"/.test(this.slideXml(i));
  }

  private ensureDefault(ext: string, from: PptxDoc) {
    const ct = parse(this.read("[Content_Types].xml"));
    if (Array.from(ct.getElementsByTagName("Default")).some((d) => d.getAttribute("Extension")?.toLowerCase() === ext.toLowerCase())) return;
    const src = Array.from(parse(from.read("[Content_Types].xml")).getElementsByTagName("Default")).find((d) => d.getAttribute("Extension") === ext);
    if (!src) return;
    ct.documentElement.insertBefore(ct.importNode(src, true), ct.documentElement.firstChild);
    this.write("[Content_Types].xml", serialize(ct));
  }

  async save(): Promise<Uint8Array> {
    return this.zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  }
}
