// Sempre renderiza na hora; as respostas do Strava têm cache próprio de 5 minutos.
export const revalidate = 0;

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Navbar from "../../components/Navbar";
import { KNOWN_GEAR_NAME_FALLBACKS, getShoeMaxKm } from "../../lib/equipment-recommendation";
import { formatDuration, formatKm, formatLongDate, formatNumber, formatPace, formatPaceFromDistance } from "../../lib/format";
import { computeRunDrift, describeDrift } from "../../lib/hr-drift";
import { gradeIntervals } from "../../lib/interval-grade";
import { getStructuredPlannedWorkout } from "../../lib/planned-workout";
import { parseActivityId } from "../../lib/rate-limit";
import {
  DEFAULT_PACE_ZONES,
  buildKmSegments,
  buildLapSegments,
  buildRunPoints,
  computePaceZones,
  hasIntervals,
} from "../../lib/run-detail";
import { getRunWeather } from "../../lib/run-weather-cache";
import { getValidStravaAccessToken } from "../../lib/strava-auth";
import {
  getStravaActivityStreams,
  getStravaAthleteZones,
  getStravaRunDetail,
  isRunActivity,
} from "../../lib/strava-client";
import RunExplorer from "./_components/RunExplorer";
import IntervalGradeCard from "./_components/IntervalGradeCard";
import SegmentsCard from "./_components/SegmentsCard";
import WeatherCard from "./_components/WeatherCard";

export const metadata: Metadata = {
  title: "Corrida · Rafael Cabral",
  robots: { index: false },
};

const ZONE_COLORS = ["#6b727c", "#6aa8ff", "#3ddc97", "#f5d565", "#f5a623", "#ff8a7a"];

function Notice({ title, text, stravaUrl }: { title: string; text: string; stravaUrl: string }) {
  return (
    <div className="ui-page">
      <Navbar />
      <main className="ui-container" style={{ maxWidth: 760, paddingTop: 20 }}>
        <div className="ui-card ui-card--pad ui-stack">
          <div>
            <h1 className="ui-h2">{title}</h1>
            <p className="ui-muted" style={{ marginTop: 4 }}>{text}</p>
          </div>
          <a className="ui-btn ui-btn--ghost" href={stravaUrl} target="_blank" rel="noopener noreferrer">Abrir no Strava</a>
          <Link className="ui-btn ui-btn--ghost" href="/">Voltar para Hoje</Link>
        </div>
      </main>
    </div>
  );
}

