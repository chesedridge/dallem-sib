export const UNTAGGED_SOURCE = "미지정";

// URL·신청 API·GA 보고서에서 같은 규칙을 적용한다. 원문이나 다른 쿼리는 저장하지 않는다.
export function normalizeSource(value: unknown): string {
  if (typeof value !== "string") return UNTAGGED_SOURCE;
  const source = value.trim().toLowerCase();
  return /^[a-z][a-z0-9_-]{0,49}$/.test(source) ? source : UNTAGGED_SOURCE;
}

export function sourceFromSearch(params: Pick<URLSearchParams, "getAll">) {
  const values = params.getAll("source");
  return normalizeSource(values.length === 1 ? values[0] : null);
}

export function applicationSource(url: URL, referrer: string) {
  if (url.searchParams.has("source")) return sourceFromSearch(url.searchParams);

  // 이전 버전에서 이미 열린 랜딩 링크로 접수하는 경우를 지원한다.
  if (!referrer) return UNTAGGED_SOURCE;
  try {
    const from = new URL(referrer);
    if (from.origin === url.origin && from.pathname === "/") {
      return sourceFromSearch(from.searchParams);
    }
  } catch {
    return UNTAGGED_SOURCE;
  }
  return UNTAGGED_SOURCE;
}
