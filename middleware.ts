import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { signToken, verifyToken } from '@/lib/auth/session';

const protectedRoutes = '/dashboard';

function getRequestHostname(request: NextRequest) {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const host = forwardedHost || request.headers.get('host') || '';

  return host.split(':')[0].toLowerCase();
}

function isAppHost(hostname: string) {
  return hostname === 'app.localhost' || hostname.startsWith('app.');
}

function getAppUrl(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  const hostname = getRequestHostname(request);

  url.hostname =
    hostname === 'localhost'
      ? 'app.localhost'
      : hostname.startsWith('app.')
        ? hostname
        : `app.${hostname}`;
  url.pathname = pathname;

  return url;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostname = getRequestHostname(request);
  const isAppRequest = isAppHost(hostname);

  if (!isAppRequest) {
    if (pathname === '/') {
      return NextResponse.rewrite(new URL('/landing/index.html', request.url));
    }

    if (pathname.startsWith('/landing/')) {
      return NextResponse.next();
    }

    return NextResponse.redirect(getAppUrl(request, pathname));
  }

  const sessionCookie = request.cookies.get('session');

  if (pathname === '/') {
    return NextResponse.redirect(
      getAppUrl(request, sessionCookie ? '/dashboard' : '/sign-in')
    );
  }

  const isProtectedRoute = pathname.startsWith(protectedRoutes);

  if (isProtectedRoute && !sessionCookie) {
    return NextResponse.redirect(getAppUrl(request, '/sign-in'));
  }

  const response = NextResponse.next();

  if (sessionCookie && request.method === 'GET') {
    try {
      const parsed = await verifyToken(sessionCookie.value);
      const expiresInOneDay = new Date(Date.now() + 24 * 60 * 60 * 1000);

      response.cookies.set({
        name: 'session',
        value: await signToken({
          ...parsed,
          expires: expiresInOneDay.toISOString()
        }),
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        expires: expiresInOneDay
      });
    } catch (error) {
      console.error('Error updating session:', error);
      response.cookies.delete('session');

      if (isProtectedRoute) {
        return NextResponse.redirect(getAppUrl(request, '/sign-in'));
      }
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
  runtime: 'nodejs'
};