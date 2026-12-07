import { type FormEvent, useState } from 'react';
import { errorMessageKey } from '../api/errors';
import type { User } from '../api/types';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { FullPageMessage, Page } from '../components/Page';
import { TextField } from '../components/TextField';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { parseMeetingInput } from '../meeting-code';
import { Link, navigate } from '../router';
import { useSession } from '../session/session';

/** Greeting by the hour, as on Android: morning until 11, midday until 15, afternoon until 18. */
export function greetingKey(hour: number): MessageKey {
  if (hour < 11) return 'greetingMorning';
  if (hour < 15) return 'greetingMidday';
  if (hour < 18) return 'greetingAfternoon';
  return 'greetingEvening';
}

/** `/` for a signed-in user: start an instant meeting or join one. */
export function HomeScreen({ user }: { user: User }) {
  const { t } = useI18n();
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  async function startMeeting() {
    setBusy(true);
    setError(null);
    try {
      const meeting = await api.createInstantMeeting();
      navigate(`/j/${meeting.code}`);
    } catch (failure) {
      setError(errorMessageKey(failure));
      setBusy(false);
    }
  }

  return (
    <Page>
      <h1>{t(greetingKey(new Date().getHours()), { name: user.displayName })}</h1>
      <p className="subtitle">{t('homeSubtitle')}</p>
      {error && (
        <div className="form-error" role="alert">
          {t(error)}
        </div>
      )}
      <div className="cards">
        <button
          type="button"
          className="card card--action"
          onClick={() => void startMeeting()}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          <span className="icon-tile icon-tile--primary">
            {busy ? <span className="spinner" /> : <Icon name="videocam" />}
          </span>
          <h2>{t('newMeeting')}</h2>
          <span className="small">{t('newMeetingSub')}</span>
        </button>
        <Link to="/join" className="card card--action">
          <span className="icon-tile">
            <Icon name="add" />
          </span>
          <h2>{t('joinMeeting')}</h2>
          <span className="small">{t('joinMeetingSub')}</span>
        </Link>
      </div>
    </Page>
  );
}

/** `/join`: a meeting ID or an invite link, for anyone (guests sign in on the next page). */
export function JoinByIdScreen() {
  const { t } = useI18n();
  const [input, setInput] = useState('');
  const [error, setError] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const code = parseMeetingInput(input);
    if (!code) {
      setError(true);
      return;
    }
    navigate(`/j/${code}`);
  }

  return (
    <Page narrow>
      <form className="stack" onSubmit={submit} noValidate>
        <div>
          <h1>{t('joinTitle')}</h1>
          <p className="subtitle">{t('joinSubtitle')}</p>
        </div>
        <TextField
          label={t('meetingIdLabel')}
          placeholder={t('meetingIdPlaceholder')}
          inputMode="text"
          autoComplete="off"
          autoFocus
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setError(false);
          }}
          error={error ? t('fieldMeetingId') : undefined}
        />
        <Button type="submit" block>
          {t('continue')}
        </Button>
      </form>
    </Page>
  );
}

export function NotFoundScreen() {
  const { t } = useI18n();
  return (
    <FullPageMessage title={t('notFoundTitle')} body={t('notFoundBody')}>
      <Link to="/" className="button button--primary">
        {t('backHome')}
      </Link>
    </FullPageMessage>
  );
}
