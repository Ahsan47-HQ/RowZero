import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, MapPin, Menu, Search } from 'lucide-react'
import { logout, useSignedIn, demo } from '../api/client'
import { useEvents, useUser } from '../api/queries'
import { BrandLogo, Dialog, Field } from './ui'

export function Header() {
  const { pathname, search } = useLocation(),
    navigate = useNavigate()
  const [panel, set] = useState(''),
    [notice, notify] = useState('')
  const signed = useSignedIn(),
    user = useUser()
  const events = useEvents(panel === 'Location' || pathname === '/')
  const cities = Array.from(new Set(events.data?.map((e) => e.city).filter(Boolean))).sort()
  const params = new URLSearchParams(pathname === '/' ? search : '')
  const destination = '?next=' + encodeURIComponent(pathname + search)
  function close() {
    set('')
  }
  function apply(key: string, value: string) {
    if (value) params.set(key, value)
    else params.delete(key)
    close()
    navigate('/?' + params)
  }
  async function signOut() {
    close()
    try {
      await logout()
    } catch {
      notify('Signed out on this device. The server could not confirm token revocation.')
    }
    navigate('/', { replace: true })
  }
  const nav = (
    <>
      <NavLink
        className={({ isActive }) => (isActive || pathname.startsWith('/events/') ? 'active' : '')}
        to="/"
        onClick={close}
        end
      >
        Discover
      </NavLink>
      {!demo && (
        <NavLink to="/tickets" onClick={close}>
          My tickets
        </NavLink>
      )}
    </>
  )
  const account = demo ? null : signed ? (
    <>
      <Link to="/account" onClick={close}>
        My account
      </Link>
      <Link to="/organizers" onClick={close}>
        Organizers
      </Link>
      <button onClick={signOut}>Sign out</button>
    </>
  ) : (
    <>
      <Link to={'/login' + destination} onClick={close}>
        Sign in
      </Link>
      <Link to={'/register' + destination} onClick={close}>
        Create account
      </Link>
    </>
  )
  return (
    <>
      <header>
        <Link to="/" aria-label="RowZero home">
          <BrandLogo />
        </Link>
        <nav className="desktop">{nav}</nav>
        <div className="tools">
          <button onClick={() => set('Search events')} aria-label="Search events">
            <Search />
            <span>Search events</span>
          </button>
          {(cities.length > 0 || params.has('city')) && (
            <button aria-label="Choose location" className="location" onClick={() => set('Location')}>
              <MapPin />
              <span>{params.get('city') || 'All cities'}</span>
              <ChevronDown size={15} />
            </button>
          )}
          {signed ? (
            <button aria-label="Account" className="avatar desktop" onClick={() => set('Account')}>
              {user.data?.name.slice(0, 1).toUpperCase() || 'Ø'}
            </button>
          ) : (
            <div className="desktop auth-links">{account}</div>
          )}
          <button className="mobile" aria-label="Navigation" onClick={() => set('Menu')}>
            <Menu />
          </button>
        </div>
      </header>
      {notice && (
        <button className="warning" onClick={() => notify('')}>
          {notice} · Dismiss
        </button>
      )}
      {panel && (
        <Dialog title={panel} close={close}>
          {panel === 'Search events' ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                apply('q', String(new FormData(e.currentTarget).get('q')).trim())
              }}
            >
              <Field
                autoFocus
                name="q"
                label="Event, city or tag"
                type="search"
                defaultValue={params.get('q') || ''}
              />
              <button className="primary">Search</button>
            </form>
          ) : panel === 'Location' ? (
            <div className="menu">
              <button onClick={() => apply('city', '')}>All cities</button>
              {cities.map((city) => (
                <button key={city} onClick={() => apply('city', city)}>
                  {city}
                </button>
              ))}
            </div>
          ) : (
            <div className="menu">
              {panel === 'Menu' && nav}
              {account}
            </div>
          )}
        </Dialog>
      )}
    </>
  )
}
