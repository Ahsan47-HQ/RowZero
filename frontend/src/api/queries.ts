import { useQuery } from '@tanstack/react-query'
import { demo, api, ApiError, publicGet, useSignedIn } from './client'
import { bookingSchema } from './types'
import type {
  Customer,
  User,
  EventSummary,
  EventDetail,
  AvailableSeat,
  Membership,
  Organizer,
} from './types'
export const paths = {
  me: '/api/auth/user/details/',
  customer: '/api/auth/customer/',
  events: '/api/public/events/',
  event: (id: number) => '/api/public/events/' + id + '/',
  seats: (id: number) => '/api/public/events/' + id + '/seats/',
  tickets: '/api/bookings/',
  memberships: '/api/auth/organizer-memberships/me/',
  org: (id: number) => '/api/auth/organizers/' + id + '/',
  managed: (id: number) => '/api/organizers/' + id + '/events/',
}
export function useResource<T>(path: string, enabled = true) {
  const signed = useSignedIn()
  return useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => api<T>(path, { signal }),
    enabled: enabled && signed,
  })
}
export const useUser = () => useResource<User>(paths.me)
export const useMemberships = () => useResource<Membership[]>(paths.memberships)
export const useOrg = (id: number, enabled = true) => useResource<Organizer>(paths.org(id), enabled)
export function useCustomer() {
  const signed = useSignedIn()
  return useQuery({
    queryKey: [paths.customer],
    enabled: signed,
    queryFn: async ({ signal }) => {
      try {
        return await api<Customer>(paths.customer, { signal })
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null
        throw e
      }
    },
  })
}
export function useEvents(enabled = true) {
  return useQuery({
    queryKey: [paths.events],
    queryFn: async ({ signal }) => {
      if (demo) {
        const { catalogue, summary } = await import('../../fixtures/catalogue')
        return catalogue().map(summary)
      }
      const data = await publicGet<EventSummary[]>(paths.events, signal)
      if (!Array.isArray(data)) throw new ApiError(502, 'Couldn’t read the event catalogue.')
      return data
    },
    enabled,
  })
}
export function useEvent(id: number, enabled = true) {
  const path = paths.event(id)
  return useQuery({
    queryKey: [path],
    enabled,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(404, 'Event unavailable.')
      if (demo) {
        const event = (await import('../../fixtures/catalogue')).catalogue().find((e) => e.id === id)
        if (!event) throw new ApiError(404, 'Event unavailable.')
        return event
      }
      return publicGet<EventDetail>(path, signal)
    },
  })
}
export function useTickets() {
  const signed = useSignedIn()
  return useQuery({
    queryKey: [paths.tickets],
    queryFn: async ({ signal }) => {
      const result = bookingSchema.array().safeParse(await api(paths.tickets, { signal }))
      if (!result.success)
        throw new ApiError(502, 'Could not read your tickets. Refresh to check your bookings.')
      return result.data
    },
    enabled: signed,
    staleTime: 0,
  })
}
export function useAvailability(id: number, enabled: boolean) {
  const signed = useSignedIn()
  const path = paths.seats(id)
  return useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => api<AvailableSeat[]>(path, { signal }),
    enabled: signed && enabled,
    staleTime: 0,
    refetchInterval: enabled ? 30000 : false,
  })
}
