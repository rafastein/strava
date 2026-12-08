import { NextRequest, NextResponse } from "next/server";
import { getStravaAuthorizeUrl } from "../../../../lib/strava-auth";

export const dynamic = "force-dynamic";

// Inicia a autorização do Strava voltando para o callback deste mesmo domínio.
// O callback só aceita a conta de STRAVA_OWNER_ATHLETE_ID (quando configurada).
export async function GET(req: NextRequest) {
  const url = await getStravaAuthorizeUrl(req.nextUrl.origin);
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
