import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const adminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL || process.env.ADMIN_EMAIL;
  const adminPassword = process.env.NEXT_PUBLIC_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    return NextResponse.json({ error: 'Authentication is not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD in your environment.' }, { status: 500 });
  }

  let body: { email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  if (body.email !== adminEmail || body.password !== adminPassword) {
    return NextResponse.json({ error: 'Access denied. Only the master administrator can enter.' }, { status: 401 });
  }

  return NextResponse.json({ success: true, email: adminEmail }, { status: 200 });
}
