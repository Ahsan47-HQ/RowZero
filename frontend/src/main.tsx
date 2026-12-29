import { StrictMode, Suspense, lazy, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import {
  createBrowserRouter,
  RouterProvider,
  Link,
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom'
import '@fontsource-variable/geist/index.css'
import '@fontsource-variable/geist-mono/index.css'
import '@fontsource/dm-serif-display/latin-400.css'
import './styles.css'
import { cache, useSignedIn, demo } from './api/client'
import { Header } from './components/Header'
import { Empty, Loading } from './components/ui'
import Discover from './events/Discover'
const Auth = lazy(() => import('./account/Auth'))
const Account = lazy(() => import('./account/Account'))
const Details = lazy(() => import('./events/Details'))
const Tickets = lazy(() => import('./tickets/Tickets'))
const Organizers = lazy(() => import('./organizer/Organizers'))
function Protected() {
  const signed = useSignedIn(),
    location = useLocation()
  return signed ? (
    <Outlet />
  ) : (
    <Navigate to={'/login?next=' + encodeURIComponent(location.pathname + location.search)} replace />
  )
}
function Layout() {
  const { pathname } = useLocation(),
    auth = ['/login', '/register'].includes(pathname)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    document.title =
      (
        {
          login: 'Sign in',
          register: 'Create account',
          tickets: 'My tickets',
          organizers: 'Organizers',
          account: 'My account',
          events: 'Event details',
        } as Record<string, string>
      )[pathname.split('/')[1]] || 'Discover events'
    document.title += ' · RowZero'
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname])
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      {demo && <p className="text-center">Read-only demo &middot; Sample events</p>}
      {!auth && <Header />}
      <main ref={main} tabIndex={-1} id="main">
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: (
      <Empty title="Something went wrong">
        <a className="primary" href="/">
          Return to discovery
        </a>
      </Empty>
    ),
    children: [
      { index: true, element: <Discover /> },
      { path: 'events/:id', element: <Details /> },
      { path: 'login', element: <Auth key="login" /> },
      { path: 'register', element: <Auth key="register" /> },
      {
        element: <Protected />,
        children: [
          { path: 'tickets/:id?', element: <Tickets /> },
          { path: 'account', element: <Account /> },
          { path: 'organizers/:orgId?', element: <Organizers /> },
          { path: 'organizers/:orgId/events/:eventId', element: <Organizers /> },
        ],
      },
      {
        path: '*',
        element: (
          <Empty title="Page not found">
            <Link to="/" className="primary">
              Explore events
            </Link>
          </Empty>
        ),
      },
    ],
  },
])
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
