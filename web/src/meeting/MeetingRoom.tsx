import {
  isTrackReference,
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  type TrackReferenceOrPlaceholder,
  useConnectionState,
  useIsMuted,
  useIsSpeaking,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
  useTrackToggle,
  VideoTrack,
} from '@livekit/components-react';
import {
  AudioPresets,
  ConnectionState,
  type DisconnectReason,
  type RoomOptions,
  Track,
} from 'livekit-client';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { errorMessageKey } from '../api/errors';
import type { Admission } from '../api/types';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { LanguageToggle } from '../components/LanguageToggle';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { inviteLink } from '../meeting-code';
import { useSession } from '../session/session';
import { CAMERA_RESOLUTION, type MediaChoices } from './devices';
import { galleryPage } from './gallery-layout';
import { type LeaveReason, leaveReasonOf } from './join-flow';
import { type Lobby, LobbyPanel, LobbyToggle, useLobby } from './LobbyPanel';
import { RoundToggle } from './PreJoin';

/**
 * Room settings (docs/ARCHITECTURE.md, ADR 004): adaptive stream and dynacast on (the SDK
 * defaults are off), simulcast, speech audio, 720p camera.
 */
const ROOM_OPTIONS: RoomOptions = {
  adaptiveStream: true,
  dynacast: true,
  publishDefaults: { simulcast: true, audioPreset: AudioPresets.speech },
  videoCaptureDefaults: { resolution: CAMERA_RESOLUTION },
  audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
};

/** The meeting room: connects to LiveKit with the API's token and shows the call. */
export function MeetingRoom({
  admission,
  choices,
  onLeft,
}: {
  admission: Admission;
  choices: MediaChoices;
  onLeft: (reason: LeaveReason) => void;
}) {
  const { meeting, member, livekit } = admission;
  // Fixed at join time: changing them later would reopen the devices.
  const [media] = useState(() => {
    const muted = meeting.options.muteOnEntry && member.role !== 'host';
    return {
      audio: choices.micOn && !muted ? { deviceId: choices.audioDeviceId || undefined } : false,
      video: choices.cameraOn
        ? { deviceId: choices.videoDeviceId || undefined, resolution: CAMERA_RESOLUTION }
        : false,
    } as const;
  });

  return (
    <LiveKitRoom
      className="room"
      serverUrl={livekit.url}
      token={livekit.token}
      connect
      audio={media.audio}
      video={media.video}
      options={ROOM_OPTIONS}
      onDisconnected={(reason?: DisconnectReason) => onLeft(leaveReasonOf(reason))}
    >
      <RoomAudioRenderer />
      <RoomView admission={admission} onLeft={onLeft} />
    </LiveKitRoom>
  );
}

function RoomView({
  admission,
  onLeft,
}: {
  admission: Admission;
  onLeft: (reason: LeaveReason) => void;
}) {
  const { t } = useI18n();
  const connection = useConnectionState();
  const isStaff = admission.member.role === 'host' || admission.member.role === 'cohost';
  const lobby = useLobby(isStaff ? admission.meeting.id : null);
  const screenShares = useTracks([Track.Source.ScreenShare], { onlySubscribed: false });

  return (
    <div className="room__frame">
      <TopBar admission={admission} lobby={lobby} />
      {connection === ConnectionState.Reconnecting && (
        <div className="room__banner" role="status">
          <Icon name="wifiOff" size={18} /> {t('reconnecting')}
        </div>
      )}
      <div className="room__body">
        <main className="room__main">
          {connection === ConnectionState.Connecting ? (
            <div className="room__connecting" role="status">
              <span className="spinner" /> {t('connecting')}
            </div>
          ) : screenShares[0] ? (
            <Presentation screen={screenShares[0]} />
          ) : (
            <Gallery />
          )}
        </main>
        <LobbyPanel lobby={lobby} />
      </div>
      <StartAudio label={t('startAudio')} className="button button--primary room__start-audio" />
      <ControlBar admission={admission} onLeft={onLeft} />
    </div>
  );
}

