import { useForm } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { BrandLogo, Feedback, Field, Submit } from '../components/ui'
import { login, registerUser, useSignedIn } from '../api/client'

export function destination(value: string | null) {
  return value &&
    /^\/(?:events\/\d+|tickets(?:\/\d+)?|account|organizers(?:\/\d+(?:\/events\/(?:\d+|new))?)?)?(?:\?.*)?$/.test(
      value,
    )
    ? value
    : '/'
}
type Credentials = { email: string; password: string; name: string; phone_num: string; confirm: string }
export default function Auth() {
  const { pathname, state } = useLocation(),
    [params] = useSearchParams(),
    navigate = useNavigate()
  const signup = pathname === '/register',
    next = destination(params.get('next')),
    suffix = '?next=' + encodeURIComponent(next)
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<Credentials>()
  const signed = useSignedIn()
  const action = useMutation({
    mutationFn: async ({ name, email, password, phone_num }: Credentials) => {
      if (signup) {
        await registerUser({ email, name, password, phone_num })
        navigate('/login' + suffix, { replace: true, state: { created: true } })
      } else {
        await login(email, password)
        navigate(next, { replace: true })
      }
    },
  })
  if (signed) return <Navigate to={next} replace />
  return (
    <div className="auth">
      <section className="stack">
        <Link to="/" aria-label="RowZero home">
          <BrandLogo />
        </Link>
        <h1>{signup ? 'Create account' : 'Sign in'}</h1>
        {state?.created && <p className="success">Account created. Sign in to continue.</p>}
        {state?.changed && <p className="success">Password changed. Sign in again.</p>}
        {params.get('next') && !signup && !state?.created && <p>Sign in to continue to RowZero.</p>}
        <form className="stack" onSubmit={handleSubmit((data) => action.mutate(data))}>
          {signup && (
            <Field
              label="Full name"
              autoComplete="name"
              required
              maxLength={300}
              {...register('name')}
            />
          )}
          <Field label="Email" type="email" required autoComplete="email" {...register('email')} />
          {signup && (
            <Field
              label="Phone (optional)"
              type="tel"
              maxLength={20}
              autoComplete="tel"
              {...register('phone_num')}
            />
          )}
          <Field
            label="Password"
            type="password"
            required
            autoComplete={signup ? 'new-password' : 'current-password'}
            {...register('password')}
          />
          {signup && (
            <Field
              label="Confirm password"
              type="password"
              required
              autoComplete="new-password"
              {...register('confirm', {
                validate: (v) => v === getValues('password') || 'Passwords don’t match.',
              })}
            />
          )}
          {errors.confirm && <p role="alert">{errors.confirm.message}</p>}
          <Feedback error={action.error} />
          <Submit busy={action.isPending}>{signup ? 'Create account' : 'Sign in'}</Submit>
        </form>
        <Link className="text-link" to={(signup ? '/login' : '/register') + suffix}>
          {signup ? 'Already registered? Sign in' : 'Create an account'}
        </Link>
      </section>
      <aside>
        <img src="/images/concert.png" alt="" />
        <h2>Closer than the front row.</h2>
      </aside>
    </div>
  )
}
