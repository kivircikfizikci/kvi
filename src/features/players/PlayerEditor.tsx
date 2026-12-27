import { useEffect, useState } from 'react'
import { Button, Input, Modal, NativeSelect } from '../../components/ui'
import type { AllianceRank, Player } from '../../types'
import { PlayerSexIcon } from './PlayerSexIcon'

export function PlayerEditor({ open, onOpenChange, player, onSave }: {
  open: boolean
  onOpenChange: (value: boolean) => void
  player: Player | null
  onSave: (player: Player) => void
}) {
  const [name, setName] = useState('')
  const [rank, setRank] = useState<AllianceRank>('R1')
  const [power, setPower] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || !player) return
    setName(player.name)
    setRank(player.allianceRank ?? 'R1')
    setPower(player.totalPower ? String(player.totalPower / 1_000_000) : '')
    setNotes(player.notes)
    setError('')
  }, [open, player])

  if (!player) return null
  function save() {
    if (!player) return
    const millions = Number(power.trim().replace(',', '.'))
    if (!name.trim()) return setError('Player name is required.')
    if (!Number.isFinite(millions) || millions < 0) return setError('Enter a valid total power in millions. Example: 65.3')
    onSave({ ...player, name: name.trim(), allianceRank: rank, notes, totalPower: Math.round(millions * 1_000_000) })
    onOpenChange(false)
  }

  return <Modal open={open} onOpenChange={onOpenChange} title={`Edit ${player.name}`}>
    <div className="editor-grid member-editor">
      <section>
        {player.uid && <div className="form-2">
          <label>User ID<Input disabled value={player.uid} /></label>
          <label>Main Building Level<Input disabled value={player.mainBuildingLevel ?? 'Unknown'} /></label>
        </div>}
        <div className="form-2">
          <label>Name<Input value={name} onChange={event => setName(event.target.value)} /></label>
          <label>Alliance rank<NativeSelect value={rank} onChange={event => setRank(event.target.value as AllianceRank)}>
            {(['R5', 'R4', 'R3', 'R2', 'R1'] as const).map(value => <option key={value}>{value}</option>)}
          </NativeSelect></label>
        </div>
        {player.uid && <div className="game-managed-field">
          <span>Gender</span>
          <strong><PlayerSexIcon sex={player.sex} />{player.sex === 1 ? 'Male' : player.sex === 2 ? 'Female' : 'Not provided'}</strong>
          <small>Read-only game data</small>
        </div>}
        <label>Total power (M)<Input inputMode="decimal" value={power} placeholder="e.g. 65.3" onChange={event => setPower(event.target.value)} /></label>
        <p className="form-hint">Game sync updates name, rank, building level, gender and total power by User ID.</p>
        <label>Notes<textarea className="input textarea" value={notes} onChange={event => setNotes(event.target.value)} /></label>
      </section>
    </div>
    {error && <p className="form-error">{error}</p>}
    <div className="actions">
      <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button onClick={save}>Save player</Button>
    </div>
  </Modal>
}
