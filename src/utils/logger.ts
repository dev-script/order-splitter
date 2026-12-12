/** Where the app writes log lines. An interface so tests can capture logs and production can swap in a structured logger. */
export interface Logger {
  info(message: string): void;
  error(message: string, error?: unknown): void;
}

export class ConsoleLogger implements Logger {
  info(message: string): void {
    console.log(message);
  }

  error(message: string, error?: unknown): void {
    if (error === undefined) {
      console.error(message);
      return;
    }
    console.error(message, error);
  }
}
