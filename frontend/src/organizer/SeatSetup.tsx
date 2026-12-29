import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, cache } from '../api/client'
import type { Seat } from '../api/types'
import { useResource } from '../api/queries'
import { Dialog, Failure, Feedback, Field, Loading, Submit } from '../components/ui'

export default function SeatSetup({ path, editable }: { path: string; editable: boolean }) {
  const endpoint = path + 'seats/',
    seats = useResource<Seat[]>(endpoint)
  const [row, setRow] = useState<Seat[]>(),
    [remove, setRemove] = useState<{ section: string; row?: string }>()
  const change = useMutation({
    mutationFn: (form?: HTMLFormElement) => {
      if (remove) {
        const params = new URLSearchParams({ scope: remove.row ? 'row' : 'section', ...remove })
        return api(endpoint + '?' + params, { method: 'DELETE' })
      }
      const body = Object.fromEntries(new FormData(form))
      return api(endpoint, {
        method: row ? 'PATCH' : 'POST',
        body: { ...body, seat_count: Number(body.seat_count) },
      })
    },
    onSuccess: async (_, form) => {
      form?.reset()
      setRow(undefined)
      setRemove(undefined)
      await Promise.all(
        [endpoint, path, path.replace(/\d+\/$/, '')].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      )
    },
  })
  if (seats.isPending) return <Loading />
  if (seats.error) return <Failure error={seats.error} retry={seats.refetch} />
  const rows = new Map<string, Seat[]>()
  seats.data.forEach((s) => {
    const key = JSON.stringify([s.section, s.row])
    if (!rows.has(key)) rows.set(key, [])
    rows.get(key)!.push(s)
  })
  return (
    <section className="stack seats">
      <h2>Seat layout · {seats.data.length} seats</h2>
      {Array.from(rows, ([key, list]) => {
        const { section, row } = list[0]
        return (
          <div key={key} className="list-row">
            <p>
              {section} · Row {row} · {list.length} seats
            </p>
            {editable && (
              <div className="actions">
                <button
                  className="outline"
                  onClick={() => {
                    change.reset()
                    setRow(list)
                  }}
                >
                  Resize
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    change.reset()
                    setRemove({ section, row })
                  }}
                >
                  Delete row
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    change.reset()
                    setRemove({ section })
                  }}
                >
                  Delete section
                </button>
              </div>
            )}
          </div>
        )
      })}
      {editable && (
        <form
          key={row?.[0].id || 'new'}
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            change.mutate(e.currentTarget)
          }}
        >
          <div className="fields">
            <Field
              name="section"
              label="Section"
              required
              maxLength={60}
              readOnly={!!row}
              defaultValue={row?.[0].section}
            />
            <Field
              name="row"
              label="Row"
              required
              maxLength={20}
              readOnly={!!row}
              defaultValue={row?.[0].row}
            />
            <Field
              name="seat_count"
              label="Seats in row"
              type="number"
              required
              min={1}
              max={500}
              defaultValue={row?.length}
            />
          </div>
          {!remove && (
            <Feedback error={change.error} success={change.isSuccess ? 'Seat layout updated.' : ''} />
          )}
          <div className="actions">
            <Submit busy={change.isPending}>{row ? 'Update row' : 'Add row'}</Submit>
            {row && (
              <button type="button" className="outline" onClick={() => setRow(undefined)}>
                Discard
              </button>
            )}
          </div>
        </form>
      )}
      {remove && (
        <Dialog title="Delete seats?" close={() => setRemove(undefined)} busy={change.isPending}>
          <p>
            All seats in {remove.section}
            {remove.row ? ' · Row ' + remove.row : ''} will be removed.
          </p>
          <Feedback error={change.error} />
          <button
            className="primary destructive"
            disabled={change.isPending}
            onClick={() => change.mutate(undefined)}
          >
            Delete seats
          </button>
        </Dialog>
      )}
    </section>
  )
}
