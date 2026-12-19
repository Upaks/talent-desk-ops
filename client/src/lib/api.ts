// The one place the browser talks to the server. It adds the headers the new API requires, refreshes an expired
// sign-in once, and turns error answers into ApiError objects with the server's plain-language message.

const WS_KEY = "hireos.workspace";
let workspace: string | null = null;
try { workspace = localStorage.getItem(WS_KEY); } catch { /* private mode */ }

export const getWorkspace = () => workspace;
export function setWorkspace(id: string | null) {
  workspace = id;
  try { id ? localStorage.setItem(WS_KEY, id) : localStorage.removeItem(WS_KEY); } catch { /* ignore */ }
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly body?: unknown) { super(message); this.name = "ApiError"; }
}

/** Called when the server says the second step is required (for example after switching to a workspace where this person is a director). */
let onMfaRequired: (() => void) | null = null;
export const setMfaRequiredHandler = (fn: (() => void) | null) => { onMfaRequired = fn; };

let refreshing: Promise<boolean> | null = null;
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch("/api/auth/refresh", { method: "POST", credentials: "include", headers: { "x-hireos-csrf": "1" } })
    .then((r) => r.ok).catch(() => false).finally(() => { refreshing = null; });
  return refreshing;
}

const isAuthPath = (u: string) => u.startsWith("/api/auth/");

export async function api(method: string, url: string, data?: unknown, opts: { signal?: AbortSignal } = {}): Promise<Response> {
  const send = () => {
    const headers: Record<string, string> = { "x-hireos-csrf": "1" };
    if (workspace && !isAuthPath(url)) headers["x-hireos-workspace"] = workspace;
    let body: BodyInit | undefined;
    if (data instanceof FormData) body = data; // the browser sets the multipart boundary itself
    else if (data !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(data); }
    return fetch(url, { method, headers, body, credentials: "include", signal: opts.signal });
  };
  let res = await send();
  if (res.status === 401 && !isAuthPath(url) && (await refreshSession())) res = await send();
  if (!res.ok) {
    const err = await toError(res);
    if (err.status === 403 && err.code === "mfa_required") onMfaRequired?.();
    throw err;
  }
  return res;
}

async function toError(res: Response): Promise<ApiError> {
  let message = res.statusText || "Something went wrong", code: string | undefined, body: unknown;
  try {
    const text = await res.text();
    if (text) {
      try { body = JSON.parse(text); const j = body as { message?: string; error?: string; code?: string }; message = j.message || j.error || message; code = j.code; }
      catch { /* not JSON (for example a proxy page): never show raw text */ }
    }
  } catch { /* keep the status text */ }
  return new ApiError(message, res.status, code, body);
}

export async function apiJson<T = any>(method: string, url: string, data?: unknown): Promise<T> {
  const res = await api(method, url, data);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}
