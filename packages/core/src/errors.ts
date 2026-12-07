/** Canonical error codes thrown by Tallyo packages and API boundaries. */
export type TallyoErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_AMOUNT'
  | 'CURRENCY_MISMATCH'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'DATABASE_KEY_ERROR'
  | 'SYNC_ERROR'
  | 'INTERNAL_ERROR';

/** Base typed error class for all domain and infrastructure failures in Tallyo. */
export class TallyoError extends Error {
  readonly code: TallyoErrorCode;
  readonly details?: Record<string, unknown>;

  /** Create a typed Tallyo error with a machine-readable code. */
  constructor(
    code: TallyoErrorCode,
    message: string,
    options?: { cause?: unknown; details?: Record<string, unknown> },
  ) {
    super(message, { cause: options?.cause });
    this.name = new.target.name;
    this.code = code;
    this.details = options?.details;
  }
}

/** Error thrown when Zod or domain boundary validation fails. */
export class ValidationError extends TallyoError {
  /** Create a validation error. */
  constructor(message: string, details?: Record<string, unknown>, cause?: unknown) {
    super('VALIDATION_ERROR', message, { details, cause });
  }
}

/** Error thrown when a money amount string, integer, or rate is invalid. */
export class InvalidAmountError extends TallyoError {
  /** Create an invalid amount error. */
  constructor(message: string, details?: Record<string, unknown>) {
    super('INVALID_AMOUNT', message, { details });
  }
}

/** Error thrown when combining money amounts of incompatible currencies without conversion. */
export class CurrencyMismatchError extends TallyoError {
  /** Create a currency mismatch error. */
  constructor(expected: string, actual: string) {
    super('CURRENCY_MISMATCH', `Currency mismatch: expected ${expected}, got ${actual}`, {
      details: { expected, actual },
    });
  }
}

/** Error thrown when a requested entity does not exist or is soft-deleted. */
export class NotFoundError extends TallyoError {
  /** Create a not-found error. */
  constructor(entity: string, id: string) {
    super('NOT_FOUND', `${entity} not found: ${id}`, { details: { entity, id } });
  }
}

/** Error thrown on uniqueness, foreign-key, or optimistic version conflicts. */
export class ConflictError extends TallyoError {
  /** Create a conflict error. */
  constructor(message: string, details?: Record<string, unknown>) {
    super('CONFLICT', message, { details });
  }
}

/** Error thrown when authentication is missing, invalid, or expired. */
export class UnauthorizedError extends TallyoError {
  /** Create an unauthorized error. */
  constructor(message = 'Authentication required') {
    super('UNAUTHORIZED', message);
  }
}

/** Error thrown when a rate limit or daily quota is exceeded. */
export class RateLimitError extends TallyoError {
  readonly retryAfterSeconds: number;

  /** Create a rate-limit error with retry-after duration in seconds. */
  constructor(message: string, retryAfterSeconds = 60) {
    super('RATE_LIMITED', message, { details: { retryAfterSeconds } });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Error thrown when the encrypted local database key is missing, invalid, or unreadable. */
export class DatabaseKeyError extends TallyoError {
  /** Create a database key error. */
  constructor(message: string, cause?: unknown) {
    super('DATABASE_KEY_ERROR', message, { cause });
  }
}

/** Error thrown when sync push/pull fails. */
export class SyncError extends TallyoError {
  /** Create a sync error. */
  constructor(message: string, details?: Record<string, unknown>, cause?: unknown) {
    super('SYNC_ERROR', message, { details, cause });
  }
}
