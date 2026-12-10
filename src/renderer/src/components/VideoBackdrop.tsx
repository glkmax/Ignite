import { useEffect, useRef, useState } from 'react'
import type { Phase } from '@shared/ipc'
import { VideoSync, type VideoMode } from '../lib/video-sync'
import { useLauncher } from '../store/launcher'

const SRC = './media/bg.mp4'
const POSTER = './media/bg.jpg'

function modeFor(phase: Phase | undefined): VideoMode {
  switch (phase) {
    case 'downloading':
    case 'paused':
    case 'error':
      return 'track'
    case 'postInstall':
    case 'ready':
      return 'finish'
    default:
      return 'loop'
  }
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const on = (): void => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

/** O filme de fundo. Não re-renderiza com o progresso: o progresso vai direto para o VideoSync. */
export function VideoBackdrop(): React.JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null)
  const syncRef = useRef<VideoSync | null>(null)
  const phase = useLauncher((s) => s.state?.phase)
  const reduced = useReducedMotion()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (reduced || !videoRef.current) return
    const sync = new VideoSync(videoRef.current)
    syncRef.current = sync
    sync.setTarget(useLauncher.getState().progress?.fraction ?? 0)
    sync.setMode(modeFor(useLauncher.getState().state?.phase))
    const unsub = useLauncher.subscribe((s, prev) => {
      if (s.progress !== prev.progress) sync.setTarget(s.progress?.fraction ?? 0)
    })
    return () => {
      unsub()
      sync.destroy()
      syncRef.current = null
    }
  }, [reduced])

  useEffect(() => {
    syncRef.current?.setMode(modeFor(phase))
  }, [phase])

  if (reduced || failed) {
    return <img className="filme" src={POSTER} alt="" width={1920} height={1080} decoding="async" />
  }
  return (
    <video
      ref={videoRef}
      className="filme"
      src={SRC}
      poster={POSTER}
      muted
      playsInline
      preload="auto"
      disablePictureInPicture
      aria-hidden="true"
      onError={() => setFailed(true)}
    />
  )
}
