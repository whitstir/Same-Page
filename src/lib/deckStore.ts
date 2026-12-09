"use client";

// Each training's .pptx lives in this browser's IndexedDB (files are too big
// for localStorage). There's no server storage in the prototype, so a deck
// made or uploaded in one browser isn't visible in another.

import { useCallback, useEffect, useRef, useState } from "react";
import { buildDeck, planFromSlides } from "./deck";
import { PptxDoc } from "./pptxDoc";
import type { Slide, Training } from "./data";
import { allSampleDecks as sampleDecks } from "./dataSets";
import type { ThemeId } from "./themes";

const DB = "samepage-decks";
const STORE = "decks";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const getDeck = (id: string) => tx<Uint8Array | undefined>("readonly", (s) => s.get(id));
export const putDeck = (id: string, bytes: Uint8Array) => tx("readwrite", (s) => s.put(bytes, id));
export const deleteDeck = (id: string) => tx("readwrite", (s) => s.delete(id));
/** Every stored deck (Reset demo data). */
export const clearDecks = () => tx("readwrite", (s) => s.clear());

/** The stored deck, or (for demo trainings) one built from their deck plan the first time. */
export async function loadDeck(t: Training, teamTheme: ThemeId): Promise<Uint8Array> {
  const saved = await getDeck(t.id);
  if (saved) return saved;
  const { resolveTheme } = await import("./themes");
  const theme = resolveTheme(t.theme ?? teamTheme, t.design);
  const bytes = await buildDeck(sampleDecks[t.id] ?? planFromSlides(t.slides, t.topic), theme, t.transition && t.transition !== "original" ? t.transition : theme.transition, t.topic);
  await putDeck(t.id, bytes);
  return bytes;
}

/** Slide summaries the rest of the app shows (titles, notes, minutes), read from the file. */
export function summarize(doc: PptxDoc, prev: Slide[]): Slide[] {
  return Array.from({ length: doc.count }, (_, i) => ({
    kind: prev[i]?.kind ?? "idea",
    title: doc.title(i),
    bullets: [],
    notes: doc.notes(i),
    minutes: prev[i]?.minutes ?? 2,
    ...(prev[i]?.custom ? { custom: true } : {}),
  }));
}

export async function downloadBytes(bytes: Uint8Array, name: string) {
  const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "training"}.pptx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadTraining(t: Training, teamTheme: ThemeId) {
  await downloadBytes(await loadDeck(t, teamTheme), t.topic);
}

/**
 * A training's deck for viewing or editing. `doc` is the parsed file; call
 * `commit` after changing it to save the file and re-render. `rev` changes on
 * every commit.
 */
export function useDeck(t: Training | undefined, teamTheme: ThemeId) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [doc, setDoc] = useState<PptxDoc | null>(null);
  const [rev, setRev] = useState(0);
  const [error, setError] = useState("");
  const id = t?.id;
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!id || !tRef.current) return;
    let live = true;
    setBytes(null);
    setDoc(null);
    loadDeck(tRef.current, teamTheme)
      .then(async (b) => {
        const d = await PptxDoc.load(b);
        if (live) {
          setBytes(b);
          setDoc(d);
        }
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't open the slides."));
    return () => {
      live = false;
    };
  }, [id, teamTheme]);

  const commit = useCallback(async (next?: PptxDoc) => {
    const d = next ?? doc;
    if (!d || !id) return null;
    const b = await d.save();
    await putDeck(id, b);
    if (next) setDoc(next);
    setBytes(b);
    setRev((r) => r + 1);
    return d;
  }, [doc, id]);

  /** Replace the whole file (upload or theme rebuild). */
  const replace = useCallback(async (b: Uint8Array) => {
    if (!id) return null;
    const d = await PptxDoc.load(b);
    await putDeck(id, b);
    setDoc(d);
    setBytes(b);
    setRev((r) => r + 1);
    return d;
  }, [id]);

  return { bytes, doc, rev, error, commit, replace };
}
