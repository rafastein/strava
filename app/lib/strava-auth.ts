import fs from "fs/promises";
import path from "path";
import { isAllowedAthlete, isInvalidTokenStatus, parseOwnerAthleteId } from "./strava-owner";

type StoredStravaToken = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  token_type?: string;
  athlete?: { id: number; firstname?: string; lastname?: string };
};

const TOKEN_FILE   = path.join(process.cwd(), "data", "strava-token.json");
const REDIS_KEY    = "strava:token";
const isProduction = process.env.NODE_ENV === "production";

let memoryToken: StoredStravaToken | null = null;

/** Erro do Strava com o status HTTP, para separar token inválido de falha passageira. */
export class StravaAuthError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "StravaAuthError";
  }
}

async function getRedis() {
  const url   = process.env.KV_REST_API_URL   ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN  ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const { Redis } = await import("@upstash/redis");
  return new Redis({ url, token });
}

function getClientId()     { const v = process.env.STRAVA_CLIENT_ID;     if (!v) throw new Error("STRAVA_CLIENT_ID não encontrado.");     return v; }
function getClientSecret() { const v = process.env.STRAVA_CLIENT_SECRET; if (!v) throw new Error("STRAVA_CLIENT_SECRET não encontrado."); return v; }
function getEnvRefreshToken() { return process.env.STRAVA_REFRESH_TOKEN ?? null; }
function getBaseUrl() { return process.env.STRAVA_REDIRECT_URI || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"; }
function isTokenExpiringSoon(expiresAt: number, bufferSeconds = 1800) { return expiresAt - Math.floor(Date.now() / 1000) <= bufferSeconds; }

export async function readStoredStravaToken(): Promise<StoredStravaToken | null> {
  // Produção: sempre lê o Redis. A cópia em memória ficava presa ao token antigo em instâncias
  // já aquecidas depois de uma nova autorização (que grava o Redis em outra instância).
  if (!isProduction && memoryToken) return memoryToken;

  if (isProduction) {
    try {
      const redis = await getRedis();
      if (redis) {
        const raw = await redis.get<string>(REDIS_KEY);
        if (raw) {
          const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
          memoryToken = parsed as StoredStravaToken;
          return memoryToken;
        }
      }
    } catch (e) { console.warn("Redis read error:", e); }
    return null;
  }

  // Dev: read from file
  try {
    const content = await fs.readFile(TOKEN_FILE, "utf-8");
    const parsed  = JSON.parse(content) as StoredStravaToken;
    memoryToken   = parsed;
    return parsed;
  } catch { return null; }
}

export async function writeStoredStravaToken(token: StoredStravaToken) {
  memoryToken = token;

  if (isProduction) {
    // Save to Redis with 90 day TTL
    try {
      const redis = await getRedis();
      if (redis) await redis.set(REDIS_KEY, JSON.stringify(token), { ex: 90 * 24 * 3600 });
    } catch (e) { console.warn("Redis write error:", e); }
    return;
  }

  // Dev: write to file
  await fs.mkdir(path.dirname(TOKEN_FILE), { recursive: true });
  await fs.writeFile(TOKEN_FILE, JSON.stringify(token, null, 2), "utf-8");
}

export async function clearStoredStravaToken() {
  memoryToken = null;
  if (isProduction) {
    try {
      const redis = await getRedis();
      if (redis) await redis.del(REDIS_KEY);
    } catch (e) { console.warn("Redis delete error:", e); }
    return;
  }
  await fs.rm(TOKEN_FILE, { force: true });
}

async function revokeStravaToken(accessToken: string) {
  // Libera a vaga do atleta na capacidade do app no Strava.
  try {
    await fetch("https://www.strava.com/oauth/revoke", {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${getClientId()}:${getClientSecret()}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token: accessToken, token_type_hint: "access_token" }),
      cache: "no-store",
    });
  } catch (e) { console.warn("Strava revoke error:", e); }
}

export async function exchangeCodeForToken(code: string) {
  const body = new URLSearchParams({ client_id: getClientId(), client_secret: getClientSecret(), code, grant_type: "authorization_code" });
  const res  = await fetch("https://www.strava.com/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, cache: "no-store" });
  if (!res.ok) throw new StravaAuthError(`Falha ao trocar code por token: ${res.status} ${await res.text()}`, res.status);
  const data = await res.json() as StoredStravaToken;
  // Só a conta dona do painel pode ser salva aqui. Outra conta é recusada e tem o acesso revogado.
  if (!isAllowedAthlete(data.athlete?.id, parseOwnerAthleteId(process.env.STRAVA_OWNER_ATHLETE_ID))) {
    await revokeStravaToken(data.access_token);
    throw new StravaAuthError("Esta conta do Strava não é a dona deste painel.", 403);
  }
  await writeStoredStravaToken(data);
  return data;
}

export async function refreshStravaToken(refreshToken: string) {
  const body = new URLSearchParams({ client_id: getClientId(), client_secret: getClientSecret(), grant_type: "refresh_token", refresh_token: refreshToken });
  const res  = await fetch("https://www.strava.com/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, cache: "no-store" });
  if (!res.ok) throw new StravaAuthError(`Falha ao renovar token: ${res.status} ${await res.text()}`, res.status);
  const data = await res.json() as StoredStravaToken;
  await writeStoredStravaToken(data);
  return data;
}

export async function getValidStravaAccessToken(): Promise<string | null> {
  const stored        = await readStoredStravaToken();
  const envRefreshToken = getEnvRefreshToken();

  // Nunca lança: sem token válido a página mostra "Reconectar Strava" em vez da tela de erro.
  if (stored?.access_token && stored?.refresh_token) {
    if (!isTokenExpiringSoon(stored.expires_at)) return stored.access_token;
    try {
      return (await refreshStravaToken(stored.refresh_token)).access_token;
    } catch (e) {
      console.warn("Strava token refresh failed:", e);
      if (e instanceof StravaAuthError && isInvalidTokenStatus(e.status)) {
        await clearStoredStravaToken(); // autorização revogada: só uma nova autorização resolve
      } else if (stored.expires_at > Math.floor(Date.now() / 1000)) {
        return stored.access_token; // falha passageira e o token atual ainda vale
      }
      return null;
    }
  }

  if (envRefreshToken) {
    try {
      return (await refreshStravaToken(envRefreshToken)).access_token;
    } catch (e) {
      console.warn("Strava env refresh token failed:", e);
      return null;
    }
  }

  return null;
}

export async function getStravaAuthorizeUrl(origin?: string) {
  const params = new URLSearchParams({
    client_id:       getClientId(),
    response_type:   "code",
    redirect_uri:    `${origin ?? getBaseUrl()}/api/auth/strava/callback`,
    approval_prompt: "force",
    scope:           "read,activity:read_all,profile:read_all",
  });
  return `https://www.strava.com/oauth/authorize?${params.toString()}`;
}
