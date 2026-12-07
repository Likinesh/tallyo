import { NextResponse } from 'next/server';
import {
  ConflictError,
  NotFoundError,
  RateLimitError,
  TallyoError,
  UnauthorizedError,
  ValidationError,
} from '@tallyo/core';

/** Return a JSON response adhering to Tallyo's error envelope contract on failures. */
export function errorResponse(err: unknown): NextResponse {
  if (err instanceof RateLimitError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message } },
      {
        status: 429,
        headers: { 'Retry-After': String(err.retryAfterSeconds) },
      },
    );
  }
  if (err instanceof UnauthorizedError) {
    return NextResponse.json({ error: { code: err.code, message: err.message } }, { status: 401 });
  }
  if (err instanceof NotFoundError) {
    return NextResponse.json({ error: { code: err.code, message: err.message } }, { status: 404 });
  }
  if (err instanceof ConflictError) {
    return NextResponse.json({ error: { code: err.code, message: err.message } }, { status: 409 });
  }
  if (err instanceof ValidationError) {
    return NextResponse.json({ error: { code: err.code, message: err.message } }, { status: 400 });
  }
  if (err instanceof TallyoError) {
    return NextResponse.json({ error: { code: err.code, message: err.message } }, { status: 400 });
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  return NextResponse.json({ error: { code: 'INTERNAL_ERROR', message } }, { status: 500 });
}
