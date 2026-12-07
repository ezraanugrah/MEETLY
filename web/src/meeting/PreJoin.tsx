import type { LocalVideoTrack } from 'livekit-client';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Page } from '../components/Page';
import { TextField } from '../components/TextField';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { formatMeetingCode } from '../meeting-code';
import { Link } from '../router';
import { checkDisplayName } from '../screens/validation';
import type { SessionState } from '../session/session';
import { type MediaChoices, useDevices, usePreviewTracks } from './devices';
import { type JoinProblem, problemOfJoin } from './join-flow';

export interface JoinInput {
  name: string;
  password: string | undefined;
}

/**
 * Before the room: camera preview, microphone and camera on or off, which devices, the name
 * (people without an account) and the meeting password when the meeting has one.
 */
export function PreJoin({
  code,
  session,
  choices,
  onChoicesChange,
  onJoin,
  initialProblem = null,
}: {
  code: string;
  session: SessionState;
  choices: MediaChoices;
  onChoicesChange: (choices: MediaChoices) => void;
  /** Joins, or throws the API's error. */
  onJoin: (input: JoinInput) => Promise<void>;
  initialProblem?: JoinProblem | null;
}) {
  const { t } = useI18n();
  const preview = usePreviewTracks(choices);
  const cameras = useDevices('videoinput', preview.generation);
  const microphones = useDevices('audioinput', preview.generation);
  const [name, setName] = useState(session.status === 'guest' ? (session.name ?? '') : '');
  const [nameError, setNameError] = useState<MessageKey | undefined>();
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<JoinProblem | null>(initialProblem);
  const [busy, setBusy] = useState(false);
  const needsName = session.status === 'signedOut';
  const askPassword = problem?.kind === 'password';

  const set = (change: Partial<MediaChoices>) => onChoicesChange({ ...choices, ...change });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const error = needsName ? checkDisplayName(name) : undefined;
    setNameError(error);
    if (error) return;
    setBusy(true);
    try {
      await onJoin({ name: name.trim(), password: askPassword ? password : undefined });
    } catch (failure) {
      setProblem(problemOfJoin(failure));
      setBusy(false);
    }
  }

  return (
    <Page>
      <div className="prejoin">
        <div className="stack">
          <div className="preview">
            {preview.video && choices.cameraOn ? (
              <PreviewVideo track={preview.video} />
            ) : (
              <div className="preview__off">
                <Icon name="videocamOff" size={40} />
                <span>{t('cameraIsOff')}</span>
              </div>
            )}
            <div className="preview__controls">
              <RoundToggle
                on={choices.micOn}
                icon={choices.micOn ? 'mic' : 'micOff'}
                label={choices.micOn ? t('turnMicOff') : t('turnMicOn')}
                onClick={() => set({ micOn: !choices.micOn })}
              />
              <RoundToggle
                on={choices.cameraOn}
                icon={choices.cameraOn ? 'videocam' : 'videocamOff'}
                label={choices.cameraOn ? t('turnCameraOff') : t('turnCameraOn')}
                onClick={() => set({ cameraOn: !choices.cameraOn })}
              />
            </div>
          </div>
          {preview.problem && (
            <div className="notice" role="status">
              {t(preview.problem === 'insecure' ? 'insecureContext' : 'devicesBlocked')}
            </div>
          )}
          <div className="row devices">
            <DeviceSelect
              label={t('camera')}
              devices={cameras}
              value={choices.videoDeviceId}
              onChange={(videoDeviceId) => set({ videoDeviceId })}
            />
            <DeviceSelect
              label={t('microphone')}
              devices={microphones}
              value={choices.audioDeviceId}
              onChange={(audioDeviceId) => set({ audioDeviceId })}
            />
          </div>
        </div>

        <form className="card stack" onSubmit={submit} noValidate>
          <div>
            <h1>{t('prejoinTitle')}</h1>
            <p className="small">{t('meetingId', { code: formatMeetingCode(code) })}</p>
          </div>
          {problem?.kind === 'form' && (
            <div className="form-error" role="alert">
              {t(problem.error)}
            </div>
          )}
          {needsName ? (
            <TextField
              label={t('yourName')}
              helper={t('yourNameHelper')}
              autoComplete="name"
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              error={nameError && t(nameError)}
            />
          ) : (
            <p className="joining-as">
              <Icon name="person" size={20} />
              {session.status === 'user'
                ? t('joiningAs', { name: session.user.displayName })
                : session.status === 'guest' && session.name
                  ? t('joiningAs', { name: session.name })
                  : t('joiningAsGuest')}
            </p>
          )}
          {problem?.kind === 'password' && (
            <>
              <p className="notice">
                <Icon name="lock" size={18} /> {t('meetingPasswordNeeded')}
              </p>
              <TextField
                label={t('meetingPassword')}
                type="password"
                autoComplete="off"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                error={problem.error ? t(problem.error) : undefined}
              />
            </>
          )}
          <Button type="submit" block loading={busy}>
            {t('joinNow')}
          </Button>
          {needsName && (
            <p className="center">
              <Link to={`/signin?next=${encodeURIComponent(`/j/${code}`)}`}>
                {t('haveAccountSignIn')}
              </Link>
            </p>
          )}
        </form>
      </div>
    </Page>
  );
}

function PreviewVideo({ track }: { track: LocalVideoTrack }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);
  return <video ref={ref} className="mirrored" muted playsInline autoPlay />;
}

export function RoundToggle({
  on,
  icon,
  label,
  onClick,
  disabled,
}: {
  on: boolean;
  icon: 'mic' | 'micOff' | 'videocam' | 'videocamOff' | 'screenShare';
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={on ? 'round round--on' : 'round round--off'}
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} />
    </button>
  );
}

function DeviceSelect({
  label,
  devices,
  value,
  onChange,
}: {
  label: string;
  devices: MediaDeviceInfo[];
  value: string;
  onChange: (deviceId: string) => void;
}) {
  if (devices.length === 0) return null;
  return (
    <label className="field device-select">
      <span className="field__label">{label}</span>
      <select
        className="field__input"
        value={value || devices[0]?.deviceId}
        onChange={(event) => onChange(event.target.value)}
      >
        {devices.map((device, index) => (
          <option key={device.deviceId} value={device.deviceId}>
            {device.label || `${label} ${index + 1}`}
          </option>
        ))}
      </select>
    </label>
  );
}
