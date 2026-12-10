import { type StravaActivitySummary, type StravaGear } from "./strava-client";
import { summarizeEquipmentActivities } from "./equipment-activity-summary";
import {
  KNOWN_GEAR_NAME_FALLBACKS,
  getShoeMaxKm,
  inferBrand,
  type GearForRecommendation,
} from "./equipment-recommendation";

/**
 * Decide quais tênis estão no rodízio.
 * Com a lista do Strava em mãos, só entram os que estão nela e não estão aposentados;
 * sem ela (falha na API), cai no comportamento antigo: quem tem atividade no período.
 */
export function isGearInRotation(
  gearId: string,
  athleteGear: StravaGear[],
  hasActivity: boolean,
) {
  if (athleteGear.length === 0) return hasActivity;
  const gear = athleteGear.find((item) => item.id === gearId);
  return Boolean(gear && !gear.retired);
}

export type GearRecommendationSummary = GearForRecommendation & {
  gearId: string;
  activities: number;
  lastUse: string;
};

export function buildGearRecommendationSummaries(
  activities: StravaActivitySummary[],
  athleteGear: StravaGear[],
): GearRecommendationSummary[] {
  const athleteGearById = new Map(athleteGear.map((gear) => [gear.id, gear]));
  const gearNameLookup: Record<string, string> = { ...KNOWN_GEAR_NAME_FALLBACKS };

  athleteGear.forEach((gear) => {
    gearNameLookup[gear.id] = KNOWN_GEAR_NAME_FALLBACKS[gear.id] ?? gear.name;
  });

  const allGearIds = new Set([
    ...Object.keys(KNOWN_GEAR_NAME_FALLBACKS),
    ...athleteGear.map((gear) => gear.id),
  ]);

  const grouped = new Map<string, GearRecommendationSummary>();

  allGearIds.forEach((gearId) => {
    const stravaGear = athleteGearById.get(gearId);
    const name = gearNameLookup[gearId] ?? stravaGear?.name ?? gearId;
    grouped.set(gearId, {
      gearId,
      name,
      brand: inferBrand(name, stravaGear?.brand_name),
      totalKm: 0,
      maxKm: getShoeMaxKm(name),
      activities: 0,
      lastUse: "",
    });
  });

  const activityStatsByGear = summarizeEquipmentActivities(activities);

  activityStatsByGear.forEach((stats, gearId) => {
    if (!allGearIds.has(gearId)) return;

    const item = grouped.get(gearId);
    if (!item) return;

    item.totalKm = stats.totalKm;
    item.activities = stats.activities;
    item.lastUse = stats.lastUse;
  });

  return Array.from(grouped.values())
    .filter((gear) => isGearInRotation(gear.gearId, athleteGear, gear.activities > 0 || gear.totalKm > 0))
    .sort((a, b) => b.totalKm - a.totalKm);
}
