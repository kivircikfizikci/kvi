import { readFile } from 'node:fs/promises'

const API='https://kvi-planner-cloud-api.graciousdrive32.chatgpt.site'
const args=process.argv.slice(2)
const value=(name)=>{const index=args.indexOf(name);return index>=0?args[index+1]:''}
const uid=value('--uid')
const archives=args.flatMap((item,index)=>item==='--archive'?[args[index+1]]:[])
const apply=args.includes('--apply')
if(!/^\d{8,24}$/.test(uid)||!archives.length)throw new Error('Use --uid and at least one --archive path.')

async function api(path,init={}){
  const response=await fetch(`${API}${path}`,init),body=await response.json().catch(()=>null)
  if(!response.ok)throw new Error(body?.error??`API request failed (${response.status}).`)
  return body
}
const auth=await api('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid})})
if(auth.role!=='r4'&&auth.role!=='r5')throw new Error('The selected UID is not currently an R4/R5 officer.')
const headers={Authorization:`Bearer ${auth.token}`}
const remote=await api('/api/state',{headers})
if(!remote.state||!Array.isArray(remote.state.stateSnapshots))throw new Error('Cloud State history is unavailable.')

const repairs=[]
for(const archivePath of archives){
  const archive=JSON.parse(await readFile(archivePath,'utf8'))
  const candidates=Object.values(archive.sources??{}).flatMap(source=>(source.messages??[]).flatMap(message=>{
    const rows=message?.payload?.serverRanking
    return Array.isArray(rows)&&rows.length&&rows.every(row=>row?.uid&&row?.name&&Number.isInteger(row?.rank)&&Number.isFinite(row?.power)&&Number.isInteger(row?.lv))?[rows]:[]
  }))
  const ranking=candidates.sort((a,b)=>b.length-a.length)[0]
  if(!ranking||ranking.length<100)throw new Error(`No complete State CP ranking with HQ levels in ${archivePath}.`)
  const captureTime=Date.parse(archive.capturedAt)
  const target=remote.state.stateSnapshots.find(snapshot=>Math.abs(Date.parse(snapshot.capturedAt)-captureTime)<1000)
  if(!target)throw new Error(`No cloud snapshot matches ${archive.capturedAt}.`)
  const gamePath=archivePath.replace('KVI-Decoded-Archive-','KVI-Game-Data-')
  const game=JSON.parse(await readFile(gamePath,'utf8'))
  const kills=new Map((game.statePlayerKillRanking??[]).map(row=>[String(row.uid),row.totalKills]))
  const previous=new Map((target.playerRanking??[]).map(row=>[String(row.uid),row]))
  const playerRanking=ranking.map(row=>({
    uid:String(row.uid),name:String(row.name),rank:Number(row.rank),power:Number(row.power),
    totalKills:kills.get(String(row.uid))??previous.get(String(row.uid))?.totalKills??null,
    sex:row.sex===1||row.sex===2?row.sex:(previous.get(String(row.uid))?.sex??null),
    level:Number(row.lv),allianceName:String(row.allianceName??''),allianceTag:String(row.abbr??''),country:String(row.country??''),
  })).sort((a,b)=>a.rank-b.rank)
  if(new Set(playerRanking.map(row=>row.uid)).size!==playerRanking.length||new Set(playerRanking.map(row=>row.rank)).size!==playerRanking.length)throw new Error(`Duplicate UID or rank in ${archivePath}.`)
  repairs.push({target,playerRanking,archivePath})
}

for(const repair of repairs){
  const before=repair.target.playerRanking??[]
  console.log(JSON.stringify({capturedAt:repair.target.capturedAt,rows:repair.playerRanking.length,beforeWithLevel:before.filter(row=>row.level!=null).length,afterWithLevel:repair.playerRanking.filter(row=>row.level!=null).length,beforeTopPower:before[0]?.power,afterTopPower:repair.playerRanking[0]?.power}))
  repair.target.playerRanking=repair.playerRanking
}
if(!apply){console.log(`Dry run complete for ${repairs.length} snapshot(s). Add --apply to publish.`);process.exit(0)}
const result=await api('/api/state',{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({state:remote.state,expectedRevision:remote.revision})})
console.log(`Published ${repairs.length} repaired snapshot(s) at cloud revision ${result.revision}.`)
