import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ApiError, cache, post } from '../api/client'
import { paths } from '../api/queries'
import { bookingSchema, type Booking } from '../api/types'
export function status(b: Booking, now: number) {
  if (b.event_status === 'CXL') return 'Event cancelled'
  if (b.status === 'CAN') return 'Cancelled'
  if (b.status === 'CNF') return 'Confirmed'
  if (b.status === 'EXP' || !b.expires_at || Date.parse(b.expires_at) <= now) return 'Expired'
  return 'On hold'
}
export function useBookingAction(id: number, done: (booking: Booking) => void) {
  const [uncertain, setUncertain] = useState(false)
  // React may batch two clicks before a disabled button reaches the DOM.
  const locked = useRef(false)
  const mutation = useMutation({
    mutationFn: async ({ action, body }: { action?: string; body?: unknown }) => {
      const result = bookingSchema.safeParse(await post(paths.tickets + (action || ''), body))
      if (!result.success || result.data.event !== id)
        throw new ApiError(502, 'Unexpected booking response.')
      return result.data
    },
    onSuccess: async (b) => {
      await cache.cancelQueries({ queryKey: [paths.tickets] })
      cache.setQueryData<Booking[]>([paths.tickets], (old = []) => [
        b,
        ...old.filter((x) => x.id !== b.id),
      ])
      done(b)
    },
    onError: (error) => {
      if (!(error instanceof ApiError) || !error.status || error.status >= 500) setUncertain(true)
    },
    onSettled: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: [paths.tickets] }),
        cache.invalidateQueries({ queryKey: [paths.event(id)], refetchType: 'all' }),
        cache.invalidateQueries({ queryKey: [paths.seats(id)], refetchType: 'all' }),
        cache.invalidateQueries({ queryKey: [paths.customer] }),
      ])
      locked.current = false
    },
  })
  function submit(input: Parameters<typeof mutation.mutate>[0]) {
    if (locked.current || uncertain) return
    locked.current = true
    mutation.mutate(input)
  }
  return { mutation, submit, uncertain }
}
