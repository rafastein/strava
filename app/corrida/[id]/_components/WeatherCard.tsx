import { formatNumber, formatPace } from "../../../lib/format";
import { computeHeatImpact, coolDayPace, type RunWeather } from "../../../lib/run-weather";

const pace = (sec: number) => formatPace(sec).replace("/km", "");
const pct = (value: number) => formatNumber(value, Number.isInteger(value) ? 0 : 1);

function heatText(weather: RunWeather, paceSec: number, intervals: boolean) {
  const impact = computeHeatImpact(weather);
  if (!impact) return null;
  if (impact.extreme) return <><strong>Calor extremo.</strong> Nessa combinação de calor e umidade, o pace não serve de referência.</>;
  if (impact.maxPct <= 0.5) return <><strong>Clima a favor.</strong> Não pesou no pace.</>;

  const verdict = impact.minPct >= 3 ? "Calor e umidade pesaram." : "Calor e umidade pesaram pouco.";
  const factor = intervals ? 0.5 : 1;
  const range = `${pct(impact.minPct * factor)} a ${pct(impact.maxPct * factor)}%`;
  if (intervals) return <><strong>{verdict}</strong> Em tiros, costuma custar de {range} no pace.</>;
  const cool = coolDayPace(paceSec, impact);
  return (
    <>
      <strong>{verdict}</strong> Costuma custar de {range} no pace:
      {" "}{formatPace(paceSec)} aqui equivale a {pace(cool.fastSec)}–{pace(cool.slowSec)} num dia fresco.
    </>
  );
}

/** Clima na hora e no lugar da corrida. */
export default function WeatherCard({ weather, paceSec, intervals }: { weather: RunWeather; paceSec: number; intervals: boolean }) {
  const start = Math.round(weather.startTempC);
  const end = Math.round(weather.endTempC);
  const stats = [
    { label: "umidade", value: weather.humidityPct === null ? null : `${formatNumber(weather.humidityPct)}%` },
    { label: "vento", value: weather.windKmh === null ? null : `${formatNumber(weather.windKmh)} km/h` },
  ].filter((stat) => stat.value !== null);
  const summary = [
    weather.sky,
    start === end ? null : `${start} °C na largada, ${end} °C na chegada`,
    weather.rainMm >= 0.2 ? `${formatNumber(weather.rainMm, 1)} mm de chuva` : null,
  ].filter(Boolean).join(" · ");

  return (
    <section className="ui-card ui-card--pad ui-stack" aria-labelledby="corrida-clima">
      <div className="corrida-explorer__head">
        <h2 id="corrida-clima" className="ui-h2">Clima</h2>
        <span style={{ textAlign: "right" }}>
          <span className="ui-num" style={{ fontSize: 20 }}>{formatNumber(weather.tempC)} °C</span>
          {weather.feelsC === null ? null : (
            <span className="ui-muted" style={{ display: "block", fontSize: 13 }}>sensação {formatNumber(weather.feelsC)} °C</span>
          )}
        </span>
      </div>
      {summary ? <p className="ui-muted" style={{ fontSize: 14 }}>{summary}</p> : null}
      <p style={{ fontSize: 14 }}>{heatText(weather, paceSec, intervals)}</p>
      <dl className="corrida-stats">
        {stats.map((stat) => (
          <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>
        ))}
      </dl>
      <p className="ui-muted" style={{ fontSize: 12 }}>
        Estimativa para a região, de{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>Open-Meteo</a>.
        O efeito no pace é uma regra prática de treinador e varia com a adaptação ao calor.
      </p>
    </section>
  );
}
