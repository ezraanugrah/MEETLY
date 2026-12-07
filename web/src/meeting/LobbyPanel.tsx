import { useDataChannel } from '@livekit/components-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessageKey } from '../api/errors';
import type { JoinRequest } from '../api/types';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { useSession } from '../session/session';

/** LiveKit data topic the API uses to tell hosts about the waiting room (API §8). */
const LOBBY_TOPIC = 'meetly.lobby';
/** The list is also re-read on a timer, in case a notice was missed. */
const REFRESH_MS = 5000;

export interface Lobby {
  /** Only hosts and co-hosts see the waiting room. */
  enabled: boolean;
  waiting: JoinRequest[];
  open: boolean;
  setOpen: (open: boolean) => void;
  busy: string | null;
  error: MessageKey | null;
  decide: (request: JoinRequest, admit: boolean) => Promise<void>;
}

/**
 * The waiting room as the host and co-hosts see it: who is waiting, admit or deny. Re-read
 * when the API's `meetly.lobby` notice arrives and every few seconds; opens by itself when
 * someone starts waiting. `meetingId` null (participants): does nothing.
 */
export function useLobby(meetingId: string | null): Lobby {
  const { api } = useSession();
  const [waiting, setWaiting] = useState<JoinRequest[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const previousCount = useRef(0);

  const refresh = useCallback(async () => {
    if (meetingId === null) return;
    try {
      const { items } = await api.listJoinRequests(meetingId);
      setWaiting(items.filter((request) => request.status === 'pending'));
    } catch {
      // Kept as it was; the next refresh tries again.
    }
  }, [api, meetingId]);

  useEffect(() => {
    if (meetingId === null) return;
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [meetingId, refresh]);

  useDataChannel(LOBBY_TOPIC, () => void refresh());

  useEffect(() => {
    if (waiting.length > previousCount.current) setOpen(true);
    previousCount.current = waiting.length;
  }, [waiting.length]);

  const decide = useCallback(
    async (request: JoinRequest, admit: boolean) => {
      if (meetingId === null) return;
      setBusy(request.id);
      setError(null);
      try {
        if (admit) await api.admit(meetingId, request.id);
        else await api.deny(meetingId, request.id);
        setWaiting((current) => current.filter((item) => item.id !== request.id));
      } catch (failure) {
        setError(errorMessageKey(failure));
        await refresh();
      } finally {
        setBusy(null);
      }
    },
    [api, meetingId, refresh],
  );

  return { enabled: meetingId !== null, waiting, open, setOpen, busy, error, decide };
}

/** In the top bar: opens the panel, with the number of people waiting. */
export function LobbyToggle({ lobby }: { lobby: Lobby }) {
  const { t } = useI18n();
  if (!lobby.enabled) return null;
  return (
    <button
      type="button"
      className="pill pill--dark"
      aria-expanded={lobby.open}
      aria-controls="lobby-panel"
      onClick={() => lobby.setOpen(!lobby.open)}
    >
      <Icon name="group" size={18} />
      {t('lobbyTitle')}
      {lobby.waiting.length > 0 && <span className="badge">{lobby.waiting.length}</span>}
    </button>
  );
}

export function LobbyPanel({ lobby }: { lobby: Lobby }) {
  const { t } = useI18n();
  if (!lobby.enabled || !lobby.open) return null;
  const { waiting, busy, error, decide } = lobby;
  return (
    <aside id="lobby-panel" className="lobby" aria-label={t('lobbyTitle')}>
      <div className="lobby__head">
        <h2>{t('lobbyTitle')}</h2>
        <button
          type="button"
          className="round round--small round--plain"
          aria-label={t('close')}
          onClick={() => lobby.setOpen(false)}
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      {error && (
        <p className="room__toast" role="alert">
          {t(error)}
        </p>
      )}
      {waiting.length === 0 ? (
        <p className="lobby__empty">{t('lobbyEmpty')}</p>
      ) : (
        <>
          <p className="lobby__count" aria-live="polite">
            {t('lobbyWaiting', { count: waiting.length })}
          </p>
          <ul className="lobby__list">
            {waiting.map((request) => (
              <li key={request.id} className="lobby__item">
                <span className="lobby__name">
                  {request.displayName}
                  {request.isGuest && <span className="tile__role">{t('guest')}</span>}
                </span>
                <span className="row">
                  <Button
                    variant="secondary"
                    small
                    disabled={busy !== null}
                    onClick={() => void decide(request, false)}
                  >
                    {t('deny')}
                  </Button>
                  <Button
                    small
                    loading={busy === request.id}
                    disabled={busy !== null}
                    onClick={() => void decide(request, true)}
                  >
                    {t('admit')}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
