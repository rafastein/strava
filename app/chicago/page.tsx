// Sempre renderiza na hora: contagem e projeção mudam todo dia.
export const revalidate = 0;

import Link from "next/link";
import Navbar from "../components/Navbar";
import { formatDayMonth, formatKm, formatPace } from "../lib/format";
import {
  CHICAGO_CYCLE_START_KEY,
  CHICAGO_CYCLE_WEEKS,
  CHICAGO_GOAL,
  CHICAGO_RACE_DATE_KEY,
  CHICAGO_TAPER_START_KEY,
  buildChicagoPacePlan,
  compareWithChicagoGoal,
  formatGap,
  formatRaceClock,
  getChicagoCycleStatus,
  type ChicagoPhaseId,
} from "../lib/chicago";
import { getRaceCalendarTodayKey } from "../lib/race-calendar";
import { getValidStravaAccessToken } from "../lib/strava-auth";
import { formatPrTime, getDynamicAthleteProfile } from "../lib/strava-prs";
import { pacesFromVdot } from "../lib/vdot";

export const metadata = { title: "Chicago 2027 · Rafael Cabral" };

const PHASES: Array<{ id: ChicagoPhaseId; label: string; range: string; description: string }> = [
  {
    id: "base",
    label: "Base",
    range: `até ${formatDayMonth("2027-06-06")}`,
    description: "Volume, força e as provas do calendário de 2027.",
  },
  {
    id: "specific",
    label: "Ciclo específico",
    range: `${formatDayMonth(CHICAGO_CYCLE_START_KEY)} a ${formatDayMonth("2027-09-19")}`,
    description: "Longões progredindo até 30–35 km, blocos em ritmo de maratona e limiar.",
  },
  {
    id: "taper",
    label: "Polimento",
    range: `${formatDayMonth(CHICAGO_TAPER_START_KEY)} a ${formatDayMonth("2027-10-09")}`,
    description: "Três semanas reduzindo o volume e mantendo a intensidade.",
  },
  {
    id: "race-day",
    label: "Prova",
    range: "domingo, 10 out 2027",
    description: "Largada às 7h30 de Chicago (9h30 em Brasília).",
  },
];

const PHASE_ORDER: ChicagoPhaseId[] = ["base", "specific", "taper", "race-day", "done"];

async function getProjection() {
  try {
    const accessToken = await getValidStravaAccessToken();
    if (!accessToken) return null;
    const profile = await getDynamicAthleteProfile(accessToken);
    if (!profile.vdot) return { profile, marathonPace: null };
    return { profile, marathonPace: pacesFromVdot(profile.vdot).marathon };
  } catch {
    // A projeção é um complemento: sem Strava, a página continua com a meta e o plano.
    return null;
  }
}

