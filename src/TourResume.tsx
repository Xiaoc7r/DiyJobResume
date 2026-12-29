import { memo, useMemo } from "react";
import type { CSSProperties } from "react";
import type { Resume } from "./flow";
import { lineHtml, rowStyle } from "./render";
import { resumeFonts } from "./resumeFonts";
import { headerLines, lineDesignResolver } from "./templateStyle";
import { sourceContentStyle, sourceFrameStyle } from "./freeform";
import { FreeLayers, usePaperLayers } from "./FreeLayers";

/** Uses the same flow styles, source overrides and vector layers as the real editor. */
export const TourResume = memo(function TourResume({
  doc,
  scale,
  grid,
  height,
  editing,
  changed,
}: {
  doc: Resume;
  scale: number;
  grid?: boolean;
  height?: number;
  editing?: boolean;
  changed?: string;
}) {
  const designs = useMemo(() => lineDesignResolver(doc), [doc]);
  const headers = useMemo(
    () => new Set(headerLines(doc.lines).map((line) => line.id)),
    [doc.lines],
  );
  const layers = usePaperLayers(doc.freeform?.pages);
  const page = doc.freeform?.pages[0],
    s = doc.settings;
  return (
    <article
      className={`tour-paper resume-paper template-${doc.template} ${grid ? "tour-grid" : ""} ${editing ? "tour-paper-editing" : ""}`}
      data-demo-template={doc.template}
      style={
        {
          zoom: scale,
          width: page?.width || 794,
          height: height || page?.height || 1165,
          padding: `${s.top}px ${s.right}px ${s.bottom}px ${s.left}px`,
          fontFamily: resumeFonts[s.font].stack,
          "--accent": s.accent,
          "--ink": s.color,
          "--body-align": s.justify ? "justify" : "start",
          "--header-align": s.headerAlign === "left" ? "left" : "center",
          "--tour-art-height": `${page?.height || 1165}px`,
        } as CSSProperties
      }
    >
      <FreeLayers ready={layers.forPage(0)} plane="background" />
      {doc.lines
        .filter((line) => line.kind !== "blank")
        .map((line) => (
          <div
            className="paper-row"
            style={sourceFrameStyle(designs(line))}
            key={line.id}
          >
            <div
              className={`flow-row row-${line.kind} ${headers.has(line.id) ? "row-header" : ""}`}
              data-tour-line={line.kind}
              data-line-align={line.align}
              style={{
                ...rowStyle(line, s),
                ...sourceContentStyle(designs(line)),
              }}
              dangerouslySetInnerHTML={{ __html: lineHtml(line) }}
            />
          </div>
        ))}
      {doc.pictures.map((p) => (
        <img
          className="tour-original-picture"
          key={p.id}
          src={p.src}
          alt=""
          style={{ left: p.x, top: p.y, width: p.w, height: p.h }}
        />
      ))}
      <FreeLayers ready={layers.forPage(0)} plane="foreground" />
      {changed && (
        <span className="tour-style-change" key={changed}>
          {changed}
        </span>
      )}
    </article>
  );
});
