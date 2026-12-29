import { useForm } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, cache, logout, post } from '../api/client'
import { paths, useUser, useCustomer } from '../api/queries'
import type { User, Customer } from '../api/types'
import { Field, Failure, Submit, Loading, Feedback } from '../components/ui'
import { destination } from './Auth'
function Profile({ user }: { user: User }) {
  const { register, handleSubmit } = useForm<Pick<User, 'name' | 'phone_num'>>({
    defaultValues: { name: user.name, phone_num: user.phone_num },
  })
  const mutation = useMutation({
    mutationFn: (body: Pick<User, 'name' | 'phone_num'>) => api(paths.me, { method: 'PATCH', body }),
    onSuccess: () => cache.invalidateQueries({ queryKey: [paths.me] }),
  })
  return (
    <form className="stack" onSubmit={handleSubmit((data) => mutation.mutate(data))}>
      <h2>Personal details</h2>
      <p>{user.email}</p>
      <Field required label="Full name" maxLength={300} {...register('name')} />
      <Field label="Phone (optional)" type="tel" maxLength={20} {...register('phone_num')} />
      <Feedback error={mutation.error} success={mutation.isSuccess ? 'Profile saved.' : ''} />
      <Submit busy={mutation.isPending}>Save details</Submit>
    </form>
  )
}
function BookingProfile({ customer, next }: { customer: Customer | null; next: string }) {
  const navigate = useNavigate()
  const { register, handleSubmit } = useForm<Pick<Customer, 'dob' | 'country'>>({
    defaultValues: { dob: customer?.dob, country: customer?.country },
  })
  const mutation = useMutation({
    mutationFn: (body: Pick<Customer, 'dob' | 'country'>) =>
      api<Customer>(paths.customer, { method: customer ? 'PATCH' : 'POST', body }),
    onSuccess: (data) => {
      cache.setQueryData([paths.customer], data)
      if (next !== '/') navigate(next)
    },
  })
  return (
    <form className="stack" onSubmit={handleSubmit((data) => mutation.mutate(data))}>
      <h2>Booking profile</h2>
      <p>These details are required to book tickets.</p>
      <Field label="Date of birth" type="date" required autoComplete="bday" {...register('dob')} />
      <Field
        label="Country"
        required
        maxLength={100}
        autoComplete="country-name"
        {...register('country')}
      />
      <Feedback error={mutation.error} success={mutation.isSuccess ? 'Booking profile saved.' : ''} />
      <Submit busy={mutation.isPending}>
        {next !== '/' ? 'Save and return to event' : 'Save booking profile'}
      </Submit>
    </form>
  )
}
function Password() {
  const navigate = useNavigate()
  type PasswordFields = { current_password: string; new_password: string; confirm: string }
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<PasswordFields>()
  const mutation = useMutation({
    mutationFn: ({ current_password, new_password }: PasswordFields) =>
      post('/api/auth/password/change/', { current_password, new_password }),
    onSuccess: () => {
      void logout().catch(() => undefined)
      navigate('/login', { replace: true, state: { changed: true } })
    },
  })
  return (
    <form className="stack" onSubmit={handleSubmit((data) => mutation.mutate(data))}>
      <h2>Change password</h2>
      <Field
        type="password"
        required
        autoComplete="current-password"
        label="Current password"
        {...register('current_password')}
      />
      <Field
        type="password"
        required
        autoComplete="new-password"
        label="New password"
        {...register('new_password')}
      />
      <Field
        type="password"
        required
        autoComplete="new-password"
        label="Repeat new password"
        {...register('confirm', {
          validate: (v) => v === getValues('new_password') || 'Passwords don’t match.',
        })}
      />
      {errors.confirm && <p role="alert">{errors.confirm.message}</p>}
      <Feedback error={mutation.error} />
      <Submit busy={mutation.isPending}>Change password</Submit>
    </form>
  )
}
export default function Account() {
  const user = useUser(),
    customer = useCustomer(),
    [params] = useSearchParams()
  const next = destination(params.get('next'))
  const details = customer.isPending ? (
    <Loading />
  ) : customer.error ? (
    <Failure error={customer.error} retry={customer.refetch} />
  ) : (
    <BookingProfile customer={customer.data} next={next} />
  )
  return (
    <section className="page">
      <h1>My account</h1>
      <div className="form-grid">
        {next !== '/' && details}
        {user.data ? (
          <Profile user={user.data} />
        ) : user.error ? (
          <Failure error={user.error} retry={user.refetch} />
        ) : (
          <Loading />
        )}
        {next === '/' && details}
        <Password />
      </div>
      <Link className="text-link" to="/organizers">
        Manage organizer accounts →
      </Link>
    </section>
  )
}
