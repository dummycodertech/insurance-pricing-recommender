export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function parseErrorDetail(body: unknown, status: number): string {
  if (typeof body === "object" && body !== null && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item) => {
          if (typeof item === "object" && item !== null) {
            const loc = Array.isArray((item as { loc?: unknown }).loc)
              ? ((item as { loc: unknown[] }).loc.slice(1).join(".") || "input")
              : "input";
            const msg = String((item as { msg?: unknown }).msg ?? "invalid value");
            return `${loc}: ${msg}`;
          }
          return String(item);
        })
        .join("; ");
    }
  }
  return `Request failed with HTTP ${status}`;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!response.ok) {
    throw new ApiError(response.status, parseErrorDetail(parsed, response.status));
  }
  return parsed as T;
}

// >>> GET /api/health
export interface HealthResponse {
  status: string;
  artifacts_loaded: boolean;
  git_sha: string;
  demand_label: string;
  recommender_model: string;
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

// >>> POST /api/quote (pricing module only)
export interface QuotePayload {
  VehPower: number;
  VehAge: number;
  DrivAge: number;
  BonusMalus: number;
  Density: number;
  VehBrand: string;
  VehGas: string;
  Area: string;
  Region: string;
}

export interface QuoteInsurerOutput {
  frequency: number;
  severity: number;
  expected_annual_cost: number;
  annual_premium: number;
  annual_premium_market_scaled?: number;
}

export interface QuoteResponse {
  label: string;
  margin: number;
  claims_basis: string;
  market_scale_b: number;
  insurer_a_glm: QuoteInsurerOutput;
  insurer_b_lgbm: QuoteInsurerOutput;
}

export function fetchQuote(
  payload: QuotePayload,
  signal?: AbortSignal,
): Promise<QuoteResponse> {
  return requestJson<QuoteResponse>("/api/quote", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

// >>> POST /api/recommend (recommender module only)
export interface RecommendPayload {
  holdings: string[];
  needs: string[];
  top_k: number;
}

export interface RecommendationItem {
  product_code: string;
  product_name: string;
  score: number;
  source: "model" | "rules";
  label: string;
}

export interface RecommendResponse {
  mode: "personalized" | "cold_start";
  source: "model" | "rules";
  recommendations: RecommendationItem[];
}

export function fetchRecommend(payload: RecommendPayload): Promise<RecommendResponse> {
  return requestJson<RecommendResponse>("/api/recommend", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