function TopBar({ admission, lobby }: { admission: Admission; lobby: Lobby }) {
  const { t } = useI18n();
  const participants = useParticipants();
  const elapsed = useElapsed();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteLink(admission.meeting.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the link is still in the address bar of the join page.
    }
  }

  return (
    <header className="room__top">
      <div className="room__title">
        <span className="room__name">{admission.meeting.title}</span>
        <span className="room__meta">
          <span className="room__timer">{elapsed}</span>
          <span>
            <span className="visually-hidden">
              {t('participants', { count: participants.length })}
            </span>
            <span aria-hidden="true">
              <Icon name="group" size={16} /> {participants.length}
            </span>
          </span>
        </span>
      </div>
      <div className="row room__actions">
        <LobbyToggle lobby={lobby} />
        <button type="button" className="pill pill--dark" onClick={() => void copy()}>
          <Icon name={copied ? 'check' : 'link'} size={18} />
          <span aria-live="polite">{copied ? t('inviteLinkCopied') : t('copyInviteLink')}</span>
        </button>
        <LanguageToggle onDark />
      </div>
    </header>
  );
}

/** `12:34`, or `1:02:03` after an hour, counted from when this page joined. */
function useElapsed(): string {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.floor((now - start) / 1000);
  const hours = Math.floor(seconds / 3600);
  const mm = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function Gallery() {
  const { t } = useI18n();
  const tiles = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }], {
    onlySubscribed: false,
  });
  const [requested, setRequested] = useState(0);
  const layout = galleryPage(tiles.length, requested);
  const shown = tiles.slice(layout.start, layout.end);

  return (
    <div className="gallery">
      <div
        className="gallery__grid"
        style={{ '--columns': layout.columns, '--rows': layout.rows } as CSSProperties}
      >
        {shown.map((tile) => (
          <ParticipantTile key={tile.participant.identity} tile={tile} />
        ))}
      </div>
      {layout.pages > 1 && (
        <div className="gallery__pager">
          <button
            type="button"
            className="round round--small"
            aria-label={t('previousPage')}
            disabled={layout.page === 0}
            onClick={() => setRequested(layout.page - 1)}
          >
            <Icon name="arrowBack" size={20} />
          </button>
          <span>{t('pageOf', { page: layout.page + 1, pages: layout.pages })}</span>
          <button
            type="button"
            className="round round--small round--flip"
            aria-label={t('nextPage')}
            disabled={layout.page >= layout.pages - 1}
            onClick={() => setRequested(layout.page + 1)}
          >
            <Icon name="arrowBack" size={20} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Someone shares their screen: the screen large, the cameras in a strip beside it. */
function Presentation({ screen }: { screen: TrackReferenceOrPlaceholder }) {
  const { t } = useI18n();
  const cameras = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }], {
    onlySubscribed: false,
  });
  return (
    <div className="presentation">
      <div className="presentation__screen">
        {isTrackReference(screen) && <VideoTrack trackRef={screen} />}
        <span className="tile__label">
          {t('presenting', { name: screen.participant.name || screen.participant.identity })}
        </span>
      </div>
      <div className="presentation__strip">
        {cameras.slice(0, 4).map((tile) => (
          <ParticipantTile key={tile.participant.identity} tile={tile} />
        ))}
      </div>
    </div>
  );
}

function ParticipantTile({ tile }: { tile: TrackReferenceOrPlaceholder }) {
  const { t } = useI18n();
  const { participant } = tile;
  const speaking = useIsSpeaking(participant);
  const micMuted = useIsMuted({ participant, source: Track.Source.Microphone });
  const cameraMuted = useIsMuted(tile);
  const name = participant.name || participant.identity;
  const label = participant.isLocal ? t('you', { name }) : name;
  const role = participant.attributes.role;
  const showVideo = isTrackReference(tile) && !cameraMuted;

  return (
    <div className={speaking ? 'tile tile--speaking' : 'tile'}>
      {showVideo ? (
        <VideoTrack trackRef={tile} className={participant.isLocal ? 'mirrored' : undefined} />
      ) : (
        <div className="tile__avatar" aria-hidden="true">
          {initials(name)}
        </div>
      )}
      <span className="tile__label">
        {micMuted && (
          <span className="tile__mic-off" role="img" aria-label={t('micOffBadge')}>
            <Icon name="micOff" size={14} />
          </span>
        )}
        {label}
        {role === 'host' && <span className="tile__role">{t('roleHost')}</span>}
        {role === 'cohost' && <span className="tile__role">{t('roleCohost')}</span>}
      </span>
    </div>
  );
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts.slice(0, 1);
  return letters.map((part) => [...(part ?? '')][0]?.toUpperCase() ?? '').join('') || '?';
}

