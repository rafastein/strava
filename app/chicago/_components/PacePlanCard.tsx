"use client";

import { useState } from "react";

export type PacePlanRow = { label: string; distance: string | null; clock: string };

type Unit = "km" | "mi";

type Props = {
  finishClock: string;
  paceKm: string;
  paceMi: string;
  km: PacePlanRow[];
  mi: PacePlanRow[];
};

const UNITS: Array<{ key: Unit; label: string }> = [
  { key: "km", label: "km" },
  { key: "mi", label: "milhas" },
];

/** Quadro de passagens com seletor km/milhas (as placas de Chicago são por milha). */
export default function PacePlanCard({ finishClock, paceKm, paceMi, km, mi }: Props) {
  const [unit, setUnit] = useState<Unit>("km");
  const rows = unit === "km" ? km : mi;
  const pace = unit === "km" ? paceKm : paceMi;

  return (
    <section className="ui-card ui-stack" aria-labelledby="chicago-pace-title">
      <div style={{ padding: "20px 20px 0", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h2 id="chicago-pace-title" className="ui-h2">Passagens para sub-3:30</h2>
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
        <p className="ui-muted">
          Pace constante de {pace}, chegada em {finishClock}.{" "}
          {unit === "mi"
            ? "Chicago sinaliza cada milha; as placas de 5 km também existem, mas a milha é a referência do percurso."
            : "O GPS costuma marcar mais que 42,2 km entre os prédios de Chicago: guie-se pelas placas."}
        </p>
      </div>
      <div className="ui-list">
        {rows.map((row) => (
          <div key={row.label} className="ui-row" style={{ minHeight: 44 }}>
            <span className="ui-muted" style={{ color: "var(--ui-text-2)" }}>
              {row.label}
              {row.distance ? ` · ${row.distance}` : ""}
            </span>
            <span className="ui-num" style={{ fontSize: 15 }}>{row.clock}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
