// Only owner7 calls this module, after validating the device, session and deadline.
// Store immutable chunks. Exactly one complete, current revision can win each swap.
const setup=[
 "CREATE TABLE IF NOT EXISTS desk72_head(id INTEGER PRIMARY KEY CHECK(id=1), generation TEXT NOT NULL,rev INTEGER NOT NULL, pieces INTEGER NOT NULL, secret TEXT NOT NULL, device TEXT NOT NULL, changed INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS desk72_part(generation TEXT NOT NULL,idx INTEGER NOT NULL,created INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(generation,idx))",
 "CREATE INDEX IF NOT EXISTS desk72_age ON desk72_part(created)"
];
const conflict='Another device has newer work. Your changes remain local. Open Devices to compare copies.';
export async function shared72({op,d,sql,db,uid,json,need,phone,now,audit}){
 const ok=x=>json({ok:true,...x});
 const device=phone?'Android':'Windows';
 if(op==='share72Head'){
  await db.batch(setup.slice(0,2).map(q=>sql(q)));await sql(setup[2]).run();
  await sql("INSERT OR IGNORE INTO desk72_head VALUES(1,'',0,0,?,'',0)",uid()+uid()).run();
  return ok({head:await sql('SELECT * FROM desk72_head WHERE id=1').first()})
 }
 const generation=d.generation;
 need(/^[a-f0-9]{64}$/.test(generation)&&typeof generation==='string');
 const position=x=>Number.isInteger(x)&&x>=0&&x<128;
 if(op==='share72Read'){
  need(position(d.idx));
  const part=await sql('SELECT payload FROM desk72_part WHERE generation=? AND idx=? AND generation=(SELECT generation FROM desk72_head WHERE id=1)',generation,d.idx).first();
  need(part,'The shared register changed. Sync again.');return ok(part)
 }
 need(Number.isSafeInteger(d.rev)&&d.rev>=0);
 if(op==='share72Part'){
  need(position(d.idx)&&typeof d.payload==='string'&&d.payload.length<=699052&&d.payload.length>0&&/^[a-zA-Z0-9+/]+=*$/.test(d.payload));
  if(d.idx===0)await sql('DELETE FROM desk72_part WHERE created<? AND generation<>(SELECT generation FROM desk72_head WHERE id=1)',now-3600000).run();
  const result=await sql('INSERT OR IGNORE INTO desk72_part SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM desk72_head WHERE rev=? AND generation<>?)',generation,d.idx,now,d.payload,d.rev,generation).run();
  if(!result.meta.changes)return json({ok:false,error:conflict},409);
  return ok({})
 }
 if(op==='share72Commit'){
  need(position(d.pieces-1)&&Number.isInteger(d.pieces)&&typeof d.previous==='string');
  const r=await sql('UPDATE desk72_head SET generation=?, rev=rev+1,pieces=?,device=?,changed=? WHERE id=1 AND rev=? AND generation=? AND generation<>? AND (SELECT COUNT(*) FROM desk72_part WHERE generation=? AND idx>=0 AND idx<?)=?',generation,d.pieces,device,now,d.rev,d.previous,generation,generation,d.pieces,d.pieces).run();
  if(!r.meta.changes)return json({ok:false,error:conflict},409);
  await db.batch([sql('DELETE FROM desk72_part WHERE generation=? AND generation<>(SELECT generation FROM desk72_head WHERE id=1)',d.previous),audit('Shared register updated by '+device)]);
  return ok({rev:d.rev+1})
 }
 return json({ok:false,error:'Unknown register operation.'},403)
}
