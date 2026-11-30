"use client";

// Draws one slide of a .pptx in the page. The drawing is close to PowerPoint
// but not exact; the downloaded file is the real thing. A YouTube video on the
// slide gets a real player laid over where PowerPoint shows it.

import { useEffect, useRef, useState } from "react";
import type { PptxViewer } from "@aiden0z/pptx-renderer";
import type { SlideVideo } from "@/lib/pptxDoc";

const viewers = new WeakMap<Uint8Array, Promise<PptxViewer>>();

function viewerFor(bytes: Uint8Array) {
  let v = viewers.get(bytes);
  if (!v) {
    v = (async () => {
      const { PptxViewer, parseZip, buildPresentation, RECOMMENDED_ZIP_LIMITS } = await import("@aiden0z/pptx-renderer");
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const files = await parseZip(buf, RECOMMENDED_ZIP_LIMITS);
      const host = document.createElement("div");
      host.style.cssText = "position:absolute;left:-99999px;top:0;width:960px;height:540px;overflow:hidden";
      host.setAttribute("aria-hidden", "true");
      document.body.appendChild(host);
      const viewer = new PptxViewer(host, { width: 960 });
      viewer.load(buildPresentation(files));
      return viewer;
    })();
    viewers.set(bytes, v);
  }
  return v;
}

export function SlideRender({
  bytes,
  index,
  width,
  video,
  label,
}: {
  bytes: Uint8Array | null;
  index: number;
  width?: number; // fixed width (thumbnails); omit to fill the container
  video?: SlideVideo | null; // show a playable YouTube player here
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(width ?? 0);
  const [failed, setFailed] = useState(false);

  // Track the container width when no fixed width is given.
  useEffect(() => {
    if (width || !box.current) return;
    const el = box.current;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el);
    setW(Math.round(el.clientWidth));
    return () => ro.disconnect();
  }, [width]);

  useEffect(() => {
    const el = box.current?.querySelector<HTMLDivElement>("[data-slide]");
    if (!bytes || !el || !w) return;
    let handle: { dispose(): void } | null = null;
    let live = true;
    setFailed(false);
    viewerFor(bytes)
      .then((viewer) => {
        if (!live) return;
        el.replaceChildren();
        handle = viewer.renderThumbnailToContainer(index, el, { width: w });
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
      handle?.dispose();
    };
  }, [bytes, index, w]);

  const embed = video ? video.url.replace("/watch?v=", "/embed/") : "";

  return (
    <div ref={box} role="img" aria-label={label} className="relative w-full overflow-hidden bg-white" style={{ aspectRatio: "16 / 9", width: width ? `${width}px` : undefined }}>
      <div data-slide className="absolute inset-0" />
      {!bytes && <div className="absolute inset-0 animate-pulse bg-subtle" />}
      {failed && <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-muted">This slide couldn&apos;t be drawn here. Download the .pptx to see it.</p>}
      {video && embed && (
        <iframe
          title="YouTube video"
          src={embed}
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute border-0"
          style={{ left: `${video.x * 100}%`, top: `${video.y * 100}%`, width: `${video.w * 100}%`, height: `${video.h * 100}%` }}
        />
      )}
    </div>
  );
}
