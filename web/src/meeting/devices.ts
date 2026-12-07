import {
  createLocalTracks,
  type LocalTrack,
  type LocalVideoTrack,
  Track,
  VideoPresets,
} from 'livekit-client';
import { useEffect, useState } from 'react';

/** What the person chose before joining; the room starts with it. */
export interface MediaChoices {
  micOn: boolean;
  cameraOn: boolean;
  /** Empty: the browser's default device. */
  audioDeviceId: string;
  videoDeviceId: string;
}

export const DEFAULT_CHOICES: MediaChoices = {
  micOn: true,
  cameraOn: true,
  audioDeviceId: '',
  videoDeviceId: '',
};

/** 720p camera, as the Android app publishes (simulcast adds the smaller layers). */
export const CAMERA_RESOLUTION = VideoPresets.h720.resolution;

export type DeviceProblem = 'blocked' | 'insecure' | null;

/** Camera and microphone can only be opened on HTTPS or localhost. */
export const canUseDevices = () =>
  globalThis.isSecureContext === true && globalThis.navigator?.mediaDevices !== undefined;

/**
 * Opens the chosen camera and microphone for the pre-join preview, and closes them again when
 * the choices change or the page leaves. Opening them here also asks for the permission once,
 * before joining.
 */
export function usePreviewTracks(choices: MediaChoices): {
  video: LocalVideoTrack | null;
  problem: DeviceProblem;
  /** Changes whenever devices were opened: device names are only readable after that. */
  generation: number;
} {
  const [video, setVideo] = useState<LocalVideoTrack | null>(null);
  const [problem, setProblem] = useState<DeviceProblem>(null);
  const [generation, setGeneration] = useState(0);
  const { micOn, cameraOn, audioDeviceId, videoDeviceId } = choices;

  useEffect(() => {
    if (!canUseDevices()) {
      setProblem('insecure');
      return;
    }
    if (!micOn && !cameraOn) return;
    let active = true;
    let opened: LocalTrack[] = [];
    createLocalTracks({
      audio: micOn ? { deviceId: audioDeviceId || undefined } : false,
      video: cameraOn
        ? { deviceId: videoDeviceId || undefined, resolution: CAMERA_RESOLUTION }
        : false,
    })
      .then((tracks) => {
        if (!active) {
          for (const track of tracks) track.stop();
          return;
        }
        opened = tracks;
        setProblem(null);
        setVideo(
          (tracks.find((track) => track.kind === Track.Kind.Video) as LocalVideoTrack) ?? null,
        );
        setGeneration((value) => value + 1);
      })
      .catch(() => {
        if (active) setProblem('blocked');
      });
    return () => {
      active = false;
      for (const track of opened) track.stop();
      setVideo(null);
    };
  }, [micOn, cameraOn, audioDeviceId, videoDeviceId]);

  return { video, problem, generation };
}

/** The cameras or microphones of this computer; re-read when devices change. */
export function useDevices(kind: 'audioinput' | 'videoinput', generation: number) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `generation` re-reads the list once permission made the device names readable
  useEffect(() => {
    const media = globalThis.navigator?.mediaDevices;
    if (!media) return;
    let active = true;
    const read = () =>
      media
        .enumerateDevices()
        .then((all) => {
          if (active) setDevices(all.filter((d) => d.kind === kind && d.deviceId !== ''));
        })
        .catch(() => undefined);
    void read();
    media.addEventListener('devicechange', read);
    return () => {
      active = false;
      media.removeEventListener('devicechange', read);
    };
  }, [kind, generation]);
  return devices;
}