export default async function CorridaPage({ params }: { params: Promise<{ id: string }> }) {
  const activityId = parseActivityId((await params).id);
  if (activityId === null) notFound();

  const stravaUrl = `https://www.strava.com/activities/${activityId}`;
  const token = await getValidStravaAccessToken();
  const run = token ? await getStravaRunDetail(activityId, token) : null;

  if (!run) {
    return (
      <Notice
        title="Não consegui abrir esta corrida"
        text="O Strava não respondeu ou a atividade não existe. Tente de novo em alguns instantes."
        stravaUrl={stravaUrl}
      />
    );
  }
  if (!isRunActivity(run)) notFound();
  // O site é público: o que está como "só eu" no Strava não aparece aqui.
  if (run.private || run.visibility === "only_me") {
    return (
      <Notice
        title="Corrida privada"
        text="Esta atividade está visível só para você no Strava, por isso não aparece no site."
        stravaUrl={stravaUrl}
      />
    );
  }

  const startLocal = run.start_date_local ?? run.start_date;
  const [streams, athleteZones, planned, weather] = await Promise.all([
    getStravaActivityStreams(
      activityId,
      ["time", "distance", "latlng", "heartrate", "altitude", "velocity_smooth"],
      token,
      "high",
    ),
    getStravaAthleteZones(token),
    // Sem a prescrição a página só perde a nota dos tiros.
    getStructuredPlannedWorkout(startLocal.slice(0, 10)).catch(() => null),
    getRunWeather({
      id: activityId,
      latlng: run.start_latlng,
      startDate: run.start_date,
      durationSec: run.elapsed_time || run.moving_time,
    }),
  ]);

  const time = streams?.time?.data ?? [];
  const points = buildRunPoints({
    time,
    distance: streams?.distance?.data ?? [],
    latlng: streams?.latlng?.data as [number, number][] | undefined,
    heartrate: streams?.heartrate?.data,
    altitude: streams?.altitude?.data,
  });
  const grade = planned?.data ? gradeIntervals(planned.data.steps, run.laps ?? []) : null;
  const lapSegments = buildLapSegments(run.laps ?? []);
  const drift = computeRunDrift({
    time,
    distance: streams?.distance?.data ?? [],
    heartrate: streams?.heartrate?.data ?? [],
    altitude: streams?.altitude?.data,
  });
  // Tiros curtos somem na média do km: nas corridas curtas, as voltas do relógio também decidem.
  const driftApplies = Boolean(drift?.steady && !(drift.short && hasIntervals(lapSegments)));
  const driftReading = drift && driftApplies && !drift.short ? describeDrift(drift.driftPct) : null;
  const configuredZones = athleteZones?.pace?.zones ?? [];
  const zones = computePaceZones(
    time,
    streams?.velocity_smooth?.data ?? [],
    configuredZones.length ? configuredZones : DEFAULT_PACE_ZONES,
  );
  const kmSegments = buildKmSegments(run.splits_metric ?? []);

  const isRace = run.workout_type === 1;
  const place = run.location_city ?? null;
  // Em prova vale o tempo de relógio, como no resultado oficial.
  const mainTime = isRace ? run.elapsed_time : run.moving_time;

  const gearName = run.gear_id ? (KNOWN_GEAR_NAME_FALLBACKS[run.gear_id] ?? run.gear?.name ?? null) : null;
  const gearKm = run.gear?.distance ? run.gear.distance / 1000 : null;
  const gearMaxKm = gearName ? getShoeMaxKm(gearName) : null;

  const stats = [
    { label: "FC média", value: run.average_heartrate ? `${formatNumber(run.average_heartrate)} bpm` : null },
    { label: "FC máxima", value: run.max_heartrate ? `${formatNumber(run.max_heartrate)} bpm` : null },
    // O Strava conta os passos de uma perna só.
    { label: "cadência", value: run.average_cadence ? `${formatNumber(run.average_cadence * 2)} ppm` : null },
    { label: "potência", value: run.average_watts ? `${formatNumber(run.average_watts)} W` : null },
    { label: "subida", value: `${formatNumber(run.total_elevation_gain ?? 0)} m` },
    { label: "calorias", value: run.calories ? formatNumber(run.calories) : null },
  ].filter((stat): stat is { label: string; value: string } => stat.value !== null);

  return (
    <div className="ui-page">
      <Navbar />
      <main className="ui-container" style={{ maxWidth: 760 }}>
        <header className="ui-header">
          <div style={{ minWidth: 0 }}>
            <p className="ui-header__eyebrow">
              {[formatLongDate(startLocal.slice(0, 10)), startLocal.slice(11, 16).replace(":", "h"), place]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <h1 className="ui-title" style={{ overflowWrap: "anywhere" }}>{run.name}</h1>
          </div>
          {isRace ? <span className="ui-chip" style={{ color: "var(--ui-accent)" }}>Prova</span> : null}
        </header>

        <div className="hoje-col">
          <section className="ui-card ui-card--pad ui-stack" aria-label="Resumo">
            <dl className="corrida-main">
              <div><dt>Distância</dt><dd>{formatKm(run.distance / 1000, 2)}</dd></div>
              <div><dt>Tempo</dt><dd>{formatDuration(mainTime)}</dd></div>
              <div><dt>Pace</dt><dd>{formatPaceFromDistance(run.distance, mainTime)}</dd></div>
            </dl>
            <dl className="corrida-stats">
              {stats.map((stat) => (
                <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>
              ))}
            </dl>
          </section>

          {points.length ? <RunExplorer points={points} /> : null}

          {grade ? <IntervalGradeCard grade={grade} /> : null}

          {drift ? (
            <section className="ui-card ui-card--pad ui-stack" aria-labelledby="corrida-deriva">
              <div className="corrida-explorer__head">
                <h2 id="corrida-deriva" className="ui-h2">Deriva de FC</h2>
                {driftApplies ? (
                  <span className="ui-num" style={{ fontSize: 20, color: driftReading?.color }}>
                    {formatNumber(drift.driftPct, 1)}%
                  </span>
                ) : null}
              </div>
              <p style={{ fontSize: 14 }}>
                {driftReading ? (
                  <><strong style={{ color: driftReading.color }}>{driftReading.label}.</strong> {driftReading.text}</>
                ) : driftApplies ? (
                  "Corrida de menos de 1 h: a referência de 5% não vale aqui. Compare com outras de mesma distância e esforço, não com os longões."
                ) : (
                  "O ritmo variou demais, como em tiros e blocos. Aqui a deriva não mede resistência."
                )}
              </p>
              <div className="deriva-halves">
                <span className="ui-muted">1ª metade</span>
                <span className="ui-num">{formatPace(drift.first.paceSec)}</span>
                <span className="ui-num">{drift.first.hr} bpm</span>
                <span className="ui-muted">2ª metade</span>
                <span className="ui-num">{formatPace(drift.second.paceSec)}</span>
                <span className="ui-num">{drift.second.hr} bpm</span>
              </div>
              <p className="ui-muted" style={{ fontSize: 12 }}>
                Pace ajustado à subida, sem os {drift.warmupSec / 60} primeiros minutos.
                {driftReading ? " Abaixo de 5% é a referência de boa resistência." : ""}
              </p>
            </section>
          ) : null}

          {weather && run.distance > 0 ? (
            <WeatherCard
              weather={weather}
              paceSec={mainTime / (run.distance / 1000)}
              intervals={hasIntervals(lapSegments)}
            />
          ) : null}

          {kmSegments.length ? <SegmentsCard km={kmSegments} laps={lapSegments} /> : null}

          {zones.length ? (
            <section className="ui-card ui-card--pad ui-stack" aria-labelledby="corrida-zonas">
              <h2 id="corrida-zonas" className="ui-h2">Zonas de pace</h2>
              <div className="corrida-zones__bar" aria-hidden="true">
                {zones.map((zone, index) =>
                  zone.timeSec > 0 ? (
                    <span key={zone.zone} style={{ flexGrow: zone.timeSec, background: ZONE_COLORS[index % ZONE_COLORS.length] }} />
                  ) : null,
                )}
              </div>
              <ul className="corrida-zones__list">
                {zones.map((zone, index) => (
                  <li key={zone.zone}>
                    <span className="corrida-zones__dot" style={{ background: ZONE_COLORS[index % ZONE_COLORS.length] }} aria-hidden="true" />
                    <span className="corrida-zones__name">Z{zone.zone}</span>
                    <span className="ui-muted">{zone.range}</span>
                    <span className="ui-num corrida-zones__time">{formatDuration(zone.timeSec)}</span>
                    <span className="ui-muted corrida-zones__pct">{zone.pct}%</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {gearName ? (
            <Link href="/equipamentos" className="ui-card ui-row">
              <span className="ui-row__main">
                <span className="ui-muted">Tênis</span>
                <span className="ui-row__title">{gearName}</span>
              </span>
              {gearKm ? (
                <span className="ui-row__side">
                  <span className="ui-row__value">{formatKm(gearKm, 0)}</span>
                  {gearMaxKm ? <span className="ui-muted">de {formatNumber(gearMaxKm)}</span> : null}
                </span>
              ) : null}
            </Link>
          ) : null}

          <a className="ui-btn ui-btn--ghost" href={stravaUrl} target="_blank" rel="noopener noreferrer">Abrir no Strava</a>
        </div>
      </main>
    </div>
  );
}
