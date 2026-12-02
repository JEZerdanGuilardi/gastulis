import { CheckCircle2, Smartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { celebrate } from '../components/fx'
import { QrShow, Receiver } from '../components/qr'
import { Button, Card, PageHeader, SectionTitle, Segmented } from '../components/ui'
import { useDerived } from '../lib/derive'
import type { Rates } from '../lib/rates'
import { useData } from '../lib/store'
import { applyPhoneEntries, buildSnapshot, encodePayload, type PhoneBatch } from '../lib/sync'

export function Sync({ rates, onPhoneMode }: { rates: Rates | null; onPhoneMode: () => void }) {
  const { data, actions } = useData()
  const d = useDerived(data, rates)
  const [tab, setTab] = useState<'recv' | 'send'>('recv')
  const [result, setResult] = useState<{ added: number; skipped: number; thought: number } | null>(null)
  const [snapPayload, setSnapPayload] = useState('')
  const [scanKey, setScanKey] = useState(0)

  useEffect(() => {
    if (tab === 'send') encodePayload({ v: 1, kind: 'snapshot', snap: buildSnapshot(data, d.rate) }).then(setSnapPayload)
  }, [tab, data, d.rate])

  const onPayload = (obj: unknown) => {
    const b = obj as PhoneBatch
    if (b?.kind !== 'entries' || !Array.isArray(b.e)) {
      alert('Ese QR no tiene movimientos del celular')
      return
    }
    const r = applyPhoneEntries(data, b.e, b.th ?? [])
    if (r.added > 0 || r.thought > 0) actions.importData(r.data)
    setResult({ added: r.added, skipped: r.skipped, thought: r.thought })
    if (r.added === 0 && r.thought > 0) celebrate({ kind: 'neutral', title: 'Pensándolo actualizado', subtitle: `${r.thought} compra${r.thought > 1 ? 's' : ''} del celular` })
    else if (r.added > 0) celebrate({ kind: 'income', title: `¡${r.added} movimiento${r.added > 1 ? 's' : ''} del celular!`, subtitle: r.skipped ? `${r.skipped} ya estaban cargados` : undefined })
    else celebrate({ kind: 'neutral', title: 'Nada nuevo', subtitle: 'Esos movimientos ya estaban cargados' })
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Celular" />
      <Segmented
        value={tab}
        onChange={(t) => {
          setTab(t)
          setResult(null)
        }}
        options={[
          { value: 'recv', label: '📥 Recibir' },
          { value: 'send', label: '📤 Mandar resumen' },
        ]}
      />

      {tab === 'recv' ? (
        <Card className="space-y-3">
          <SectionTitle>Recibir lo que anotaste en el celular</SectionTitle>
          <p className="text-sm text-mute">
            En el celular tocá <b>Pasar a la compu</b> y mostrale el QR a la cámara. Si son varios, se leen solos uno tras otro. Escanear dos veces no duplica nada.
          </p>
          {result ? (
            <div className="space-y-3 text-center">
              <CheckCircle2 size={48} className="mx-auto text-accent" />
              <div className="text-lg font-semibold">
                {result.added > 0 ? `Se agregaron ${result.added} movimiento${result.added > 1 ? 's' : ''}` : result.thought > 0 ? 'Sin movimientos nuevos' : 'No había nada nuevo'}
              </div>
              {result.skipped > 0 && <div className="text-sm text-mute">{result.skipped} ya estaban cargados (no se duplicaron)</div>}
              {result.thought > 0 && (
                <div className="text-sm text-mute">
                  {result.thought} compra{result.thought > 1 ? 's' : ''} de ¿Lo compro? actualizada{result.thought > 1 ? 's' : ''} en Pensándolo
                </div>
              )}
              <div className="text-sm text-mute">
                Ahora en el celular tocá <b>Listo, ya lo pasé</b>.
              </div>
              <Button
                variant="soft"
                onClick={() => {
                  setResult(null)
                  setScanKey((k) => k + 1)
                }}
              >
                Escanear otro
              </Button>
            </div>
          ) : (
            <Receiver key={scanKey} onPayload={onPayload} />
          )}
        </Card>
      ) : (
        <Card className="space-y-3">
          <SectionTitle>Mandar resumen al celular</SectionTitle>
          <p className="text-sm text-mute">
            En el celular tocá <b>Escanear resumen</b>. Le pasa tu patrimonio, dólares, rulitos abiertos, tus cuentas/categorías y los números de ¿Lo compro? (libre del mes, topes y Pensándolo).
          </p>
          {snapPayload ? <QrShow payload={snapPayload} /> : <div className="py-10 text-center text-mute">Armando el código…</div>}
        </Card>
      )}

      <Card className="flex items-center justify-between gap-3">
        <div className="text-sm">
          <div className="font-semibold">¿Estás en el celular?</div>
          <div className="text-mute">Pasá a la pantalla simple para anotar rápido.</div>
        </div>
        <Button size="sm" variant="soft" onClick={onPhoneMode}>
          <Smartphone size={16} /> Modo celular
        </Button>
      </Card>
    </div>
  )
}
