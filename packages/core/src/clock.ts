import { toLocalDateString } from './dates.js';
import { ValidationError } from './errors.js';

/** Injectable clock abstraction for deterministic time and calendar dates. */
export interface Clock {
  /** Return current UTC epoch milliseconds. */
  now(): number;
  /** Return current local calendar date in YYYY-MM-DD format. */
  today(): string;
}

/** Create a deterministic fixed clock for tests and pure simulations. */
export function createFixedClock(nowMs: number, offsetMinutes = 0): Clock {
  if (!Number.isFinite(nowMs)) {
    throw new ValidationError(`Clock timestamp must be finite: ${nowMs}`);
  }
  return {
    now: () => nowMs,
    today: () => toLocalDateString(nowMs, offsetMinutes),
  };
}

/** Create a clock backed by an injected time-source function and timezone offset. */
export function createOffsetClock(getNowMs: () => number, offsetMinutes = 0): Clock {
  return {
    now: () => getNowMs(),
    today: () => toLocalDateString(getNowMs(), offsetMinutes),
  };
}
