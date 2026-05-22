export function validateEnv(): string[] {
  const missing: string[] = [];

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) missing.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (!process.env.NEXT_PUBLIC_ADMIN_EMAIL) missing.push('NEXT_PUBLIC_ADMIN_EMAIL');

  if (!process.env.SUPABASE_SERVICE_KEY) console.warn('[Env] SUPABASE_SERVICE_KEY not set — background engine will not persist ML results');
  if (missing.length > 0) console.error(`[Env] Missing required variables: ${missing.join(', ')}`);

  return missing;
}

export function envHealthy(): boolean {
  return validateEnv().length === 0;
}
