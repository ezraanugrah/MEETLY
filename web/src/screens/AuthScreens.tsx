import { type FormEvent, useState } from 'react';
import { ApiError } from '../api/client';
import { errorMessageKey, fieldMessageKey } from '../api/errors';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Page } from '../components/Page';
import { TextField } from '../components/TextField';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Link, navigate, safeNext, useLocation } from '../router';
import { useSession } from '../session/session';
import {
  checkDisplayName,
  checkEmail,
  checkNewPassword,
  type FieldErrors,
  hasErrors,
} from './validation';

/** `/` when signed out: sign in, create an account, or join as a guest. */
export function WelcomeScreen() {
  const { t } = useI18n();
  return (
    <Page narrow>
      <div className="stack">
        <div className="hero-mark" aria-hidden="true">
          <Icon name="videocam" size={40} />
        </div>
        <div>
          <h1>{t('welcomeTitle')}</h1>
          <p className="subtitle">{t('welcomeSubtitle')}</p>
        </div>
        <Link to="/signin" className="button button--primary button--block">
          {t('welcomeSignIn')}
        </Link>
        <Link to="/register" className="button button--secondary button--block">
          {t('welcomeCreateAccount')}
        </Link>
        <Link to="/join" className="button button--text button--block">
          {t('welcomeJoinAsGuest')}
        </Link>
        <p className="small center">{t('legal')}</p>
      </div>
    </Page>
  );
}

/** The `next` page after signing in, kept across the sign-in and register pages. */
function useNext() {
  const { search } = useLocation();
  const next = safeNext(search.get('next'));
  const query = next === '/' ? '' : `?next=${encodeURIComponent(next)}`;
  return { next, query };
}

function apiFieldErrors(error: unknown): Record<string, MessageKey> {
  if (!(error instanceof ApiError)) return {};
  return Object.fromEntries(
    Object.entries(error.fieldErrors).map(([field, message]) => [
      field,
      fieldMessageKey(field, message),
    ]),
  );
}

export function SignInScreen() {
  const { t } = useI18n();
  const { signIn } = useSession();
  const { next, query } = useNext();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<'email' | 'password'>>({});
  const [formError, setFormError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = {
      email: checkEmail(email),
      password: password === '' ? ('fieldRequired' as const) : undefined,
    };
    setErrors(checked);
    setFormError(null);
    if (hasErrors(checked)) return;
    setBusy(true);
    try {
      await signIn(email.trim(), password);
      navigate(next, { replace: true });
    } catch (error) {
      setErrors(apiFieldErrors(error));
      setFormError(errorMessageKey(error));
      setBusy(false);
    }
  }

  return (
    <Page narrow>
      <form className="stack" onSubmit={submit} noValidate>
        <div>
          <h1>{t('signInTitle')}</h1>
          <p className="subtitle">{t('signInSubtitle')}</p>
        </div>
        {formError && (
          <div className="form-error" role="alert">
            {t(formError)}
          </div>
        )}
        <TextField
          label={t('email')}
          type="email"
          autoComplete="email"
          placeholder={t('emailPlaceholder')}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email && t(errors.email)}
        />
        <TextField
          label={t('password')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password && t(errors.password)}
        />
        <Button type="submit" block loading={busy}>
          {t('signIn')}
        </Button>
        <p className="center">
          {t('noAccountPrompt')} <Link to={`/register${query}`}>{t('createOne')}</Link>
        </p>
      </form>
    </Page>
  );
}

type RegisterField = 'displayName' | 'email' | 'password' | 'confirm';

export function RegisterScreen() {
  const { t } = useI18n();
  const { register } = useSession();
  const { next, query } = useNext();
  const [values, setValues] = useState({ displayName: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<FieldErrors<RegisterField>>({});
  const [formError, setFormError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);

  const field = (name: RegisterField) => ({
    value: values[name],
    onChange: (event: { target: { value: string } }) =>
      setValues((current) => ({ ...current, [name]: event.target.value })),
    error: errors[name] && t(errors[name]),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked: FieldErrors<RegisterField> = {
      displayName: checkDisplayName(values.displayName),
      email: checkEmail(values.email),
      password: checkNewPassword(values.password),
      confirm:
        values.confirm === ''
          ? 'fieldRequired'
          : values.confirm !== values.password
            ? 'fieldPasswordsDiffer'
            : undefined,
    };
    setErrors(checked);
    setFormError(null);
    if (hasErrors(checked)) return;
    setBusy(true);
    try {
      await register(values.email.trim(), values.password, values.displayName.trim());
      navigate(next, { replace: true });
    } catch (error) {
      setErrors(apiFieldErrors(error));
      setFormError(errorMessageKey(error));
      setBusy(false);
    }
  }

  return (
    <Page narrow>
      <form className="stack" onSubmit={submit} noValidate>
        <div>
          <h1>{t('registerTitle')}</h1>
          <p className="subtitle">{t('registerSubtitle')}</p>
        </div>
        {formError && (
          <div className="form-error" role="alert">
            {t(formError)}
          </div>
        )}
        <TextField
          label={t('name')}
          autoComplete="name"
          placeholder={t('namePlaceholder')}
          maxLength={60}
          {...field('displayName')}
        />
        <TextField
          label={t('email')}
          type="email"
          autoComplete="email"
          placeholder={t('emailPlaceholder')}
          {...field('email')}
        />
        <TextField
          label={t('password')}
          type="password"
          autoComplete="new-password"
          helper={t('passwordHelper')}
          {...field('password')}
        />
        <TextField
          label={t('confirmPassword')}
          type="password"
          autoComplete="new-password"
          {...field('confirm')}
        />
        <Button type="submit" block loading={busy}>
          {t('createAccount')}
        </Button>
        <p className="center">
          {t('haveAccountPrompt')} <Link to={`/signin${query}`}>{t('signInLink')}</Link>
        </p>
      </form>
    </Page>
  );
}