export default async function ChicagoPage() {
  const todayKey = getRaceCalendarTodayKey();
  const status = getChicagoCycleStatus(todayKey);
  const projection = await getProjection();
  const gap = compareWithChicagoGoal(projection?.marathonPace);
  const pacePlan = buildChicagoPacePlan();
  const finish = pacePlan[pacePlan.length - 1];
  const currentPhaseIndex = status ? PHASE_ORDER.indexOf(status.phase) : -1;
  const prs = projection?.profile.prs;

  return (
    <div className="ui-page">
      <Navbar />
      <main className="ui-container" style={{ maxWidth: 760 }}>
        <header className="ui-header">
          <div>
            <p className="ui-header__eyebrow">Meta da temporada 2027 · primeira Major</p>
            <h1 className="ui-title">Chicago</h1>
          </div>
        </header>

        <div className="hoje-col">
          {/* ── A prova ── */}
          <section className="ui-card ui-card--pad ui-stack" aria-labelledby="chicago-race-title">
            <div className="ui-section__head" style={{ padding: 0, alignItems: "center" }}>
              <p className="ui-label-accent">{status?.phaseLabel ?? "Meta"}</p>
              <span className="ui-muted">domingo, 10 out 2027</span>
            </div>
            <div>
              <h2 id="chicago-race-title" className="hoje-race__title">{CHICAGO_GOAL.raceName}</h2>
              <p className="ui-muted" style={{ fontSize: 14, marginTop: 4 }}>
                42,195 km · Estados Unidos · Abbott World Marathon Majors
              </p>
            </div>

            {status && status.phase !== "done" ? (
              <div className="hoje-race__row">
                <p className="hoje-race__count">
                  {status.phase === "race-day" ? (
                    <span className="hoje-race__count-value">Hoje</span>
                  ) : (
                    <>
                      <span className="hoje-race__count-value">{status.daysToRace}</span>
                      <span className="hoje-race__count-unit">dias</span>
                    </>
                  )}
                </p>
                <p className="hoje-race__pr">
                  <span className="ui-muted" style={{ fontSize: 12 }}>Meta</span>
                  <span className="hoje-race__pr-value">sub-3:30</span>
                  <span className="ui-muted" style={{ fontSize: 12 }}>{formatPace(CHICAGO_GOAL.targetPaceSecPerKm)}</span>
                </p>
              </div>
            ) : (
              <p style={{ fontSize: 14, color: "var(--ui-text-2)" }}>
                A prova já passou. O resultado entra aqui quando a atividade sincronizar com o Strava.
              </p>
            )}

            {status && status.phase !== "done" ? (
              <p className="ui-muted">
                {status.phase === "base"
                  ? `${status.weeksToRace} semanas até a prova. O ciclo específico de ${CHICAGO_CYCLE_WEEKS} semanas começa em ${formatDayMonth(CHICAGO_CYCLE_START_KEY)}, daqui a ${status.daysToCycleStart} dias.`
                  : status.cycleWeek
                    ? `Semana ${status.cycleWeek} de ${CHICAGO_CYCLE_WEEKS} do ciclo específico.`
                    : null}
              </p>
            ) : null}
          </section>

          {/* ── Fases ── */}
          <section className="ui-section" aria-labelledby="chicago-phases-title">
            <div className="ui-section__head">
              <h2 id="chicago-phases-title" className="ui-h2">Caminho até a largada</h2>
            </div>
            {status && (status.phase === "specific" || status.phase === "taper") ? (
              <div
                role="progressbar"
                aria-label="Progresso do ciclo específico"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(status.cycleProgress * 100)}
                style={{ height: 6, borderRadius: 999, background: "var(--ui-border)", overflow: "hidden", margin: "0 4px 12px" }}
              >
                <div style={{ width: `${status.cycleProgress * 100}%`, height: "100%", background: "var(--ui-accent)" }} />
              </div>
            ) : null}
            <ol className="ui-card ui-list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {PHASES.map((phase) => {
                const index = PHASE_ORDER.indexOf(phase.id);
                const isCurrent = index === currentPhaseIndex;
                const isPast = currentPhaseIndex > index;
                return (
                  <li key={phase.id} className="ui-row" aria-current={isCurrent ? "step" : undefined} style={{ alignItems: "flex-start" }}>
                    <span className="ui-row__main">
                      <span className="ui-row__title" style={{ color: isCurrent ? "var(--ui-accent)" : isPast ? "var(--ui-text-2)" : undefined }}>
                        {phase.label}
                        {isCurrent ? " · agora" : isPast ? " · feito" : ""}
                      </span>
                      <span className="ui-muted">{phase.description}</span>
                    </span>
                    <span className="ui-muted" style={{ whiteSpace: "nowrap", fontSize: 13 }}>{phase.range}</span>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* ── Onde estou ── */}
          <section className="ui-card ui-card--pad ui-stack" aria-labelledby="chicago-projection-title">
            <div>
              <h2 id="chicago-projection-title" className="ui-h2">Projeção de hoje × meta</h2>
              <p className="ui-muted">VDOT dos seus recordes dos últimos 12 meses, convertido para a maratona.</p>
            </div>
            {gap && projection?.profile.vdot ? (
              <>
                <div className="hoje-race__row">
                  <p className="hoje-race__count">
                    <span className="hoje-race__count-value" style={{ fontSize: 44, color: gap.onTarget ? "var(--ui-good)" : undefined }}>
                      {formatRaceClock(gap.projectedSec)}
                    </span>
                  </p>
                  <p className="hoje-race__pr">
                    <span className="ui-muted" style={{ fontSize: 12 }}>{gap.onTarget ? "abaixo da meta" : "acima da meta"}</span>
                    <span className="hoje-race__pr-value">{gap.onTarget ? "−" : "+"}{formatGap(gap.gapSec)}</span>
                    <span className="ui-muted" style={{ fontSize: 12 }}>
                      {gap.gapPerKmSec === 0 ? "no pace" : `${gap.onTarget ? "−" : "+"}${Math.abs(gap.gapPerKmSec).toLocaleString("pt-BR")} s/km`}
                    </span>
                  </p>
                </div>
                <dl className="ui-dl">
                  <div><dt>VDOT</dt><dd>{projection.profile.vdot.toLocaleString("pt-BR")}</dd></div>
                  <div><dt>Pace projetado</dt><dd>{formatPace(projection.marathonPace)}</dd></div>
                  <div><dt>Melhor meia</dt><dd>{prs?.half ? formatPrTime(prs.half.timeSec) : "—"}</dd></div>
                  <div><dt>Melhor maratona</dt><dd>{prs?.marathon ? formatPrTime(prs.marathon.timeSec) : "—"}</dd></div>
                </dl>
                <p className="ui-muted">
                  É uma estimativa de forma atual, não uma previsão para outubro. O ciclo específico é que fecha a diferença.
                </p>
              </>
            ) : (
              <p className="ui-muted">A projeção aparece quando o Strava estiver conectado e houver recordes recentes de meia ou maratona.</p>
            )}
          </section>

          {/* ── Plano de pace ── */}
          <section className="ui-card ui-stack" aria-labelledby="chicago-pace-title">
            <div style={{ padding: "20px 20px 0" }}>
              <h2 id="chicago-pace-title" className="ui-h2">Passagens para sub-3:30</h2>
              <p className="ui-muted">
                Pace constante de {formatPace(CHICAGO_GOAL.targetPaceSecPerKm)}, chegada em {formatRaceClock(finish.elapsedSec)}.
                O GPS costuma marcar mais que 42,2 km entre os prédios de Chicago: guie-se pelas placas.
              </p>
            </div>
            <div className="ui-list">
              {pacePlan.map((checkpoint) => (
                <div key={checkpoint.label} className="ui-row" style={{ minHeight: 44 }}>
                  <span className="ui-muted" style={{ color: "var(--ui-text-2)" }}>
                    {checkpoint.label}
                    {checkpoint.label === "Meia" || checkpoint.label === "Chegada" ? ` · ${formatKm(checkpoint.km, 1)}` : ""}
                  </span>
                  <span className="ui-num" style={{ fontSize: 15 }}>{formatRaceClock(checkpoint.elapsedSec)}</span>
                </div>
              ))}
            </div>
          </section>

          {/* ── Continuar ── */}
          <nav className="ui-card ui-list" aria-label="Continuar" style={{ marginTop: 12 }}>
            {[
              { href: "/longoes", label: "Longões", description: "Planejado × executado." },
              { href: "/provas", label: "Calendário de provas", description: "As meias de 2027 no caminho." },
              { href: "/buenos-aires", label: "Buenos Aires 2026", description: "O último ciclo de maratona, para comparar." },
            ].map((link) => (
              <Link key={link.href} href={link.href} className="ui-row">
                <span className="ui-row__main">
                  <span className="ui-row__title">{link.label}</span>
                  <span className="ui-muted">{link.description}</span>
                </span>
                <svg className="ui-row__chevron" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            ))}
          </nav>
        </div>
      </main>
      <footer className="ui-footer">Rafael Cabral · Chicago {CHICAGO_RACE_DATE_KEY.slice(0, 4)} · rumo ao sub-3:30</footer>
    </div>
  );
}
