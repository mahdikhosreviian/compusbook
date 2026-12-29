export type QueryValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<string | number>;

export type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  query?: Record<string, QueryValue>;
  body?: unknown;
  formData?: FormData;
  auth?: boolean;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Don't try to refresh the token for this call (used by refresh itself). */
  skipRefresh?: boolean;
};

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ||
  "/api/v1";

const ACCESS_KEY = "campusbook.access";
const REFRESH_KEY = "campusbook.refresh";

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;
  isNetwork: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      details?: unknown;
      isNetwork?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status ?? 0;
    this.code = options.code ?? "error";
    this.details = options.details ?? null;
    this.isNetwork = options.isNetwork ?? false;
  }
}

export const tokenStore = {
  get access() {
    try {
      return window.localStorage.getItem(ACCESS_KEY);
    } catch {
      return null;
    }
  },
  get refresh() {
    try {
      return window.localStorage.getItem(REFRESH_KEY);
    } catch {
      return null;
    }
  },
  set(access: string, refresh?: string) {
    try {
      window.localStorage.setItem(ACCESS_KEY, access);
      if (refresh) window.localStorage.setItem(REFRESH_KEY, refresh);
    } catch {
      /* storage can be unavailable in private mode */
    }
  },
  clear() {
    try {
      window.localStorage.removeItem(ACCESS_KEY);
      window.localStorage.removeItem(REFRESH_KEY);
    } catch {
      /* ignore */
    }
  },
};

export function hasSession(): boolean {
  return Boolean(tokenStore.access && tokenStore.refresh);
}

export function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      value.forEach((entry) => params.append(key, String(entry)));
    } else {
      params.append(key, String(value));
    }
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

type ErrorEnvelope = {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
  detail?: string;
};

function parseError(status: number, payload: unknown): ApiError {
  const envelope = (payload ?? {}) as ErrorEnvelope;
  const code = envelope.error?.code || (status === 404 ? "not_found" : "error");
  const message =
    envelope.error?.message ||
    envelope.detail ||
    (typeof payload === "string" ? payload : "") ||
    "Request failed.";
  return new ApiError(message, {
    status,
    code,
    details: envelope.error?.details ?? null,
  });
}

let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  const refresh = tokenStore.refresh;
  if (!refresh) return false;
  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/token/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });
      if (!response.ok) {
        tokenStore.clear();
        window.dispatchEvent(new CustomEvent("campusbook:auth-lost"));
        return false;
      }
      const data = (await response.json()) as {
        access?: string;
        refresh?: string;
      };
      if (!data.access) {
        tokenStore.clear();
        window.dispatchEvent(new CustomEvent("campusbook:auth-lost"));
        return false;
      }
      tokenStore.set(data.access, data.refresh);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function performRequest(
  path: string,
  options: RequestOptions,
  retried = false,
): Promise<Response> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...options.headers,
  };
  if (options.auth !== false) {
    const access = tokenStore.access;
    if (access) headers.Authorization = `Bearer ${access}`;
  }

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(
      `${API_BASE}${path}${buildQuery(options.query)}`,
      {
        method,
        headers,
        body,
        signal: options.signal,
        credentials: "omit",
      },
    );
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError("Network request failed.", {
      code: "network_error",
      isNetwork: true,
    });
  }

  if (
    response.status === 401 &&
    options.auth !== false &&
    !options.skipRefresh &&
    !retried
  ) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return performRequest(path, options, true);
    }
  }

  return response;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const response = await performRequest(path, options);
  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload: unknown = isJson
    ? await response.json().catch(() => null)
    : await response.text().catch(() => "");

  if (!response.ok) {
    throw parseError(response.status, payload);
  }
  return payload as T;
}

export async function apiBlob(
  path: string,
  options: RequestOptions = {},
): Promise<Blob> {
  const response = await performRequest(path, options);
  if (!response.ok) {
    const contentType = response.headers.get("content-type") || "";
    const payload: unknown = contentType.includes("application/json")
      ? await response.json().catch(() => null)
      : await response.text().catch(() => "");
    throw parseError(response.status, payload);
  }
  return response.blob();
}

export function apiUrl(path: string, query?: Record<string, QueryValue>): string {
  return `${API_BASE}${path}${buildQuery(query)}`;
}

export async function logoutRequest(): Promise<void> {
  const refresh = tokenStore.refresh;
  if (!refresh) return;
  try {
    await apiRequest<undefined>("/auth/logout/", {
      method: "POST",
      body: { refresh },
    });
  } catch {
    /* local logout must still succeed */
  }
}

export function newIdempotencyKey(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `cb-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}
