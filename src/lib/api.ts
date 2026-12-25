import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { FinancialError } from "@/lib/calculations/money";
import { newId } from "@/lib/store";

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function ok<T>(
  data: T,
  message?: string,
  pagination?: Pagination,
  status = 200,
  meta?: Record<string, unknown>,
): NextResponse {
  return NextResponse.json(
    { success: true, data, ...(message ? { message } : {}), ...(pagination ? { pagination } : {}), ...(meta ?? {}), requestId: `req_${newId()}` },
    { status },
  );
}

export function fail(code: string, message: string, status = 400, fields?: Record<string, string>): NextResponse {
  return NextResponse.json(
    { success: false, error: { code, message, ...(fields ? { fields } : {}) }, requestId: `req_${newId()}` },
    { status },
  );
}

export class ApiError extends Error {
  code: string;
  status: number;
  fields?: Record<string, string>;
  constructor(code: string, message: string, status = 400, fields?: Record<string, string>) {
    super(message);
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof ApiError) return fail(err.code, err.message, err.status, err.fields);
  if (err instanceof FinancialError) return fail(err.code, err.message, 422);
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) fields[issue.path.join(".") || "form"] = issue.message;
    return fail("VALIDATION_ERROR", err.issues[0]?.message ?? "Check the form.", 422, fields);
  }
  if (err instanceof SyntaxError) return fail("BAD_REQUEST", "Invalid request body.", 400);
  console.error("Unhandled API error:", err);
  return fail("INTERNAL_ERROR", "Something went wrong on our side. Try again.", 500);
}

export async function parseBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError("BAD_REQUEST", "Invalid JSON body.", 400);
  }
}
