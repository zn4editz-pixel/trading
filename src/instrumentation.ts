import { validateEnv } from './lib/env';

export async function register() {
  const missing = validateEnv();
  if (missing.length > 0) {
    console.error(`[Instrumentation] Missing environment variables: ${missing.join(', ')}`);
    console.error('[Instrumentation] App will start but some features may not work');
  }

  const { startBackgroundEngine } = await import('./lib/backgroundEngine');
  startBackgroundEngine();
}
