import { ArrowDown,ArrowUp,BookOpen,ChartNoAxesCombined,Crown,FileText,Save,Shield,Trash2,UserRound,Users } from 'lucide-react'
import { useEffect,useMemo,useState } from 'react'
import { PowerHistoryChart } from '../../components/PowerHistoryChart'
import { Button,NativeSelect } from '../../components/ui'
import { createGuestbookEntry,deleteGuestbookEntry,fetchMemberProfile,savePrivateNotes,voteGuestbookEntry,type MemberProfileCommunity } from '../../cloud/cloudClient'
import { db } from '../../db'
import type { Player,StateSnapshot } from '../../types'
import { memberChanges,memberHistory } from './profileStats'
import './member-profile.css'

const exact=new Intl.NumberFormat('en-GB')
const signed=(value:number)=>`${value>0?'+':''}${exact.format(value)}`

export function MemberProfile({token,currentUid,initialUid,players,onBack}:{token:string;currentUid:string;initialUid?:string;players:Player[];onBack:()=>void}){
  const members=useMemo(()=>players.filter(player=>/^\d{8,24}$/.test(player.uid??'')).sort((a,b)=>a.name.localeCompare(b.name)),[players])
  const [selectedUid,setSelectedUid]=useState(initialUid||currentUid),[snapshots,setSnapshots]=useState<StateSnapshot[]>([])
  const [community,setCommunity]=useState<MemberProfileCommunity|null>(null),[notes,setNotes]=useState(''),[message,setMessage]=useState('')
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[saved,setSaved]=useState(false)
  const player=members.find(member=>member.uid===selectedUid)??players.find(member=>member.uid===selectedUid)
  const isOwn=selectedUid===currentUid

  useEffect(()=>{void db.stateSnapshots.toArray().then(setSnapshots)},[])
  useEffect(()=>{
    if(!token||!selectedUid)return
    let live=true
    setCommunity(null);setError(null);setSaved(false)
    void fetchMemberProfile(token,selectedUid).then(data=>{if(live){setCommunity(data);setNotes(data.privateNotes??'')}}).catch(reason=>{if(live)setError(reason instanceof Error?reason.message:'Profile could not be loaded.')})
    return()=>{live=false}
  },[selectedUid,token])

  const history=useMemo(()=>memberHistory(selectedUid,snapshots),[selectedUid,snapshots])
  const changes=player?memberChanges(player,history):{power:0,kills:0,level:0}
  const run=async(task:()=>Promise<void>)=>{setBusy(true);setError(null);try{await task()}catch(reason){setError(reason instanceof Error?reason.message:'The request failed.')}finally{setBusy(false)}}
  const saveNotes=()=>void run(async()=>{const result=await savePrivateNotes(token,notes);setNotes(result.notes);setSaved(true)})
  const post=()=>{if(!message.trim())return;void run(async()=>{const result=await createGuestbookEntry(token,selectedUid,message);setCommunity(value=>value?{...value,entries:[result.entry,...value.entries]}:value);setMessage('')})}
  const vote=(id:string,current:-1|0|1,next:-1|1)=>void run(async()=>{const result=await voteGuestbookEntry(token,id,current===next?0:next);setCommunity(value=>value?{...value,entries:value.entries.map(entry=>entry.id===id?{...entry,...result}:entry)}:value)})
  const remove=(id:string)=>void run(async()=>{await deleteGuestbookEntry(token,id);setCommunity(value=>value?{...value,entries:value.entries.filter(entry=>entry.id!==id)}:value)})

  return <main className="member-profile-shell">
    <header className="member-profile-toolbar">
      <Button variant="ghost" onClick={onBack}>Back</Button>
      <label><span>View member</span><NativeSelect value={selectedUid} onChange={event=>setSelectedUid(event.target.value)}>{members.map(member=><option key={member.uid} value={member.uid}>{member.name}</option>)}</NativeSelect></label>
    </header>
    {error&&<div className="profile-error" role="alert">{error}</div>}
    {!player?<section className="profile-panel profile-empty">This profile is not available in the current alliance roster.</section>:<>
      <section className="profile-hero">
        <div className="profile-avatar"><UserRound/></div>
        <div><p className="eyebrow">Alliance member profile</p><h2>{player.name}</h2><p>{player.allianceRank??'Member'}</p></div>
        {isOwn&&<span className="profile-own"><Shield/>Your profile</span>}
      </section>
      <section className="profile-stat-grid">
        <article><Crown/><span>Combat Power<strong>{exact.format(player.totalPower)}</strong><small>{signed(changes.power)} in history</small></span></article>
        <article><ChartNoAxesCombined/><span>Total Kills<strong>{player.totalKills==null?'—':exact.format(player.totalKills)}</strong><small>{signed(changes.kills)} in history</small></span></article>
        <article><Shield/><span>HQ Level<strong>{player.mainBuildingLevel??'—'}</strong><small>{signed(changes.level)} in history</small></span></article>
        <article><Users/><span>Alliance Rank<strong>{player.allianceRank??'—'}</strong><small>{history.length} recorded updates</small></span></article>
      </section>
      <section className="profile-panel profile-history"><header><ChartNoAxesCombined/><div><h3>Power history</h3><p>Values recorded with alliance and State updates.</p></div></header>{history.length?<PowerHistoryChart name={player.name} points={history}/>:<div className="profile-empty">No historical captures are available for this member yet.</div>}</section>
      <div className="profile-columns">
        {isOwn&&<section className="profile-panel profile-notes"><header><FileText/><div><h3>My Notes</h3><p>Private to your account. Other members and guests cannot read this.</p></div></header><textarea value={notes} maxLength={10000} onChange={event=>{setNotes(event.target.value);setSaved(false)}} placeholder="Write your personal notes…"/><footer><small>{saved?'Saved securely.':`${notes.length.toLocaleString()} / 10,000`}</small><Button disabled={busy} onClick={saveNotes}><Save/>Save notes</Button></footer></section>}
        <section className={`profile-panel profile-guestbook ${isOwn?'':'profile-guestbook-wide'}`}><header><BookOpen/><div><h3>Guestbook</h3><p>Alliance members can leave a message and vote.</p></div></header><div className="guestbook-compose"><textarea value={message} maxLength={1000} onChange={event=>setMessage(event.target.value)} placeholder={`Write on ${player.name}'s wall…`}/><Button disabled={busy||!message.trim()} onClick={post}>Post message</Button></div><div className="guestbook-list">{community?.entries.map(entry=><article key={entry.id}><div className="guestbook-votes"><button className={entry.ownVote===1?'active':''} onClick={()=>vote(entry.id,entry.ownVote,1)} aria-label="Upvote"><ArrowUp/></button><strong>{entry.score}</strong><button className={entry.ownVote===-1?'active down':''} onClick={()=>vote(entry.id,entry.ownVote,-1)} aria-label="Downvote"><ArrowDown/></button></div><div><header><strong>{entry.authorName}</strong><time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString()}</time>{entry.canDelete&&<button onClick={()=>remove(entry.id)} aria-label="Delete guestbook message"><Trash2/></button>}</header><p>{entry.message}</p></div></article>)}{community&&!community.entries.length&&<div className="profile-empty">No messages yet. Be the first to sign this guestbook.</div>}</div></section>
      </div>
    </>}
  </main>
}
