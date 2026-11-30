/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent } from "react";
import {
  ComposableMap,
  Geographies,
  Geography,
} from "@vnedyalk0v/react19-simple-maps";
import { geoMercator } from "d3-geo";
import { feature } from "topojson-client";

type CapitalStatus = "completed" | "next" | "locked";

type CapitalMapItem = {
  state: string;
  city: string;
  status: CapitalStatus;
  raceLabel: string;
  dateLabel: string;
  time?: string;
  pace?: string;
  photoUrl?: string | null;
  activityUrl?: string;
};

type Props = {
  items: CapitalMapItem[];
};

const geoUrl = "/maps/brazil-states.geojson";
const MAP_SIZE = 540;
const MAP_STROKE = "#2b313d";
const EMPTY_FILL = "#16181d";

const STATE_NAME_BY_UF: Record<string, string> = {
  AC: "Acre",
  AL: "Alagoas",
  AP: "Amapá",
  AM: "Amazonas",
  BA: "Bahia",
  CE: "Ceará",
  DF: "Distrito Federal",
  ES: "Espírito Santo",
  GO: "Goiás",
  MA: "Maranhão",
  MT: "Mato Grosso",
  MS: "Mato Grosso do Sul",
  MG: "Minas Gerais",
  PA: "Pará",
  PB: "Paraíba",
  PR: "Paraná",
  PE: "Pernambuco",
  PI: "Piauí",
  RJ: "Rio de Janeiro",
  RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul",
  RO: "Rondônia",
  RR: "Roraima",
  SC: "Santa Catarina",
  SP: "São Paulo",
  SE: "Sergipe",
  TO: "Tocantins",
};

function normalizeText(value: string) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function isFeatureCollection(data: any) {
  return data?.type === "FeatureCollection" && Array.isArray(data.features);
}

function isTopology(data: any) {
  return data?.type === "Topology" && data.objects;
}

function getStateKeys(geo: any) {
  const rawSigla = String(
    geo?.properties?.sigla ??
      geo?.properties?.SIGLA ??
      geo?.properties?.uf ??
      geo?.properties?.UF ??
      "",
  ).trim();

  const rawNome = String(
    geo?.properties?.name ??
      geo?.properties?.NAME ??
      geo?.properties?.nome ??
      geo?.properties?.NOME ??
      geo?.properties?.estado ??
      "",
  ).trim();

  return {
    sigla: normalizeText(rawSigla),
    nome: normalizeText(rawNome),
    rawSigla,
    rawNome,
  };
}

function getFill(status?: CapitalStatus) {
  if (status === "completed") return "#047857";
  if (status === "next") return "#b45309";
  return EMPTY_FILL;
}

function getHoverFill(status?: CapitalStatus) {
  if (status === "completed") return "#10b981";
  if (status === "next") return "#f59e0b";
  return "#222832";
}

/** Linhas do cartão: concluída → prova, data e tempo; planejada → prova e data; pendente → só o aviso. */
function getTooltipLines(item: CapitalMapItem | null, name: string) {
  if (!item) return [name, "Sem dados"];
  const title = `${item.city} · ${item.state}`;
  if (item.status === "completed") {
    return [
      title,
      item.raceLabel,
      item.dateLabel,
      item.time ? `${item.time}${item.pace ? ` · ${item.pace}` : ""}` : null,
    ].filter((line): line is string => Boolean(line));
  }
  if (item.status === "next") {
    return [title, item.raceLabel, `Planejada · ${item.dateLabel}`];
  }
  return [title, "Ainda sem prova"];
}

