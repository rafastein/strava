// Repasse do retorno da autorização do Strava para o MR Runners Retrospectiva.
// Os dois sites usam o mesmo app do Strava, cujo domínio de callback é o deste site.
// O destino vem de uma variável de ambiente fixa, para a rota não virar um redirecionamento aberto.

const FORWARDED_PARAMS = ["code", "state", "scope", "error"] as const;
const MAX_PARAM_LENGTH = 512;

export function parseForwardTarget(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
    if (url.search || url.hash || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

export function buildForwardUrl(target: URL, incoming: URLSearchParams): URL {
  const dest = new URL(target.href);
  for (const key of FORWARDED_PARAMS) {
    const value = incoming.get(key);
    if (value !== null) dest.searchParams.set(key, value.slice(0, MAX_PARAM_LENGTH));
  }
  return dest;
}
