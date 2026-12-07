import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { Button } from '../components/Button';
import { FullPageMessage } from '../components/Page';
import { useI18n } from '../i18n/i18n';
import { Link } from '../router';
import { useSession } from '../session/session';
import { DEFAULT_CHOICES, type MediaChoices } from './devices';
import {
  type JoinProblem,
  type JoinStage,
  type LeaveReason,
  stageOfJoin,
  stageOfPoll,
} from './join-flow';
import { MeetingRoom } from './MeetingRoom';
import { type JoinInput, PreJoin } from './PreJoin';

/** `/j/<meeting ID>`: pre-join, waiting room, the meeting, and what comes after it. */
export function JoinFlow({ code }: { code: string }) {
  const { t } = useI18n();
  const session = useSession();
  const [stage, setStage] = useState<JoinStage>({ kind: 'prejoin' });
  const [choices, setChoices] = useState<MediaChoices>(DEFAULT_CHOICES);
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  const { api, state, startGuest } = session;

  const join = useCallback(
    async ({ name, password }: JoinInput) => {
      if (state.status === 'signedOut') await startGuest(name);
      const response = await api.join(code, password === undefined ? {} : { password });
      setProblem(null);
      setStage(stageOfJoin(response));
    },
    [api, code, state.status, startGuest],
  );

  const onWaitingResult = useCallback((next: JoinStage, nextProblem?: JoinProblem) => {
    setProblem(nextProblem ?? null);
    setStage(next);
  }, []);

  // The first reason wins: leaving also disconnects, which reports "left" a moment later.
  const onLeft = useCallback((reason: LeaveReason) => {
    setStage((current) => (current.kind === 'room' ? { kind: 'after', reason } : current));
  }, []);

  if (state.status === 'loading') {
    return (
      <FullPageMessage title={t('loading')}>
        <span className="spinner" />
      </FullPageMessage>
    );
  }

  switch (stage.kind) {
    case 'prejoin':
      return (
        <PreJoin
          code={code}
          session={state}
          choices={choices}
          onChoicesChange={setChoices}
          onJoin={join}
          initialProblem={problem}
        />
      );
    case 'waiting':
      return (
        <WaitingRoom
          requestId={stage.requestId}
          title={stage.meetingTitle}
          pollAfterMs={stage.pollAfterMs}
          onStage={onWaitingResult}
        />
      );
    case 'room':
      return <MeetingRoom admission={stage.admission} choices={choices} onLeft={onLeft} />;
    case 'denied':
      return (
        <FullPageMessage title={t('deniedTitle')} body={t('errorJoinDenied')}>
          <Link to="/" className="button button--primary">
            {t('backHome')}
          </Link>
        </FullPageMessage>
      );
    case 'expired':
      return (
        <FullPageMessage title={t('expiredTitle')} body={t('expiredBody')}>
          <Button onClick={() => setStage({ kind: 'prejoin' })}>{t('askAgain')}</Button>
          <Link to="/" className="button button--text">
            {t('backHome')}
          </Link>
        </FullPageMessage>
      );
    case 'after':
      return <AfterMeeting reason={stage.reason} onRejoin={() => setStage({ kind: 'prejoin' })} />;
  }
}

function AfterMeeting({ reason, onRejoin }: { reason: LeaveReason; onRejoin: () => void }) {
  const { t } = useI18n();
  const title = {
    left: t('leftTitle'),
    ended: t('endedTitle'),
    removed: t('removedTitle'),
    disconnected: t('disconnectedTitle'),
  }[reason];
  return (
    <FullPageMessage title={title}>
      {(reason === 'left' || reason === 'disconnected') && (
        <Button onClick={onRejoin}>{t('rejoin')}</Button>
      )}
      <Link to="/" className="button button--text">
        {t('backHome')}
      </Link>
    </FullPageMessage>
  );
}

/** Asks the API every `pollAfterMs` whether the host let this person in (API §6). */
function WaitingRoom({
  requestId,
  title,
  pollAfterMs,
  onStage,
}: {
  requestId: string;
  title: string;
  pollAfterMs: number;
  onStage: (stage: JoinStage, problem?: JoinProblem) => void;
}) {
  const { t } = useI18n();
  const { api } = useSession();
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (ms: number) => {
      timer = setTimeout(() => void poll(), ms);
    };
    async function poll() {
      try {
        const result = await api.pollJoinRequest(requestId, controller.signal);
        const next = stageOfPoll(result);
        if (next) onStage(next);
        else schedule(result.pollAfterMs ?? pollAfterMs);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.code === 'MEETING_ENDED') {
          onStage({ kind: 'prejoin' }, { kind: 'form', error: 'errorMeetingEnded' });
        } else if (
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500 &&
          error.status !== 429
        ) {
          onStage({ kind: 'prejoin' }, { kind: 'form', error: 'errorUnexpected' });
        } else {
          schedule(Math.max(pollAfterMs, 5000)); // offline or a server error: keep trying
        }
      }
    }
    schedule(pollAfterMs);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [api, requestId, pollAfterMs, onStage]);

  async function cancel() {
    setCancelling(true);
    try {
      await api.cancelJoinRequest(requestId);
    } catch {
      // Expires by itself after 10 minutes.
    }
    onStage({ kind: 'prejoin' });
  }

  return (
    <FullPageMessage title={t('waitingTitle')} body={t('waitingBody')}>
      <p className="waiting__meeting">{title}</p>
      <span className="spinner spinner--large" role="status" aria-label={t('loading')} />
      <Button variant="secondary" onClick={() => void cancel()} loading={cancelling}>
        {t('cancel')}
      </Button>
    </FullPageMessage>
  );
}
