export const revalidate = 0;

import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "../components/Navbar";
import { formatKm, formatNumber } from "../lib/format";
import { getManagedRaces, getRaceCalendarTodayKey } from "../lib/race-calendar";
import { buildRunYear, parseYear } from "../lib/run-year";
import { isRaceLikeActivity } from "../lib/strava-races";
import { getStravaActivities, getStravaRunActivities } from "../lib/strava-client";
import YearCalendar from "./_components/YearCalendar";

export const metadata: Metadata = { title: "Calendário do ano · Rafael Cabral" };

const DAY = 86_400;

/** Com `after`, o Strava devolve da mais antiga para a mais nova: a primeira diz onde o histórico começa. */
async function getFirstYear(currentYear: number) {
  const [oldest] = await getStravaActivities({ after: 3600, perPage: 1, maxPages: 1 });
  const year = Number(oldest?.start_date_local?.slice(0, 4));
  return year >= 2000 && year <= currentYear ? year : currentYear - 1;
}

async function loadYear(year: number) {
  // Um dia de folga de cada lado; o que vale é a data local da corrida.
  const after = Date.UTC(year, 0, 1) / 1000 - DAY;
  const before = Date.UTC(year + 1, 0, 1) / 1000 + DAY;
  const [activities, races] = await Promise.all([
    getStravaRunActivities({ after, before }),
    getManagedRaces().catch(() => null),
  ]);
  return buildRunYear(activities, year, (activity) => isRaceLikeActivity(activity, races?.races ?? []));
}

export default async function CalendarioPage({ searchParams }: { searchParams: Promise<{ ano?: string | string[] }> }) {
  const todayKey = getRaceCalendarTodayKey();
  const currentYear = Number(todayKey.slice(0, 4));
  const [{ ano }, firstYear] = await Promise.all([searchParams, getFirstYear(currentYear)]);

  const asked = parseYear(ano, firstYear, currentYear);
  let data = await loadYear(asked ?? currentYear);
  // Virada do ano: antes da primeira corrida, abre no ano que passou.
  if (asked === null && data.runs === 0 && currentYear > firstYear) data = await loadYear(currentYear - 1);

  const { year } = data;
  const count = (value: number, one: string, many: string) => `${formatNumber(value)} ${value === 1 ? one : many}`;

  return (
    <div className="ui-page">
      <Navbar />
      <main className="ui-container" style={{ maxWidth: 960 }}>
        <header className="ui-header">
          <div>
            <h1 className="ui-title">Calendário do ano</h1>
            <p className="ui-muted">Cada dia corrido, mais forte quanto mais km.</p>
          </div>
        </header>

        <section className="ui-card ui-card--pad ui-stack" aria-label={`Resumo de ${year}`}>
          <nav className="ano-nav" aria-label="Ano">
            {year > firstYear ? (
              <Link className="ano-nav__btn" href={`/calendario?ano=${year - 1}`} aria-label={`Ver ${year - 1}`}>‹</Link>
            ) : <span />}
            <span className="ano-nav__year">{year}</span>
            {year < currentYear ? (
              <Link className="ano-nav__btn" href={`/calendario?ano=${year + 1}`} aria-label={`Ver ${year + 1}`}>›</Link>
            ) : <span />}
          </nav>
          {data.runs ? (
            <>
              <p className="ano-total">{formatKm(data.km, 0)}</p>
              <dl className="corrida-stats">
                <div><dt>corridas</dt><dd>{formatNumber(data.runs)}</dd></div>
                <div><dt>dias correndo</dt><dd>{formatNumber(data.activeDays)}</dd></div>
                <div><dt>tempo</dt><dd>{formatNumber(data.timeSec / 3600)} h</dd></div>
                <div><dt>provas</dt><dd>{formatNumber(data.races)}</dd></div>
                <div><dt>média</dt><dd>{formatKm(data.km / data.runs)}</dd></div>
                <div><dt>mais seguidos</dt><dd>{count(data.longestStreak, "dia", "dias")}</dd></div>
              </dl>
            </>
          ) : (
            <p className="ui-muted" style={{ textAlign: "center" }}>Nenhuma corrida em {year} por enquanto.</p>
          )}
        </section>

        <YearCalendar key={year} months={data.months} todayKey={todayKey} />
      </main>
    </div>
  );
}