function MapTooltip({
  hovered,
}: {
  hovered: { item: CapitalMapItem | null; name: string; x: number; y: number; width: number };
}) {
  const [title, ...rest] = getTooltipLines(hovered.item, hovered.name);
  const status = hovered.item?.status;
  // Abre para o lado com mais espaço, para não sair do quadro.
  const toLeft = hovered.x > hovered.width / 2;
  const color = status === "completed" ? "#10b981" : status === "next" ? "#f5a623" : "#9ba1a9";

  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        left: hovered.x,
        top: hovered.y,
        transform: `translate(${toLeft ? "calc(-100% - 14px)" : "14px"}, -50%)`,
        pointerEvents: "none",
        zIndex: 5,
        minWidth: 170,
        maxWidth: 240,
        padding: "10px 12px",
        borderRadius: 12,
        border: `1px solid ${color}55`,
        background: "rgba(23,25,28,0.96)",
        boxShadow: "0 10px 30px rgba(0,0,0,0.45)",
        fontSize: 13,
        lineHeight: 1.45,
        color: "#c9cdd3",
      }}
    >
      <p style={{ fontWeight: 600, color: "#f2f3f5" }}>
        <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 999, background: color, marginRight: 6 }} />
        {title}
      </p>
      {rest.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {status === "completed" ? <p style={{ marginTop: 4, fontSize: 12, color: "#9ba1a9" }}>Clique para ver a foto</p> : null}
    </div>
  );
}

