import { NextRequest, NextResponse } from "next/server";
import { buildForwardUrl, parseForwardTarget } from "../../lib/mr-runners-forward";

export const dynamic = "force-dynamic";

// Retorno da autorização do Strava do MR Runners Retrospectiva: só repassa code/state/scope/error
// para MR_RUNNERS_CALLBACK_URL (ex.: https://mr-runners.vercel.app/oauth/callback).
// Nada é trocado nem salvo aqui; o state é conferido pelo próprio MR Runners.
export function GET(req: NextRequest) {
  const target = parseForwardTarget(process.env.MR_RUNNERS_CALLBACK_URL);
  if (!target) {
    return NextResponse.json(
      { error: "Retrospectiva indisponível no momento." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const response = NextResponse.redirect(buildForwardUrl(target, req.nextUrl.searchParams), 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
