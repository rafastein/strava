// Regras puras sobre a conta dona do painel e a validade dos tokens do Strava.
// O mesmo app do Strava atende o Minha Temporada (atletas convidados): só o dono pode
// autorizar este painel, senão o token salvo seria trocado pelo de outra pessoa.

export function parseOwnerAthleteId(raw: string | undefined | null): string | null {
  const value = (raw ?? "").trim();
  return /^\d{1,15}$/.test(value) ? value : null;
}

export function isAllowedAthlete(athleteId: number | string | null | undefined, ownerId: string | null): boolean {
  if (!ownerId) return true; // sem dono configurado, mantém o comportamento antigo
  return athleteId !== null && athleteId !== undefined && String(athleteId) === ownerId;
}

// 400 e 401 na renovação ou nas chamadas = token revogado/inválido: não adianta tentar de novo.
// Outros erros (5xx, rede, 429) são passageiros e não devem apagar o token salvo.
export function isInvalidTokenStatus(status: number | undefined): boolean {
  return status === 400 || status === 401;
}
