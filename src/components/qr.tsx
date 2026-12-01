import jsQR from 'jsqr'
import { Camera, ClipboardPaste, Copy, Share2 } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { ChunkCollector, decodePayload, splitChunks } from '../lib/sync'
import { Button, cx } from './ui'

/* ---------- Mostrar QR (uno o varios que van rotando) ---------- */
export function QrShow({ payload, caption }: { payload: string; caption?: string }) {
  const [imgs, setImgs] = useState<string[]>([])
  const [i, setI] = useState(0)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let alive = true
    const parts = splitChunks(payload, 450)
    Promise.all(parts.map((p) => QRCode.toDataURL(p, { errorCorrectionLevel: 'M', margin: 2, width: 360, color: { dark: '#000000', light: '#ffffff' } }))).then(
      (r) => alive && (setImgs(r), setI(0)),
    )
    return () => {
      alive = false
    }
  }, [payload])

  useEffect(() => {
    if (imgs.length < 2) return
    const id = setInterval(() => setI((x) => (x + 1) % imgs.length), 1300)
    return () => clearInterval(id)
  }, [imgs.length])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payload)
    } catch {
      // Sin https no hay portapapeles moderno: método clásico
      const ta = document.createElement('textarea')
      ta.value = payload
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const share = () => navigator.share?.({ title: 'Gastulis', text: payload }).catch(() => {})

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="rounded-2xl bg-white p-2 shadow-xl">{imgs[i] ? <img src={imgs[i]} alt="Código QR" className="h-64 w-64 md:h-72 md:w-72" /> : <div className="h-64 w-64" />}</div>
      {imgs.length > 1 && (
        <div className="flex items-center gap-1.5">
          {imgs.map((_, k) => (
            <span key={k} className={cx('h-2 w-2 rounded-full', k === i ? 'bg-accent' : 'bg-line')} />
          ))}
          <span className="ml-1 text-xs text-mute">
            Parte {i + 1} de {imgs.length} · mantené el celu quieto hasta que lea todas
          </span>
        </div>
      )}
      {caption && <p className="text-center text-sm text-mute">{caption}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="sm" variant="soft" onClick={copy}>
          <Copy size={14} /> {copied ? '¡Copiado!' : 'Copiar código'}
        </Button>
        {'share' in navigator && (
          <Button size="sm" variant="soft" onClick={share}>
            <Share2 size={14} /> Compartir (WhatsApp…)
          </Button>
        )}
      </div>
    </div>
  )
}

/* ---------- Escáner con cámara ---------- */
export function Scanner({ onText, active = true }: { onText: (t: string) => void; active?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const cb = useRef(onText)
  cb.current = onText
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!active) return
    let stream: MediaStream | null = null
    let raf = 0
    let alive = true
    let last = ''
    let lastAt = 0
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErr('Este navegador no deja usar la cámara acá (necesita https). Usá "Pegar código".')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
        if (!alive) return stream.getTracks().forEach((t) => t.stop())
        const v = video.current!
        v.srcObject = stream
        await v.play()
        const tick = () => {
          if (!alive) return
          const c = canvas.current
          if (c && v.readyState >= 2) {
            const scale = Math.min(1, 720 / v.videoWidth)
            c.width = Math.round(v.videoWidth * scale)
            c.height = Math.round(v.videoHeight * scale)
            const ctx = c.getContext('2d', { willReadFrequently: true })!
            ctx.drawImage(v, 0, 0, c.width, c.height)
            const img = ctx.getImageData(0, 0, c.width, c.height)
            const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
            if (code?.data && (code.data !== last || Date.now() - lastAt > 2000)) {
              last = code.data
              lastAt = Date.now()
              cb.current(code.data)
            }
          }
          raf = requestAnimationFrame(tick)
        }
        tick()
      } catch (e) {
        const name = (e as Error).name
        setErr(name === 'NotAllowedError' ? 'No diste permiso para la cámara. Habilitalo en el navegador o usá "Pegar código".' : 'No se pudo abrir la cámara. Probá "Pegar código".')
      }
    }
    start()
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [active])

  if (err) return <div className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-200">{err}</div>
  return (
    <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-black">
      <video ref={video} playsInline muted className="h-full w-full object-cover" />
      <canvas ref={canvas} className="hidden" />
      <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-accent/80 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />
      <div className="absolute inset-x-0 bottom-2 flex justify-center">
        <span className="flex items-center gap-1 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
          <Camera size={12} /> Apuntá al código QR
        </span>
      </div>
    </div>
  )
}

/* ---------- Recibir: cámara + pegar código, junta partes y decodifica ---------- */
export function Receiver({ onPayload }: { onPayload: (obj: unknown) => void }) {
  const collector = useRef(new ChunkCollector())
  const [progress, setProgress] = useState<{ have: number; total: number } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [mode, setMode] = useState<'camera' | 'paste'>('camera')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const handle = async (t: string) => {
    if (busy) return
    const r = collector.current.add(t)
    if (r.error) return setMsg(r.error)
    setMsg(null)
    setProgress({ have: r.have, total: r.total })
    if (r.done && r.payload) {
      setBusy(true)
      try {
        onPayload(await decodePayload(r.payload))
      } catch (e) {
        setMsg((e as Error).message)
        collector.current = new ChunkCollector()
        setProgress(null)
      } finally {
        setBusy(false)
      }
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-center gap-2">
        <Button size="sm" variant={mode === 'camera' ? 'primary' : 'soft'} onClick={() => setMode('camera')}>
          <Camera size={14} /> Cámara
        </Button>
        <Button size="sm" variant={mode === 'paste' ? 'primary' : 'soft'} onClick={() => setMode('paste')}>
          <ClipboardPaste size={14} /> Pegar código
        </Button>
      </div>
      {mode === 'camera' ? (
        <Scanner onText={handle} active={!busy} />
      ) : (
        <div className="space-y-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Pegá acá el código que empieza con G1…"
            className="h-28 w-full rounded-xl border border-line bg-bg p-3 font-mono text-xs text-ink outline-none focus:border-accent"
          />
          <Button className="w-full" onClick={() => handle(text)} disabled={!text.trim()}>
            Leer código
          </Button>
        </div>
      )}
      {progress && progress.total > 1 && progress.have < progress.total && (
        <div className="text-center text-sm text-accent">
          Leídas {progress.have} de {progress.total} partes…
        </div>
      )}
      {msg && <div className="rounded-xl bg-neg/10 p-2 text-center text-sm text-neg">{msg}</div>}
    </div>
  )
}
