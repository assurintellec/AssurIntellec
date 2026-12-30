// Read-only desk credential. No DESK_MASTER or reusable client credentials on the desktop.
export async function directory({op,d,sql,need,text,json,env,digest,request}){
  const now=Date.now();
  const limit=async (scope,max)=>{
    const bucket=await digest(scope+':'+(request.headers.get('CF-Connecting-IP')||'local')+':'+Math.floor(now/60000));
    const row=await sql('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',bucket,now+120000).first();
    need(row.count<=max,'Please wait a minute before refreshing again.');
  };
  await limit('directory',80);
  if(op==='clientList'){
    const term=text(d.search,160).toLowerCase(),cursor=text(d.cursor,80);
    const {results}=await sql(`SELECT id,email,json_extract(data,'$.name') AS name FROM accounts
      WHERE id<? AND (?='' OR instr(lower(id||' '||email||' '||coalesce(json_extract(data,'$.name'),'')||' '||
      coalesce(json_extract(data,'$.phone'),'')||' '||coalesce(json_extract(data,'$.company'),'')),?)>0)
      ORDER BY id DESC LIMIT 41`,cursor||'\uffff',term,term).all();
    return json({ok:true,clients:results.slice(0,40),next:results.length>40?results[39].id:''});
  }
  need(['clientDetail','clientMap'].includes(op),'Read-only access.');
  const id=text(d.id,80,true);
  const row=await sql(`SELECT a.id,a.email,a.data,c.client AS secured,c.totp_enabled,
    (SELECT json_set(l.position,'$.until',min(l.expires,s.expires)) FROM desk_live l JOIN sessions s ON s.token=l.session AND s.client=l.client
      WHERE l.client=a.id AND l.expires>? AND s.expires>?) AS live
    FROM accounts a LEFT JOIN credentials c ON c.client=a.id WHERE a.id=?`,now,now,id).first();
  need(row,'Client record unavailable.');
  const data=JSON.parse(row.data),live=row.live?JSON.parse(row.live):null;
  if(op==='clientMap'){
    await limit('directory-map',12);
    need(env.DESK_MAPS_KEY,'Google Maps preview is not configured. Open Google Maps instead.');
    const point=d.live===true?live:data;
    need(point&&['lat','lng'].every(k=>/^-?\d{1,3}(\.\d+)?$/.test(point[k]) && Math.abs(+point[k])<=(k==='lat'?90:180)),'Location unavailable.');
    const marker=point.lat+','+point.lng;
    const params=new URLSearchParams({center:marker,zoom:'15',size:'540x240',markers:'color:blue|'+marker,key:env.DESK_MAPS_KEY});
    const res=await fetch('https://maps.googleapis.com/maps/api/staticmap?'+params,{redirect:'error'});
    need(res.ok&&res.headers.get('content-type')?.startsWith('image/'),'Map preview unavailable. Open Google Maps instead.');
    return new Response(res.body,{headers:{'Content-Type':res.headers.get('content-type'),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  const profile={id:row.id,email:row.email};
  for(const k of ['name','phone','company','address','city','state','postal','country','created','consentAt','verifiedAt','mobileVerifiedAt','phoneVerified','location','lat','lng','accuracy','capturedAt']){
    if(data[k]!=null)profile[k]=data[k];
  }
  return json({ok:true,profile,live,validForMs:live?Math.max(0,live.until-Date.now()):0,mapEnabled:!!env.DESK_MAPS_KEY,hasPassword:!!row.secured,hasAuthenticator:row.totp_enabled===1});
}
