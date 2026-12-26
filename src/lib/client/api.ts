export interface ApiResult<T> {
  success: boolean;
  data: T;
  message?: string;
  pagination?: { page: number; limit: number; total: number; totalPages: number };
}

export class ApiClientError extends Error {
  code: string;
  status: number;
  fields?: Record<string, string>;
  constructor(message: string, code: string, status: number, fields?: Record<string, string>) {
    super(message);
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      credentials: "same-origin",
    });
  } catch {
    throw new ApiClientError("You appear to be offline. Check your connection and try again.", "NETWORK_ERROR", 0);
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ApiClientError("Unexpected server response.", "BAD_RESPONSE", res.status);
  }
  const data = json as ApiResult<T> & { error?: { code: string; message: string; fields?: Record<string, string> } };
  if (!res.ok || !data.success) {
    throw new ApiClientError(data.error?.message ?? "Something went wrong.", data.error?.code ?? "ERROR", res.status, data.error?.fields);
  }
  return data;
}

export async function apiGet<T>(url: string): Promise<ApiResult<T>> {
  return request<T>(url);
}

export async function apiPost<T>(url: string, body?: unknown): Promise<ApiResult<T>> {
  return request<T>(url, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
}

export async function apiPatch<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  return request<T>(url, { method: "PATCH", body: JSON.stringify(body) });
}

export async function apiPut<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  return request<T>(url, { method: "PUT", body: JSON.stringify(body) });
}

export async function apiDelete<T>(url: string): Promise<ApiResult<T>> {
  return request<T>(url, { method: "DELETE" });
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}
