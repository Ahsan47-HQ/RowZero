import { QueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { z } from 'zod'

export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 }, mutations: { retry: false } },
})
export const demo = import.meta.env.DEV && import.meta.env.MODE === 'demo'
const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
function describe(value: unknown): string {
  if (typeof value === 'string') {
    if (value === 'There are no enough tickets left.')
      return 'There are not enough tickets left for this request.'
    if (value === 'This booking is closed for booking.') return 'Booking has closed for this event.'
    return value
  }
  if (Array.isArray(value)) return value.map(describe).join(' ')
  if (value && typeof value === 'object')
    return Object.entries(value)
      .filter(([key]) => !['code', 'messages', 'access', 'refresh'].includes(key))
      .map(([key, reason]) => {
        const label = ['detail', 'non_field_errors'].includes(key) ? '' : key.replaceAll('_', ' ') + ': '
        return label + describe(reason)
      })
      .join(' · ')
  return ''
}
const pair = z.object({ access: z.string().min(1), refresh: z.string().min(1) })
const storageKey = 'rowzero.refresh'
function saved() {
  try {
    return sessionStorage.getItem(storageKey) || ''
  } catch {
    return ''
  }
}
let refresh = demo ? '' : saved(),
  access = '',
  generation = 0
const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function useSignedIn() {
  return useSyncExternalStore(subscribe, () => Boolean(refresh))
}
function session(next?: z.infer<typeof pair>) {
  generation++
  flight = undefined
  access = next?.access || ''
  refresh = next?.refresh || ''
  try {
    if (refresh) sessionStorage.setItem(storageKey, refresh)
    else sessionStorage.removeItem(storageKey)
  } catch {
    /* In memory only when storage is unavailable. */
  }
  cache.clear()
  listeners.forEach((fn) => fn())
}
type Options = { method?: 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal }
async function send<T>(path: string, options: Options = {}, token = ''): Promise<T> {
  if (demo) throw new ApiError(403, 'Account actions are unavailable in this read-only demo.')
  const { signal, body, method } = options
  const timeout = AbortSignal.timeout(20000)
  let response: Response, data: unknown
  try {
    response = await fetch(base + path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: 'omit',
    })
    if (response.status === 204) return undefined as T
    if (response.headers.get('content-type')?.includes('application/json')) data = await response.json()
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError(
      0,
      timeout.aborted ? 'The request timed out.' : 'Cannot connect to RowZero. Check your connection.',
    )
  }
  const status = response.status
  if (status >= 500)
    throw new ApiError(status, 'The server couldn’t complete this request. Please try again later.')
  if (!response.ok)
    throw new ApiError(
      status,
      describe(data) ||
        (status === 403
          ? 'You don’t have permission to do that.'
          : status === 404
            ? 'We couldn’t find that item.'
            : 'The request could not be completed.'),
    )
  if (data === undefined) throw new ApiError(502, 'Unexpected response from RowZero.')
  return data as T
}
export const publicGet = <T>(path: string, signal: AbortSignal) => send<T>(path, { signal })
export const registerUser = (body: unknown) => send('/api/auth/register/', { method: 'POST', body })
export async function login(email: string, password: string) {
  const parsed = pair.safeParse(
    await send('/api/auth/login/', { method: 'POST', body: { email, password } }),
  )
  if (!parsed.success) throw new ApiError(502, 'Couldn’t start a session.')
  session(parsed.data)
}
export async function logout() {
  const body = { refresh }
  session()
  if (body.refresh) await send('/api/auth/logout/', { method: 'POST', body })
}
let flight: Promise<string> | undefined
function renew() {
  if (flight) return flight
  const current = generation
  flight = send('/api/auth/token/refresh/', { method: 'POST', body: { refresh } })
    .then((result) => {
      const parsed = pair.pick({ access: true }).safeParse(result)
      if (!parsed.success || current !== generation) throw new ApiError(401, 'Please sign in again.')
      access = parsed.data.access
      return access
    })
    .catch((error) => {
      if (current === generation && error instanceof ApiError && [400, 401, 403].includes(error.status))
        session()
      throw error
    })
    .finally(() => {
      if (current === generation) flight = undefined
    })
  return flight
}
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  if (!refresh) throw new ApiError(401, 'Sign in to continue.')
  const current = generation
  const token = access || (await renew())
  const attempt = async (jwt: string) => {
    if (current !== generation) throw new ApiError(401, 'Session ended.')
    const data = await send<T>(path, options, jwt)
    if (current !== generation) throw new ApiError(401, 'Session ended.')
    return data
  }
  try {
    return await attempt(token)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || current !== generation) throw error
    // Only a rejected authentication check is safe to replay.
    try {
      return await attempt(access !== token ? access : await renew())
    } catch (retryError) {
      if (current === generation && retryError instanceof ApiError && retryError.status === 401)
        session()
      throw retryError
    }
  }
}
export const post = <T>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body })
