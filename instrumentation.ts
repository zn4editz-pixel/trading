import { validateEnv } from './src/lib/env';

export async function register() {
  const missing = validateEnv();
  if (missing.length > 0) {
    console.error(`[Instrumentation] Missing environment variables: ${missing.join(', ')}`);
    console.error('[Instrumentation] App will start but some features may not work');
  }

  if (process.env.VERCEL) {
    console.log('[Instrumentation] Vercel detected — skipping background engine (serverless)');
    return;
  }

  const { startBackgroundEngine } = await import('./src/lib/backgroundEngine');
  startBackgroundEngine();
}
