"use client";

import { useState } from "react";
import { formatKm, formatNumber, formatPace } from "../../lib/format";
import {
  CHICAGO_PACE_GOALS,
  KM_PER_MILE,
  buildChicagoPacePlan,
  buildChicagoPacePlanMiles,
  formatRaceClock,
  paceForGoal,
  paceSecPerMile,
  type ChicagoPaceGoalKey,
} from "../../lib/chicago";

type Unit = "km" | "mi";

const UNITS: Array<{ key: Unit; label: string }> = [
  { key: "km", label: "km" },
  { key: "mi", label: "milhas" },
];

const isLabeledMark = (label: string) => label === "Meia" || label === "Chegada";

/** Quadro de passagens com seletor de meta e de unidade (as placas de Chicago são por milha). */
export default function PacePlanCard() {
  const [goalKey, setGoalKey] = useState<ChicagoPaceGoalKey>("sub330");
  const [unit, setUnit] = useState<Unit>("km");

  const goal = CHICAGO_PACE_GOALS.find((option) => option.key === goalKey) ?? CHICAGO_PACE_GOALS[3];
  const paceKm = paceForGoal(goal.goalTimeSec);
  const plan = unit === "km" ? buildChicagoPacePlan(paceKm) : buildChicagoPacePlanMiles(paceKm);
  const finish = plan[plan.length - 1];
  const pace = unit === "km" ? formatPace(paceKm) : formatPace(paceSecPerMile(paceKm)).replace("/km", "/mi");

  return (
    <section className="ui-card ui-stack" aria-labelledby="chicago-pace-title">
      <div style={{ padding: "20px 20px 0", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h2 id="chicago-pace-title" className="ui-h2">Passagens para {goal.label}</h2>
          <div className="ui-seg" role="group" aria-label="Unidade das passagens">
            {UNITS.map((option) => (
              <button
                key={option.key}
                type="button"
                className="ui-seg__item"
                aria-pressed={unit === option.key}
                onClick={() => setUnit(option.key)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="ui-seg" role="group" aria-label="Meta de tempo" style={{ alignSelf: "stretch" }}>
          {CHICAGO_PACE_GOALS.map((option) => (
            <button
              key={option.key}
              type="button"
              className="ui-seg__item"
              aria-pressed={goalKey === option.key}
              onClick={() => setGoalKey(option.key)}
              style={{ flex: 1, minWidth: 0, padding: "0 4px", fontSize: 13, whiteSpace: "nowrap" }}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="ui-muted">
          Pace constante de {pace}, chegada em {formatRaceClock(finish.elapsedSec)}.{" "}
          {unit === "mi"
            ? "Chicago sinaliza cada milha; as placas de 5 km também existem, mas a milha é a referência do percurso."
            : "O GPS costuma marcar mais que 42,2 km entre os prédios de Chicago: guie-se pelas placas."}
        </p>
      </div>
      <div className="ui-list">
        {plan.map((checkpoint) => (
          <div key={checkpoint.label} className="ui-row" style={{ minHeight: 44 }}>
            <span className="ui-muted" style={{ color: "var(--ui-text-2)" }}>
              {checkpoint.label}
              {isLabeledMark(checkpoint.label)
                ? ` · ${unit === "km" ? formatKm(checkpoint.km, 1) : `${formatNumber(checkpoint.km / KM_PER_MILE, 1)} mi`}`
                : ""}
            </span>
            <span className="ui-num" style={{ fontSize: 15 }}>{formatRaceClock(checkpoint.elapsedSec)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
