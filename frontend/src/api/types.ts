import { z } from 'zod'

export interface User {
  name: string
  email: string
  phone_num: string
}
export interface Customer {
  dob: string
  country: string
  user: number
}
export interface Organizer {
  id: number
  name: string
  type: 'IND' | 'ORG'
  approval_status: 'APR' | 'UVF' | 'REV'
}
export interface Membership {
  id: number
  organizer: number
  user: number
  role: 'OWN' | 'MEM'
  status: 'P' | 'A'
}
export interface EventSummary {
  id: number
  title: string
  starts_at: string | null
  ends_at: string | null
  timezone?: string | null
  event_mode: 'ONL' | 'OFL' | 'HYB'
  seating_mode: 'ASG' | 'GEN'
  supercategory: string
  subcategory: string
  tags: string[]
  city: string
}
export interface EventData extends EventSummary {
  organizer: number
  status: 'DFT' | 'PUB' | 'CXL'
  description: string
  capacity: number | null
  country: string
  venue: string
  directions_link: string
  meeting_link?: string
}
export interface EventDetail extends Omit<EventData, 'meeting_link'> {
  remaining_tickets?: number | null
}
export interface Seat {
  id: number
  section: string
  row: string
  label: string
}
export interface AvailableSeat extends Seat {
  available: boolean
}
export const bookingSchema = z.object({
  id: z.number().int().positive(),
  event: z.number().int().positive(),
  event_title: z.string().nullish(),
  event_status: z.enum(['DFT', 'PUB', 'CXL']),
  tickets: z.number().int().positive(),
  seats: z.array(z.number().int()),
  status: z.enum(['PEN', 'CNF', 'CAN', 'EXP']),
  created_at: z.string(),
  expires_at: z.string().nullable(),
})
export type Booking = z.infer<typeof bookingSchema>
function byLabel(items: Record<string, string>) {
  return Object.fromEntries(Object.entries(items).sort(([, a], [, b]) => a.localeCompare(b, 'en')))
}

export const categories = byLabel({
  PNA: 'Professional & Academic',
  SNC: 'Social & Celebrations',
  ENC: 'Entertainment & Culture',
  SNA: 'Sports & Activities',
  CNC: 'Community & Cause',
})
const subcategories = {
  PNA: {
    CNF: 'Conference',
    SMT: 'Summit',
    SMR: 'Seminar',
    WKS: 'Workshop',
    WBN: 'Webinar',
    HCK: 'Hackathon',
    MTP: 'Meetup',
    SMP: 'Symposium',
    GLA: 'Gala',
    EXP: 'Expo',
  },
  SNC: {
    WED: 'Wedding',
    BTH: 'Birthday',
    RUN: 'Reunion',
    ANV: 'Anniversary',
    PRT: 'Party',
    BNQ: 'Banquet',
    MXR: 'Mixer',
    CRM: 'Ceremony',
  },
  ENC: {
    CNC: 'Concert',
    FST: 'Festival',
    CRN: 'Carnival',
    FAR: 'Fair',
    SHW: 'Showcase',
    SCR: 'Screening',
    PRF: 'Performance',
    PRD: 'Parade',
    EXH: 'Exhibition',
  },
  SNA: { TRN: 'Tournament', MRT: 'Marathon', LGE: 'League', RCE: 'Race', CMP: 'Camp', CLN: 'Clinic' },
  CNC: { FND: 'Fundraiser', DRV: 'Drive', VLT: 'Volunteer', RLY: 'Rally', FRM: 'Forum' },
}
export const groups = Object.fromEntries(
  Object.entries(subcategories).map(([code, items]) => [code, byLabel(items)]),
)
export const kinds = byLabel(Object.assign({}, ...Object.values(groups)))
export const modes = { ONL: 'Online', OFL: 'In person', HYB: 'Hybrid' }
export const seating = { GEN: 'General admission', ASG: 'Assigned seats' }
export const phases = { DFT: 'Draft', PUB: 'Published', CXL: 'Cancelled' }
