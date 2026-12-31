"use client";

import { useState } from "react";
import { formatDuration, formatPace } from "../../../lib/format";
import { findExtremes, segmentBarWidths, type Segment } from "../../../lib/run-detail";

type View = "km" | "laps";

/** Parciais por km e, quando o relógio marcou blocos ou tiros, também por volta. */
export default function SegmentsCard({ km, laps }: { km: Segment[]; laps: Segment[] }) {
  const [view, setView] = useState<View>("km");
  const segments = view === "km" ? km : laps;
  const { fastest, slowest } = findExtremes(segments);
  const widths = segmentBarWidths(segments);

  return (
    <section className="ui-card" aria-labelledby="corrida-parciais">
      <div className="corrida-seg__head">
        <h2 id="corrida-parciais" className="ui-h2">Parciais</h2>
        {laps.length ? (
          <div className="ui-seg" role="group" aria-label="Ver parciais por">
            <button type="button" className="ui-seg__item" aria-pressed={view === "km"} onClick={() => setView("km")}>km</button>
            <button type="button" className="ui-seg__item" aria-pressed={view === "laps"} onClick={() => setView("laps")}>voltas</button>
          </div>
        ) : null}
      </div>
      <ol className="corrida-seg">
        {segments.map((segment, index) => {
          const note = index === fastest ? "mais rápido" : index === slowest ? "mais lento" : null;
          const detail = view === "laps" ? `${segment.distanceM} m · ${formatDuration(segment.timeSec)}` : note;
          return (
            <li key={index} className="corrida-seg__row">
              <span className="corrida-seg__label">{segment.label}</span>
              <span className="corrida-seg__track">
                <span
                  className="corrida-seg__bar"
                  data-kind={index === fastest ? "fast" : segment.partial ? "partial" : undefined}
                  style={{ width: `${widths[index]}%` }}
                />
                {detail ? <span className="corrida-seg__note">{detail}</span> : null}
              </span>
              <span className="ui-num corrida-seg__pace">{formatPace(segment.paceSec).replace("/km", "")}</span>
              <span className="ui-muted corrida-seg__hr">{segment.hr ?? "—"}</span>
            </li>
          );
        })}
      </ol>
      <p className="ui-muted corrida-seg__foot">Pace em min/km e FC média em bpm.</p>
    </section>
  );
}
