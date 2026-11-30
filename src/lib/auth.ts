/**
 * Cookie-based session auth.
 *
 * No per-user identity — everyone who knows APP_PASSWORD sees the same data.
 * Session is a signed JWT (HS256) stored in an httpOnly cookie.
 */
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'

const COOKIE_NAME = 'session'
const MAX_AGE     = 60 * 60 * 24 * 180  // 180 days; renewed on use (see middleware)
const RENEW_AFTER = 60 * 60 * 24 * 7    // re-issue once the token is a week old

function getSecret(): Uint8Array {
  const s = process.env.SESSION_SECRET
  if (!s) throw new Error('Missing env: SESSION_SECRET')
  return new TextEncoder().encode(s)
}

export async function createSessionCookie(): Promise<string> {
  const token = await new SignJWT({ role: 'owner' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('180d')
    .sign(getSecret())
  return token
}

export async function verifySession(token: string): Promise<boolean> {
  try {
    await jwtVerify(token, getSecret())
    return true
  } catch {
    return false
  }
}

/** Seconds since the session token was issued, or null if invalid. */
export async function sessionAgeSeconds(token: string): Promise<number | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret())
    return payload.iat ? Math.floor(Date.now() / 1000) - payload.iat : null
  } catch {
    return null
  }
}

/** Sliding session: hand back a fresh 180-day cookie once the current one is a week old. */
export async function renewSessionIfOld(req: NextRequest, res: NextResponse): Promise<NextResponse> {
  const token = req.cookies.get(COOKIE_NAME)?.value
  if (!token) return res
  const age = await sessionAgeSeconds(token)
  if (age !== null && age > RENEW_AFTER) setSessionCookie(res, await createSessionCookie())
  return res
}

/** Check request cookies; return true if session is valid. */
export async function isAuthenticated(req?: NextRequest): Promise<boolean> {
  try {
    let token: string | undefined
    if (req) {
      token = req.cookies.get(COOKIE_NAME)?.value
    } else {
      const store = await cookies()
      token = store.get(COOKIE_NAME)?.value
    }
    if (!token) return false
    return verifySession(token)
  } catch {
    return false
  }
}

/** Verify APP_PASSWORD in constant time to prevent timing attacks. */
export function checkPassword(input: string): boolean {
  const expected = process.env.APP_PASSWORD
  if (!expected) return false
  try {
    const a = Buffer.from(input.padEnd(expected.length))
    const b = Buffer.from(expected.padEnd(input.length))
    // Lengths must match first
    if (input.length !== expected.length) return false
    return timingSafeEqual(a, b)
  } catch {
    return false
  }
}

/** Set session cookie on a NextResponse. */
export function setSessionCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  })
  return res
}

/** Clear session cookie. */
export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(COOKIE_NAME, '', { maxAge: 0, path: '/' })
  return res
}

/** Middleware helper — redirect to /login if not authenticated. */
export async function requireAuth(req: NextRequest): Promise<NextResponse | null> {
  const auth = await isAuthenticated(req)
  if (!auth) {
    return NextResponse.redirect(new URL('/login', req.url))
  }
  return null
}
