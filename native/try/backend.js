const http=require('http'),{Pool,types}=require('pg');types.setTypeParser(1082,x=>x);types.setTypeParser(1184,x=>x.replace(' ','T').replace(/\+00$/,'+00:00'));types.setTypeParser(20,Number);
const pool=new Pool({host:'127.0.0.1',port:5599,user:'gateway',database:'cat'});const files=new Map([['post-images/old.jpg',require('fs').readFileSync(__dirname+'/photo.jpg')]]);
const id=s=>'"'+s.replace(/"/g,'')+'"';
const sub=q=>{const m=(q.headers.authorization||'').split('.');try{return JSON.parse(Buffer.from(m[1],'base64url')).sub||''}catch{return ''}};
let CL='{}';async function as(uid,fn){const claims=CL;const c=await pool.connect();try{await c.query('begin');await c.query("set local timezone='UTC'");await c.query('set local role '+(uid?'authenticated':'anon'));await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[uid,claims]);const r=await fn(c);await c.query('commit');return r}catch(e){await c.query('rollback');throw e}finally{c.release()}}
function where(u,v){const w=[];for(const[k,x]of u.searchParams){if(['select','order','limit','columns','on_conflict'].includes(k))continue;
 if(k==='or'){const parts=[...x.slice(1,-1).matchAll(/(\w+)\.ilike\."([^"]*)"/g)];w.push('('+parts.map(p=>{v.push(p[2]);return id(p[1])+' ilike $'+v.length}).join(' or ')+')');continue}
 if(x.startsWith('not.in.')){v.push(x.slice(8,-1).split(',').filter(Boolean));w.push('not ('+id(k)+'::text = any($'+v.length+'))');continue}if(x==='not.is.null'){w.push(id(k)+' is not null');continue}const op=x.slice(0,x.indexOf('.')),val=x.slice(x.indexOf('.')+1);
 if(op==='is'){w.push(id(k)+' is null');continue}
 if(op==='in'){v.push(val.slice(1,-1).split(',').filter(Boolean).map(s=>s.replace(/^"|"$/g,'')));w.push(id(k)+'::text = any($'+v.length+')')}
 else{const o={eq:'=',neq:'<>',lte:'<=',lt:'<',gt:'>',ilike:'ilike'}[op];if(!o)throw Error('op '+op);v.push(val);w.push(id(k)+' '+o+' $'+v.length)}}return w.length?' where '+w.join(' and '):''}
const LOG=[];const u0=q=>{if(q.url==='/__log')return false;LOG.push([Date.now(),q.method,q.url.split('?')[0],(q.headers['user-agent']||'').slice(0,4)]);return true};const srv=http.createServer(async(q,r)=>{const h={'access-control-allow-origin':q.headers.origin||'*','access-control-allow-headers':q.headers['access-control-request-headers']||'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,HEAD,PUT','access-control-expose-headers':'content-range'};
 if(q.url==='/__log'){r.writeHead(200,h);r.end(JSON.stringify(LOG.splice(0)));return}
 if(q.method==='OPTIONS'){r.writeHead(204,h);return r.end()}
 if(process.env.GW_DELAY&&u0(q))await new Promise(z=>setTimeout(z,+process.env.GW_DELAY));const ch=[];for await(const c of q)ch.push(c);const raw=Buffer.concat(ch);const u=new URL(q.url,'http://x');const uid=sub(q);try{CL=Buffer.from((q.headers.authorization||'').split('.')[1]||'e30','base64url').toString()||'{}'}catch{CL='{}'};
 const send=(c,b,x={})=>{r.writeHead(c,{...h,'content-type':'application/json',...x});r.end(b===undefined?'':JSON.stringify(b))};
 try{
 const sess=id=>{const ex=Math.floor(Date.now()/1000)+36000,b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return {access_token:b({alg:'HS256',typ:'JWT'})+'.'+b({sub:id,exp:ex,aud:'authenticated',role:'authenticated',amr:[{method:'password',timestamp:Math.floor(Date.now()/1000)}]})+'.c2ln',refresh_token:'r',expires_at:ex,expires_in:36000,token_type:'bearer',user:{id,aud:'authenticated',email:id.slice(-1)+'@x.x'}}};
 if(u.pathname==='/auth/v1/token'&&u.searchParams.get('grant_type')==='password'){const b=JSON.parse(raw);return b.password==='correct horse'?send(200,sess('00000000-0000-4000-8000-00000000000'+b.email[0])):send(400,{code:'invalid_credentials',error_code:'invalid_credentials',msg:'Invalid login credentials'})}
 if(u.pathname==='/auth/v1/recover'){console.log('RECOVER',q.url);return send(200,{})}
 if(u.pathname==='/auth/v1/verify'&&JSON.parse(raw).type!=='sms'){const b=JSON.parse(raw);global.V=global.V||{};const k={'goodtokensignup1':['b','email'],'goodtokenreset01':['b','recovery'],'attackerslink001':['c','email']}[b.token_hash];const good=k&&k[1]===b.type&&!V[b.token_hash];console.log('VERIFY',b.type,b.token_hash,good?200:403);if(!good)return send(403,{code:'otp_expired',error_code:'otp_expired',msg:'Email link is invalid or has expired'});V[b.token_hash]=1;const x=sess('00000000-0000-4000-8000-00000000000'+k[0]);const h=x.access_token.split('.'),pt=JSON.parse(Buffer.from(h[1],'base64url'));pt.amr=[{method:'otp',timestamp:Math.floor(Date.now()/1000)}];h[1]=Buffer.from(JSON.stringify(pt)).toString('base64url');x.access_token=h.join('.');return send(200,x)}
 if(u.pathname==='/auth/v1/settings')return send(200,{external:{phone:!!process.env.GW_PHONE,email:true}});
 if(u.pathname==='/auth/v1/signup'){const b=JSON.parse(raw);console.log('SIGNUP',b.phone||b.email);return send(200,{id:'x',phone:b.phone,aud:'authenticated'})}
 if(u.pathname==='/auth/v1/otp'){console.log('OTP',raw.toString());return send(200,{})}
 if(u.pathname==='/auth/v1/verify'&&JSON.parse(raw).type==='sms'){const b=JSON.parse(raw);return b.token==='123456'?send(200,sess('00000000-0000-4000-8000-00000000000b')):send(403,{code:'otp_expired',error_code:'otp_expired',msg:'x'})}
 if(u.pathname==='/auth/v1/logout')return send(204);
 if(u.pathname==='/auth/v1/user')return uid?send(200,{id:uid,aud:'authenticated',email:uid.slice(-1)+'@x.x'}):send(401,{message:'no'});
 if(u.pathname.startsWith('/storage/v1/object')){const p=decodeURIComponent(u.pathname.slice(19));
  if(p.startsWith('list/')){const bk=p.slice(5),pre=JSON.parse(raw).prefix+'/';const x=await as(uid,c=>c.query('select name from storage.objects where bucket_id=$1 and name like $2 order by name collate "C" limit '+Math.min(1000,+(JSON.parse(raw).limit||100))+' offset '+(+(JSON.parse(raw).offset||0)),[bk,pre+'%']));return send(200,x.rows.map(r=>({name:r.name.slice(pre.length)})))}if(p.startsWith('sign/')&&q.method==='POST'){const b=p.slice(5),paths=JSON.parse(raw).paths;const ok=await as(uid,c=>c.query('select name from storage.objects where bucket_id=$1 and name=any($2)',[b,paths]));const s=new Set(ok.rows.map(x=>x.name));return send(200,paths.map(x=>s.has(x)?{path:x,error:null,signedURL:'/object/sign/'+b+'/'+x+'?token=t'}:{path:x,error:'Either the object does not exist or you do not have access to it',signedURL:null}))}
  if(q.method==='GET'){const f=files.get(p.replace(/^(sign|public)\//,''));if(!f)return send(404,{});r.writeHead(200,{...h,'content-type':p.includes('voice/')?'audio/webm':p.endsWith('.mp4')?'video/mp4':p.endsWith('.webm')?'video/webm':'image/jpeg','content-length':f.length});return r.end(f)}
  if(q.method==='DELETE'){const b=p.replace(/\/$/,'');const x=await as(uid,c=>c.query('delete from storage.objects where bucket_id=$1 and name=any($2) returning name',[b,JSON.parse(raw).prefixes]));x.rows.forEach(z=>files.delete(b+'/'+z.name));return send(200,x.rows)}
  const [b,...n]=p.split('/');await as(uid,c=>c.query('insert into storage.objects(bucket_id,name) values($1,$2)',[b,n.join('/')]));
  let body=raw;const m=(q.headers['content-type']||'').match(/boundary=(.*)/);if(m){const parts=raw.toString('latin1').split('--'+m[1]);const f=parts.find(x=>/content-type: (image|audio|video)/i.test(x));body=Buffer.from(f.slice(f.indexOf('\r\n\r\n')+4,-2),'latin1')}
  files.set(p,body);return send(200,{Key:p,Id:'1'})}
 if(u.pathname.startsWith('/rest/v1/rpc/')){const f=u.pathname.slice(13),a=raw.length?JSON.parse(raw):{};const ks=Object.keys(a);const x=await as(uid,c=>c.query(`select * from public.${id(f)}(${ks.map((k,i)=>id(k)+' => $'+(i+1)).join(',')})`,ks.map(k=>k==='p_media'?JSON.stringify(a[k]):a[k])));if(f==='can_write_on')return send(200,x.rows.map(z=>z[f]));return send(200,['answer_takedown','before_adding','booths_waiting','can_let_in','card_details','catalog_post_count','close_report','closing_works','create_post','create_prediction','delete_catalog','get_issue','is_moderator','my_frame','open_booth','open_drawer','open_profile','page_credits','profile_stats','remove_page','reports_waiting','start_booth','start_call','start_errands','start_friendship','start_pass','take_back','take_push','young_card'].includes(f)?x.rows[0][f]:x.rows)}
 const t=id(u.pathname.slice(9)),v=[],single=(q.headers.accept||'').includes('object');const cols=(u.searchParams.get('select')||'*').split(',').map(x=>x==='*'?x:id(x)).join(',');const rep=(q.headers.prefer||'').includes('representation');let sql;
 if(q.method==='HEAD'||q.method==='GET'){sql=`select ${cols} from public.${t}${where(u,v)}`;const o=u.searchParams.get('order');if(o)sql+=' order by '+o.split(',').map(x=>{const[a,d]=x.split('.');return id(a)+(d==='desc'?' desc':'')}).join(',');if(u.searchParams.get('limit'))sql+=' limit '+(+u.searchParams.get('limit'))}
 else if(q.method==='POST'){const b=JSON.parse(raw);const ks=Object.keys(b);ks.forEach(k=>v.push(b[k]));sql=`insert into public.${t}(${ks.map(id)}) values(${ks.map((_,i)=>'$'+(i+1))})`+(rep?` returning ${cols}`:'')}
 else if(q.method==='PATCH'){const b=JSON.parse(raw);const s=Object.keys(b).map(k=>{v.push(b[k]);return id(k)+'=$'+v.length});sql=`update public.${t} set ${s}${where(u,v)}`+(rep?` returning ${cols}`:'')}
 else sql=`delete from public.${t}${where(u,v)}`;
 const x=await as(uid,c=>c.query(sql,v));
 if(q.method==='HEAD')return send(200,undefined,{'content-range':`*/${x.rowCount}`});
 if(q.method!=='GET'&&!rep)return send(204);
 if(single)return x.rows.length===1?send(200,x.rows[0]):send(406,{code:'PGRST116',message:x.rows.length+' rows'});
 send(200,x.rows)
 }catch(e){console.log(q.method,q.url,e.code,e.message);send(e.code==='23505'?409:e.code==='42501'?403:400,{code:e.code,message:e.message})}
});srv.listen(54321);

const {WebSocketServer}=require('ws');const wss=new WebSocketServer({noServer:true});srv.on('upgrade',(q,k,h)=>wss.handleUpgrade(q,k,h,w=>wss.emit('connection',w)));
const socks=new Set();const topicOK=(uid,t,fn)=>as(uid,async c=>{return (await c.query('select private.'+fn+'($1) ok',[t])).rows[0].ok});
wss.on('connection',w=>{w.t=new Map();socks.add(w);w.on('close',()=>socks.delete(w));w.on('message',async(d,bin)=>{
 if(bin){const n=[...d.subarray(1,6)];let o=7;const [jr,rf,tp,ev]=n.map(l=>{const x=d.subarray(o,o+l).toString();o+=l;return x});const pl=JSON.parse(d.subarray(o).toString());const t=tp.replace(/^realtime:/,'');const uid=w.t.get(tp)?.uid;
  if(!uid||!(await topicOK(uid,t,'can_speak_on')))return console.log('RT refused send',t,ev);
  for(const s of socks){const j=s.t.get(tp);if(j&&s!==w)s.send(JSON.stringify([j.jr,null,tp,'broadcast',{event:ev,payload:pl,type:'broadcast'}]))}return}
 const [jr,rf,tp,ev,pl]=JSON.parse(d.toString());const rep=(st,r={})=>w.send(JSON.stringify([jr,rf,tp,'phx_reply',{status:st,response:r}]));
 if(ev==='phx_join'){const uid=JSON.parse(Buffer.from((pl.access_token||'..').split('.')[1]||'e30','base64url')).sub||'';const ok=pl.config.private&&uid&&await topicOK(uid,tp.replace(/^realtime:/,''),'can_listen');if(!ok){console.log('RT refused join',tp);return rep('error',{reason:'Unauthorized'})}w.t.set(tp,{uid,jr});return rep('ok',{postgres_changes:[]})}
 if(ev==='phx_leave')w.t.delete(tp);rep('ok')})});
const su=new Pool({host:'127.0.0.1',port:5599,user:'gateway',database:'cat'});let last=0;
setInterval(async()=>{try{const r=await su.query('select * from public.rt_new($1)',[last]);for(const m of r.rows){last=m.id;const tp='realtime:'+m.topic;for(const s of socks){const j=s.t.get(tp);if(j)s.send(JSON.stringify([j.jr,null,tp,'broadcast',{event:m.event,payload:m.payload,type:'broadcast'}]))}}
 const n=await su.query('select * from public.net_new()');for(const m of n.rows)fetch('http://localhost:3120/api/push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(m.body)}).then(r=>console.log('PUSH',r.status)).catch(e=>console.log('PUSH err',e.message))}catch(e){console.log('poll',e.message)}},100);
process.on('uncaughtException',e=>console.log('UNCAUGHT',e.message));process.on('unhandledRejection',e=>console.log('UNHANDLED',e&&e.message));
