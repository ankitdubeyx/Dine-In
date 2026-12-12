import * as Sentry from '@sentry/nestjs';

let sentryInitialized = false;

export function initSentry(dsn: string | undefined, environment: string): void {
  if (!dsn || sentryInitialized) {
    return;
  }

  Sentry.init({
    dsn,
    environment,
    tracesSampleRate: environment === 'production' ? 0.1 : 1.0,
  });
  sentryInitialized = true;
}

export function isSentryEnabled(): boolean {
  return sentryInitialized;
}
