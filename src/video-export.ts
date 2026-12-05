import { characterForSticker, clipDuration, drawCharacter } from './character.ts'
import { buildExportFilename, renderComposition, type ExportResult, type PhotoComposition } from './export-engine.ts'
import type { StickerData } from './sticker-data.ts'
import type { Appearance } from './studio-config.ts'

const MIME_TYPES = ['video/mp4;codecs=avc1.420034', 'video/mp4;codecs=avc1']
const FPS = 30

export function videoMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return undefined
  return MIME_TYPES.find(type => MediaRecorder.isTypeSupported(type))
}

export async function looksLikeH264Mp4(blob: Blob) {
  const start = new Uint8Array(await blob.slice(0, 8).arrayBuffer())
  if (String.fromCharCode(...start.subarray(4)) !== 'ftyp') return false
  const bytes = new Uint8Array(await blob.arrayBuffer())
  // An AVC sample entry must have an AVC decoder configuration box.
  for (let i = 8; i + 4 <= bytes.length; i++) {
    if (bytes[i] === 97 && bytes[i + 1] === 118 && bytes[i + 2] === 99 && bytes[i + 3] === 67) return true
  }
  return false
}

export async function renderVideo(
  data: StickerData, appearance: Appearance, format: 'story' | 'feed', distance: string, photo: PhotoComposition | undefined,
  { signal, onProgress }: { signal: AbortSignal; onProgress: (ratio: number) => void },
): Promise<ExportResult> {
  const mimeType = videoMimeType()
  if (!mimeType) throw new Error('Este navegador não oferece gravação local de MP4 H.264. O PNG está disponível.')
  const character = characterForSticker(data.character, Boolean(appearance.preset), Boolean(data.muscleGroups), data.characterPositionExplicit)
  if (!character?.visible) throw new Error('Ative um personagem para exportar o vídeo.')
  signal.throwIfAborted()
  const base = await renderComposition({ ...data, character: null }, appearance, format, photo)
  const canvas = document.createElement('canvas')
  const { width, height } = base
  canvas.width = width
  canvas.height = height
  let stream: MediaStream | undefined
  let recorder: MediaRecorder | undefined
  let frame = 0
  let timeout = 0
  let cancel = () => {}
  let pageVisibility = () => {}
  try {
    signal.throwIfAborted()
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Não foi possível preparar o Canvas de vídeo.')
    const draw = (time: number) => {
      context.drawImage(base, 0, 0)
      drawCharacter(context, character, time * character.speed, width, height)
    }
    draw(0)
    stream = canvas.captureStream(FPS)
    const encoder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 })
    recorder = encoder
    const duration = clipDuration(character.speed)
    const blob = await new Promise<Blob>((resolve, reject) => {
      const chunks: Blob[] = []
      cancel = () => reject(new DOMException('Exportação cancelada.', 'AbortError'))
      pageVisibility = () => { if (document.hidden) cancel() }
      signal.addEventListener('abort', cancel, { once: true })
      document.addEventListener('visibilitychange', pageVisibility)
      encoder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      encoder.onerror = () => reject(new Error('O codificador H.264 do navegador falhou.'))
      encoder.onstop = () => resolve(new Blob(chunks, { type: 'video/mp4' }))
      timeout = window.setTimeout(() => reject(new Error('O codificador excedeu o tempo limite.')), 15_000)
      if (document.hidden) { cancel(); return }
      encoder.start()
      const start = performance.now()
      let lastIndex = 0
      const tick = (now: number) => {
        const time = (now - start) / 1000
        if (time >= duration) {
          onProgress(1)
          encoder.stop()
          return
        }
        const index = Math.floor(time * FPS)
        if (index > lastIndex) {
          draw(index / FPS)
          lastIndex = index
          if (index % 5 === 0) onProgress(time / duration)
        }
        frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    })
    signal.throwIfAborted()
    if (!await looksLikeH264Mp4(blob)) throw new Error('O navegador não retornou um MP4 H.264 válido.')
    signal.throwIfAborted()
    return { blob, width, height, filename: buildExportFilename(distance, format).replace(/\.png$/, '.mp4') }
  } finally {
    cancelAnimationFrame(frame)
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
    document.removeEventListener('visibilitychange', pageVisibility)
    if (recorder) {
      recorder.onstop = recorder.onerror = recorder.ondataavailable = null
      if (recorder.state !== 'inactive') recorder.stop()
    }
    stream?.getTracks().forEach(track => track.stop())
    base.width = base.height = canvas.width = canvas.height = 0
  }
}
