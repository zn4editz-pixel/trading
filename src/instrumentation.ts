export async function register() {
  const { startBackgroundEngine } = await import('./lib/backgroundEngine');
  startBackgroundEngine();
}
