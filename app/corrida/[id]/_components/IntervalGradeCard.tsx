import { formatPace } from "../../../lib/format";
import {
  describeGrade,
  paceMarkerPosition,
  type GradedRep,
  type IntervalGrade,
  type PaceRange,
} from "../../../lib/interval-grade";

const pace = (sec: number) => formatPace(sec).replace("/km", "");
const rangeLabel = (range: PaceRange) => `${pace(range.fastSec)}–${pace(range.slowSec)}`;

function verdict(rep: GradedRep) {
  if (rep.status === "dentro") return "na faixa";
  if (rep.status === "rapido") return `${rep.offSec} s rápido`;
  if (rep.status === "lento") return `${rep.offSec} s lento`;
  return rep.status === "subida" ? "subida" : "sem volta";
}

/** Cada tiro contra a faixa prescrita no COROS. */
export default function IntervalGradeCard({ grade }: { grade: IntervalGrade }) {
  const { groups, work, recovery } = grade;
  const perfect = work.total > 0 && work.inRange === work.total;

  return (
    <section className="ui-card ui-card--pad ui-stack" aria-labelledby="corrida-tiros">
      <div className="corrida-explorer__head">
        <h2 id="corrida-tiros" className="ui-h2">Tiros na faixa</h2>
        {work.total ? (
          <span className="ui-num" style={{ fontSize: 20, color: perfect ? "var(--ui-good)" : undefined }}>
            {work.inRange} de {work.total}
          </span>
        ) : null}
      </div>
      <p style={{ fontSize: 14 }}>{describeGrade(grade)}</p>

      {groups.map((group, groupIndex) => (
        <div key={groupIndex}>
          <p className="tiros-group">
            <strong>{group.title}</strong>
            <span className="ui-muted">
              {group.range ? `pedido ${rangeLabel(group.range)}` : "cada um com a sua faixa"}
              {group.uphill ? " · subida" : ""}
            </span>
          </p>
          <ol className="tiros-list">
            {group.reps.map((rep, index) => (
              <li key={index} className="tiros-row" data-wide={group.range ? undefined : ""}>
                <span className="ui-muted tiros-row__label">
                  {rep.label}
                  {group.range ? null : <small>{rangeLabel(rep.range)}</small>}
                </span>
                <span className="tiros-row__track" aria-hidden="true">
                  <span className="tiros-row__band" />
                  {rep.paceSec !== null ? (
                    <span
                      className="tiros-row__dot"
                      data-status={rep.status}
                      style={{ left: `${paceMarkerPosition(rep.paceSec, rep.range)}%` }}
                    />
                  ) : null}
                </span>
                <span className="ui-num tiros-row__pace">{rep.paceSec !== null ? pace(rep.paceSec) : "—"}</span>
                <span className="tiros-row__verdict" data-status={rep.status}>{verdict(rep)}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}

      {recovery ? (
        <p style={{ fontSize: 14 }}>
          <span className="ui-muted">Recuperações:</span> {recovery.inRange} de {recovery.total} na faixa
          {recovery.fast ? `, ${recovery.fast} ${recovery.fast === 1 ? "rápida" : "rápidas"} demais` : ""}
          {recovery.slow ? `, ${recovery.slow} mais ${recovery.slow === 1 ? "lenta" : "lentas"}` : ""}.
        </p>
      ) : null}
      <p className="ui-muted" style={{ fontSize: 12 }}>
        Verde é a faixa pedida no COROS: à direita dela, mais rápido; à esquerda, mais lento. Diferenças em segundos por km.
      </p>
    </section>
  );
}