function ControlBar({
  admission,
  onLeft,
}: {
  admission: Admission;
  onLeft: (reason: LeaveReason) => void;
}) {
  const { t } = useI18n();
  const room = useRoomContext();
  const { api } = useSession();
  const { isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  const mic = useTrackToggle({ source: Track.Source.Microphone });
  const camera = useTrackToggle({ source: Track.Source.Camera });
  const [shareError, setShareError] = useState(false);
  const screen = useTrackToggle({
    source: Track.Source.ScreenShare,
    onDeviceError: () => setShareError(true),
  });
  const [confirming, setConfirming] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<MessageKey | null>(null);
  const isHost = admission.member.role === 'host';

  async function endForEveryone() {
    setEnding(true);
    setEndError(null);
    try {
      await api.endMeeting(admission.meeting.id);
    } catch (error) {
      setEnding(false);
      setConfirming(false);
      setEndError(errorMessageKey(error));
      return;
    }
    // The API deletes the room, which disconnects everyone; leave now without waiting for it.
    onLeft('ended');
    await room.disconnect();
  }

  return (
    <footer className="room__controls">
      {(shareError || endError) && (
        <p className="room__toast" role="status">
          {endError ? t(endError) : t('screenShareFailed')}
        </p>
      )}
      <div className="room__buttons">
        <RoundToggle
          on={isMicrophoneEnabled}
          icon={isMicrophoneEnabled ? 'mic' : 'micOff'}
          label={isMicrophoneEnabled ? t('turnMicOff') : t('turnMicOn')}
          onClick={() => void mic.toggle()}
          disabled={mic.pending}
        />
        <RoundToggle
          on={isCameraEnabled}
          icon={isCameraEnabled ? 'videocam' : 'videocamOff'}
          label={isCameraEnabled ? t('turnCameraOff') : t('turnCameraOn')}
          onClick={() => void camera.toggle()}
          disabled={camera.pending}
        />
        {admission.meeting.options.allowScreenShare && (
          <button
            type="button"
            className={isScreenShareEnabled ? 'round round--active' : 'round round--plain'}
            aria-label={isScreenShareEnabled ? t('stopSharing') : t('shareScreen')}
            aria-pressed={isScreenShareEnabled}
            title={isScreenShareEnabled ? t('stopSharing') : t('shareScreen')}
            onClick={() => {
              setShareError(false);
              void screen.toggle();
            }}
            disabled={screen.pending}
          >
            <Icon name="screenShare" />
          </button>
        )}
        <button
          type="button"
          className="round round--leave"
          aria-label={t('leave')}
          title={t('leave')}
          onClick={() => void room.disconnect()}
        >
          <Icon name="callEnd" />
        </button>
        {isHost && (
          <Button variant="danger" small onClick={() => setConfirming(true)}>
            {t('endForEveryone')}
          </Button>
        )}
      </div>
      {confirming && (
        <ConfirmDialog
          title={t('endConfirmTitle')}
          body={t('endConfirmBody')}
          confirm={t('endMeeting')}
          dismiss={t('stay')}
          busy={ending}
          onConfirm={() => void endForEveryone()}
          onDismiss={() => setConfirming(false)}
        />
      )}
    </footer>
  );
}

function ConfirmDialog({
  title,
  body,
  confirm,
  dismiss,
  busy,
  onConfirm,
  onDismiss,
}: {
  title: string;
  body: string;
  confirm: string;
  dismiss: string;
  busy: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
  }, []);
  return (
    <dialog ref={ref} className="dialog" aria-labelledby={titleId} onCancel={onDismiss}>
      <h2 id={titleId}>{title}</h2>
      <p>{body}</p>
      <div className="row dialog__actions">
        <Button variant="secondary" onClick={onDismiss} disabled={busy}>
          {dismiss}
        </Button>
        <Button variant="danger" onClick={onConfirm} loading={busy}>
          {confirm}
        </Button>
      </div>
    </dialog>
  );
}
