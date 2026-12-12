/** Source of the current time. Injected so tests can fix "now" to any moment. */
export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}