export default function CapitalsBrazilMap({ items }: Props) {
  const [geographyData, setGeographyData] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<CapitalMapItem | null>(null);
  const [hovered, setHovered] = useState<{ item: CapitalMapItem | null; name: string; x: number; y: number; width: number } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  // Posição do cartão em relação ao quadro do mapa, a partir do mouse ou do estado focado.
  function showTooltip(item: CapitalMapItem | null, name: string, clientX: number, clientY: number) {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHovered({ item, name, x: clientX - rect.left, y: clientY - rect.top, width: rect.width });
  }

  function showTooltipFromFocus(item: CapitalMapItem | null, name: string, event: FocusEvent<SVGPathElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    showTooltip(item, name, box.left + box.width / 2, box.top + box.height / 2);
  }

  const itemsByKey = useMemo(() => {
    const map = new Map<string, CapitalMapItem>();

    items.forEach((item) => {
      const uf = item.state.toUpperCase();
      map.set(normalizeText(uf), item);

      const stateName = STATE_NAME_BY_UF[uf];
      if (stateName) map.set(normalizeText(stateName), item);
    });

    return map;
  }, [items]);


  useEffect(() => {
    let active = true;

    async function load() {
      try {
        setLoadError(null);

        const response = await fetch(geoUrl, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const data = await response.json();

        if (isFeatureCollection(data)) {
          if (active) setGeographyData(data);
          return;
        }

        if (isTopology(data)) {
          const key = Object.keys(data.objects)[0];
          if (!key) throw new Error("TopoJSON inválido");

          const converted = feature(data, data.objects[key]);
          if (active) setGeographyData(converted);
          return;
        }

        throw new Error("Formato não suportado");
      } catch (error) {
        console.error("Erro mapa 27 capitais:", error);
        if (active) {
          setGeographyData(null);
          setLoadError("Não foi possível carregar o mapa.");
        }
      }
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  // Projeção ajustada aos estados: o país ocupa o quadro inteiro.
  const projection = useMemo(
    () =>
      geographyData
        ? geoMercator().fitExtent(
            [
              [12, 12],
              [MAP_SIZE - 12, MAP_SIZE - 12],
            ],
            geographyData,
          )
        : null,
    [geographyData],
  );

  return (
    <div className="ba-card capitals-brazil-map-card" style={{ padding: "1.25rem" }}>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            /* O cartão decide pelo próprio tamanho, não pelo da tela: no computador ele fica
               numa coluna estreita, e lado a lado o mapa sobrava com uns 140 px. */
            .capitals-brazil-map-card {
              container-type: inline-size;
            }

            .capitals-brazil-map-grid {
              display: grid;
              grid-template-columns: 1fr;
              gap: 1rem;
              align-items: stretch;
              margin-top: 1rem;
            }

            @container (min-width: 820px) {
              .capitals-brazil-map-grid {
                grid-template-columns: minmax(0, 1.4fr) minmax(260px, 0.6fr);
              }
            }

            @container (min-width: 460px) and (max-width: 819px) {
              .capitals-brazil-map-side {
                grid-template-columns: repeat(2, minmax(0, 1fr));
              }
            }

            .capitals-brazil-map-frame {
              position: relative;
              overflow: hidden;
              border-radius: 18px;
              border: 1px solid rgba(255,255,255,0.10);
              background: #0f1115;
              padding: .25rem;
              display: flex;
              align-items: center;
              justify-content: center;
            }

            .capitals-brazil-map-side {
              display: grid;
              gap: .75rem;
              align-content: start;
            }

            .capitals-brazil-map-stat {
              border-radius: 16px;
              border: 1px solid rgba(255,255,255,0.08);
              background: rgba(0,0,0,0.22);
              padding: .95rem;
            }

            .capitals-brazil-map-legend {
              display: grid;
              gap: .6rem;
              margin-top: .85rem;
            }

            .capitals-brazil-map-photo {
              overflow: hidden;
              border-radius: 18px;
              border: 1px solid rgba(16,185,129,0.18);
              background: linear-gradient(180deg, rgba(16,185,129,0.10), rgba(255,255,255,0.03));
            }

            .capitals-brazil-map-photo-image {
              width: 100%;
              height: auto;
              max-height: min(72vh, 760px);
              object-fit: contain;
              object-position: center;
              display: block;
              background: rgba(0,0,0,0.72);
            }

            .capitals-brazil-map-photo-empty {
              display: flex;
              min-height: 185px;
              align-items: center;
              justify-content: center;
              padding: 1rem;
              text-align: center;
              color: var(--text-muted);
              background: radial-gradient(circle at top, rgba(16,185,129,0.12), transparent 42%), rgba(0,0,0,0.22);
            }

            .capitals-brazil-map-state-clickable {
              cursor: pointer;
            }

            .capitals-brazil-map-photo-overlay {
              position: fixed;
              inset: 0;
              z-index: 9999;
              display: flex;
              align-items: center;
              justify-content: center;
              padding: clamp(.75rem, 2vw, 1.5rem);
              background: rgba(0,0,0,0.72);
              backdrop-filter: blur(9px);
            }

            .capitals-brazil-map-photo-modal {
              width: min(1040px, calc(100vw - 2rem));
              max-height: calc(100vh - 2rem);
              overflow: auto;
              border-radius: 20px;
              border: 1px solid rgba(16,185,129,0.28);
              background: linear-gradient(180deg, rgba(16,185,129,0.12), rgba(14,14,14,0.98));
              box-shadow: 0 28px 90px rgba(0,0,0,0.70);
            }

            .capitals-brazil-map-close {
              position: fixed;
              top: clamp(.75rem, 2vw, 1.25rem);
              right: clamp(.75rem, 2vw, 1.25rem);
              z-index: 24;
              display: inline-flex;
              width: 34px;
              height: 34px;
              align-items: center;
              justify-content: center;
              border-radius: 999px;
              border: 1px solid rgba(255,255,255,0.14);
              background: rgba(0,0,0,0.62);
              color: #fff;
              font-size: 20px;
              line-height: 1;
              cursor: pointer;
              transition: border-color .2s, background .2s, transform .2s;
            }

            .capitals-brazil-map-close:hover {
              border-color: rgba(245,166,35,0.50);
              background: rgba(245,166,35,0.16);
              transform: scale(1.04);
            }

            @media (max-width: 520px) {
              .capitals-brazil-map-card {
                padding: 1rem !important;
              }

              .capitals-brazil-map-photo-image {
                max-height: 58vh;
                object-fit: contain;
              }
            }
          `,
        }}
      />

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: "1rem",
          alignItems: "flex-end",
          flexWrap: "wrap",
        }}
      >
        <div>
          <p className="ba-eyebrow">Mapa do Brasil</p>
          <h2
            style={{
              marginTop: ".35rem",
              color: "#fff",
              fontSize: "clamp(2rem, 3.2vw, 3rem)",
              lineHeight: 1.02,
              fontWeight: 900,
              letterSpacing: "-0.04em",
            }}
          >
            Capitais por status
          </h2>
          <p className="ba-muted" style={{ marginTop: ".45rem" }}>
            Clique em uma capital concluída no mapa para ver a foto da prova.
          </p>
        </div>
      </div>

      <div className="capitals-brazil-map-grid">
        <div className="capitals-brazil-map-frame" ref={frameRef} onMouseLeave={() => setHovered(null)}>
          {loadError ? (
            <div
              className="flex h-[420px] items-center justify-center text-sm"
              style={{ color: "var(--text-muted)" }}
            >
              {loadError}
            </div>
          ) : !geographyData ? (
            <div
              className="flex h-[420px] items-center justify-center text-sm"
              style={{ color: "var(--text-faint)" }}
            >
              Carregando mapa...
            </div>
          ) : (
            <ComposableMap
              projection={projection as any}
              width={MAP_SIZE}
              height={MAP_SIZE}
              style={{
                width: "100%",
                height: "auto",
                background: "#0f1115",
              }}
            >
              <Geographies geography={geographyData}>
                {({ geographies }) =>
                  geographies.map((geo: any, index: number) => {
                    const { sigla, nome, rawSigla, rawNome } = getStateKeys(geo);
                    const item = itemsByKey.get(sigla) ?? itemsByKey.get(nome);
                    const highlight = item?.status !== "locked";
                    const stateName = item ? item.city : rawNome || rawSigla;

                    return (
                      <Geography
                        key={`${rawSigla || rawNome || "uf"}-${index}`}
                        geography={geo}
                        fill={getFill(item?.status)}
                        stroke={MAP_STROKE}
                        strokeWidth={0.8}
                        className={item?.status === "completed" ? "capitals-brazil-map-state-clickable" : undefined}
                        onClick={() => {
                          if (item?.status === "completed") setSelectedItem(item);
                        }}
                        onKeyDown={(event) => {
                          if (
                            item?.status === "completed" &&
                            (event.key === "Enter" || event.key === " ")
                          ) {
                            event.preventDefault();
                            setSelectedItem(item);
                          }
                        }}
                        onMouseEnter={(event: MouseEvent<SVGPathElement>) => showTooltip(item ?? null, stateName, event.clientX, event.clientY)}
                        onMouseMove={(event: MouseEvent<SVGPathElement>) => showTooltip(item ?? null, stateName, event.clientX, event.clientY)}
                        onFocus={(event: FocusEvent<SVGPathElement>) => showTooltipFromFocus(item ?? null, stateName, event)}
                        onBlur={() => setHovered(null)}
                        aria-label={getTooltipLines(item ?? null, stateName).join(", ")}
                        role={item?.status === "completed" ? "button" : undefined}
                        tabIndex={item && item.status !== "locked" ? 0 : undefined}
                        style={{
                          default: {
                            outline: "none",
                            transition: "all .2s",
                            filter: highlight
                              ? `drop-shadow(0 0 10px ${
                                  item?.status === "completed"
                                    ? "rgba(16,185,129,0.28)"
                                    : "rgba(245,158,11,0.28)"
                                })`
                              : "none",
                          },
                          hover: {
                            outline: "none",
                            fill: getHoverFill(item?.status),
                          },
                          pressed: { outline: "none" },
                        }}
                      >
                      </Geography>
                    );
                  })
                }
              </Geographies>
            </ComposableMap>
          )}

          {hovered ? <MapTooltip hovered={hovered} /> : null}

          {selectedItem && (
            <MapPhotoOverlay
              item={selectedItem}
              onClose={() => setSelectedItem(null)}
            />
          )}
        </div>

        <aside className="capitals-brazil-map-side">
          <div className="capitals-brazil-map-stat">
            <p className="ba-label">Foto da prova</p>
            <p className="ba-muted" style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5 }}>
              Clique em um estado concluído para abrir a foto sobre o mapa.
            </p>
          </div>

          <div className="capitals-brazil-map-stat">
            <p className="ba-label">Legenda</p>
            <div className="capitals-brazil-map-legend">
              <Legend color="#047857" label="Capital concluída" />
              <Legend color="#b45309" label="Próxima missão" />
              <Legend color={EMPTY_FILL} label="Pendente" />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}


function MapPhotoOverlay({
  item,
  onClose,
}: {
  item: CapitalMapItem;
  onClose: () => void;
}) {
  return (
    <div
      className="capitals-brazil-map-photo-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Foto da prova em ${item.city}`}
    >
      <button
        type="button"
        className="capitals-brazil-map-close"
        onClick={onClose}
        aria-label="Fechar foto"
      >
        ×
      </button>

      <div
        className="capitals-brazil-map-photo-modal"
        onClick={(event) => event.stopPropagation()}
      >
        {item.photoUrl ? (
          <img
            src={item.photoUrl}
            alt={`Foto da prova em ${item.city}`}
            className="capitals-brazil-map-photo-image"
            loading="lazy"
          />
        ) : (
          <div className="capitals-brazil-map-photo-empty">
            Nenhuma foto vinculada a esta atividade foi encontrada no Strava.
          </div>
        )}

        <div style={{ padding: "0.95rem" }}>
          <div className="flex items-start justify-between gap-3">
            <div style={{ minWidth: 0 }}>
              <p className="ba-label">Capital selecionada</p>
              <h3
                style={{
                  marginTop: 5,
                  color: "#fff",
                  fontSize: 20,
                  fontWeight: 900,
                  lineHeight: 1.05,
                }}
              >
                {item.city}{" "}
                <span style={{ color: "rgba(255,255,255,0.38)" }}>
                  {item.state}
                </span>
              </h3>
            </div>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                height: 22,
                padding: "0 .68rem",
                borderRadius: 999,
                border: "1px solid rgba(16,185,129,0.25)",
                background: "rgba(16,185,129,0.12)",
                color: "#34d399",
                fontSize: 11,
                fontWeight: 900,
                lineHeight: 1,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              Concluída
            </span>
          </div>

          <p
            className="ba-muted"
            title={item.raceLabel}
            style={{
              marginTop: 10,
              fontSize: 12,
              lineHeight: 1.45,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {item.raceLabel}
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 8,
              marginTop: 12,
            }}
          >
            <MiniMetric label="Data" value={item.dateLabel} />
            <MiniMetric label="Tempo" value={item.time ?? "—"} />
            <MiniMetric label="Pace" value={item.pace ?? "—"} />
          </div>

          {item.activityUrl && (
            <a
              href={item.activityUrl}
              target="_blank"
              rel="noreferrer"
              className="ui-btn ui-btn--ghost"
              style={{ marginTop: 12, width: "100%", justifyContent: "center" }}
            >
              Abrir no Strava
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        minWidth: 0,
        borderRadius: 12,
        border: "1px solid rgba(255,255,255,0.075)",
        background: "rgba(0,0,0,0.20)",
        padding: ".65rem .7rem",
      }}
    >
      <p className="ba-label" style={{ whiteSpace: "nowrap" }}>
        {label}
      </p>
      <p
        style={{
          marginTop: 5,
          color: "#fff",
          fontSize: 12,
          fontWeight: 900,
          lineHeight: 1.05,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {value}
      </p>
    </div>
  );
}


function Legend({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
      <span
        className="h-3 w-3 rounded-sm border border-white/10"
        style={{ backgroundColor: color }}
      />
      <span>{label}</span>
    </div>
  );
}
