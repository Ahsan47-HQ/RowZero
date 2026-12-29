# RowZero frontend integration

The Django URL configurations, views and serializers define the API. The client sends JSON and preserves trailing slashes. Vite forwards the single `/api/` prefix to Django, including `/api/auth/`. All paths below are relative to the configured API origin.

## Public events

| Method and path | Response and use |
| --- | --- |
| `GET /api/health/` | Local connectivity check |
| `GET /api/public/events/` | Unpaginated array of published event summaries |
| `GET /api/public/events/{id}/` | A published event with full details. A 404 means the event is unavailable. |
| `GET /api/public/events/{id}/seats/` | Rows with `id`, `section`, `row`, `label` and `available`. Requires authentication under the current Django permissions. |

The listing serializer supplies `id`, `title`, `starts_at`, `ends_at`, `timezone`, `city`, `event_mode`, `supercategory`, `subcategory`, `tags` and `seating_mode`. Discovery searches titles, cities, modes, classifications and tag labels. Date, category, tag or type, mode, seating, period and order selections use the full list and are reflected in the URL. Publication is enforced by the endpoint. Cards and spotlight use the summary alone, with local photography or category artwork.

The spotlight shows up to four eligible matches with the highest IDs. They must have a name and start time and must not have ended. For grids with more than four events, default discovery places the initial spotlight last. Explicit sorting and keyword searches keep their selected order.

The **More info** link and shared browser URL `/events/{id}` load the detail endpoint independently. The response adds `organizer`, `status`, `capacity`, `remaining_tickets`, `description`, `country`, `venue` and `directions_link`. Public serializers exclude `meeting_link`. Only HTTP or HTTPS directions are linked. The detail page has separate loading, unavailable and retry states.

## Time zones

Django returns timestamps with an offset and an IANA `timezone`. The frontend compares instants to determine event order and whether booking has ended. Calendar labels, start-date filters and displayed event times use the event zone. Missing or invalid zones use a labelled UTC fallback. Details show the viewer’s local time in parentheses only when the clocks or dates differ. A date change includes both calendar dates.

The organizer editor defaults new events to Django’s `Asia/Kolkata`. It converts each entered wall time in the selected zone to an ISO instant and sends `starts_at`, `ends_at` and `timezone`. Changing the zone reinterprets the displayed wall times. Unchanged times reuse their original timestamps, preserving subsecond precision and the original offset in a repeated hour. New times skipped or repeated by a daylight-saving transition require a different time. Draft timestamps can be null.

## Holds and tickets

| Method and path | Behavior |
| --- | --- |
| `GET /api/bookings/` | All bookings for the signed-in user. Django also accepts `period=current` or `period=past`. |
| `POST /api/bookings/` | Send `event_id` and either `tickets` for general admission or `seat_ids` for assigned seats. Creates a pending hold. |
| `POST /api/bookings/{id}/confirm/` | Confirm the pending hold before its expiry and the event end. |
| `POST /api/bookings/{id}/cancel/` | Release a hold or cancel a booking after confirmation in the UI. |

- `capacity` is the total. The detail field `remaining_tickets` supplies spots left for GEN and seats left for ASG. Zero means sold out for an open event. Missing or null counts are hidden. A customer can still review a valid existing hold. Ended events show booking closed.
- Individual assigned seats come from the seat endpoint and refresh every 30 seconds while active. Django checks inventory again when creating the hold. The client prevents duplicate submissions, displays conflicts, and refreshes bookings, the event detail and cached seat availability after booking changes. An uncertain response prompts a check of My tickets before another attempt.
- The booking serializer returns `id`, `event`, `event_title`, `event_status`, `tickets`, `seats`, `status`, `created_at` and `expires_at`. My tickets uses the booking title first, then the public title or event ID for older records. Organizer cancellation (CXL) takes precedence over booking cancellation (CAN). Other states are confirmed (CNF), on hold (PEN) and expired (EXP or a lapsed PEN).
- Ticket lists use public summaries for event dates and city. A single published ticket can load event details for the venue. Cancelled events retain the booking title even after removal from discovery. Seat IDs remain visible when labels are unavailable. Printing produces the existing booking summary. QR credentials are planned for v2.

## Authentication and profiles

| Method and path | Fields or behavior |
| --- | --- |
| `POST /api/auth/register/` | `name`, `email`, `password`, optional `phone_num` |
| `POST /api/auth/login/` | `email` and `password` return `access` and `refresh` |
| `POST /api/auth/token/refresh/` | Send `refresh` to obtain an access token |
| `POST /api/auth/logout/` | Submit `refresh` for blacklisting |
| `GET/PATCH /api/auth/user/details/` | Display email and edit `name` and `phone_num` |
| `POST /api/auth/password/change/` | `current_password` and `new_password`, followed by a new sign-in |
| `GET/POST/PATCH /api/auth/customer/` | `dob` and `country`. A 404 prompts booking profile setup. |

Authenticated requests send a bearer access token held in memory. The refresh token uses per-tab sessionStorage for reloads, with memory-only fallback when storage is unavailable. Same-origin JavaScript can read it. HttpOnly storage would require server support.

Concurrent requests share a single refresh. A request rejected with HTTP 401 can be replayed once after refresh. Invalid refresh credentials clear the session. Logout clears local credentials and the query cache immediately. A failed blacklist request is reported because the refresh token may remain valid on the server.

## Organizers

| Path | Methods | Behavior |
| --- | --- | --- |
| `/api/auth/organizer-memberships/me/` | GET | Pending invitations and accepted memberships |
| `/api/auth/organizers/`, `/api/auth/organizers/{id}/` | POST, then GET or PATCH | Create, read or edit the organizer |
| `/api/auth/organizers/{id}/memberships/invite/`, `.../accept/`, `.../{membership_id}/promote/` | POST | Invite by email, accept or promote an accepted member by membership ID |
| `/api/auth/organizers/{id}/applications/` | POST | Owner verification using `mode_of_verification` and `verification_reference` |
| `/api/organizers/{id}/events/` | GET, POST | Accepted members can read events. Owners can create drafts. |
| `/api/organizers/{id}/events/{eid}/` | GET, PATCH, DELETE | Read, edit non-cancelled events or delete drafts |
| `/api/organizers/{id}/events/{eid}/publish/`, `.../cancel/` | POST | Owner transitions. Publishing requires approval. |
| `/api/organizers/{id}/events/{eid}/seats/` | GET, POST, PATCH, DELETE | Read seats or manage draft rows using `section`, `row` and `seat_count`. Delete by scope and section, adding row for row scope. |

Organizer event writes use the private `meeting_link` where appropriate. Assigned-seat capacity comes from the seat layout. General capacity and seating mode are locked after publication. The API supplies no event image uploads, pricing, payment or team roster.

## Verification scope

The local Django checks covered route resolution, serializer fields, public health and catalogue reads, missing detail, protected endpoint responses and authentication route discovery. The catalogue was empty. Browser workflows use isolated data for populated event pages, timezone changes, account actions, seat availability, holds, conflicts, cancellations and organizer edits. These checks do not exercise real writes, email delivery or concurrent database transactions.
