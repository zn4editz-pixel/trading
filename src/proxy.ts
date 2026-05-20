import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  const isDashboard = request.nextUrl.pathname.startsWith('/dashboard');
  const isLogin = request.nextUrl.pathname === '/login';

  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
    const authCookie = request.cookies.get('admin_auth');
    const authenticated = authCookie?.value === 'true';
    if (isDashboard && !authenticated) return NextResponse.redirect(new URL('/login', request.url));
    if (isLogin && authenticated) return NextResponse.redirect(new URL('/dashboard', request.url));
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const validUrl = supabaseUrl && supabaseUrl.startsWith('http') && supabaseUrl !== 'https://supabase.co';
  let authenticated = false;

  if (validUrl) {
    try {
      const { createServerClient } = await import('@supabase/ssr');
      const supabase = createServerClient(
        supabaseUrl!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
        {
          cookies: {
            getAll() { return request.cookies.getAll().map(c => ({ name: c.name, value: c.value })); },
            setAll() {},
          },
        }
      );
      const { data: { user } } = await supabase.auth.getUser();
      authenticated = user?.email === 'zn4.editz@gmail.com';
    } catch {
      authenticated = false;
    }
  }

  if (isDashboard && !authenticated) return NextResponse.redirect(new URL('/login', request.url));
  if (isLogin && authenticated) return NextResponse.redirect(new URL('/dashboard', request.url));
  return NextResponse.next();
}

export const config = { matcher: ['/dashboard/:path*', '/login'] };
