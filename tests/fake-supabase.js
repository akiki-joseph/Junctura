/* A stand-in for the Supabase client, kept in localStorage, used only by the tests.
   It covers what the app calls: sign up / in / out, password, email confirmation links,
   the records table (sync), profiles and shared_programs (client exercise pages). */
(function(){
const LS='fakeServer';const st=()=>JSON.parse(localStorage.getItem(LS)||'{"users":[],"records":[],"profiles":[],"t":0}');const put=s=>localStorage.setItem(LS,JSON.stringify(s));
let session=JSON.parse(localStorage.getItem('fakeSession')||'null');const subs=[];
// Access tokens look like the real ones: header.payload.signature, the payload holding the user id (sub), email and expiry.
// The fake "server" accepts a token only when it is signed ('ok'), not expired, and its email is the one on file for that user.
const b64u=o=>btoa(JSON.stringify(o)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const readTok=t=>{try{const p=String(t).split('.');return{...JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/'))),sig:p[2]}}catch(e){return null}};
const tokUser=t=>{const p=readTok(t);if(!p||p.sig!=='ok'||!(p.exp*1000>Date.now()))return null;return st().users.find(u=>u.id===p.sub&&u.email===p.email)||null};
// For the tests: fakeAuth.token('a@b.c') is a good token for that account; opts {email, exp (seconds from now), sig} forge one.
window.fakeAuth={token(email,o={}){const u=st().users.find(u=>u.email===email)||{id:'nobody'};return'h.'+b64u({sub:u.id,email:o.email||email,exp:Math.floor(Date.now()/1000)+(o.exp==null?3600:o.exp)})+'.'+(o.sig||'ok')},
  link(email,type,o){const u=st().users.find(u=>u.email===email)||{id:'nobody'};return'junctura://auth/callback#access_token='+window.fakeAuth.token(email,o)+'&refresh_token=r-'+u.id+'&type='+(type||'signup')}};
const signIn=u=>{session={access_token:window.fakeAuth.token(u.email),refresh_token:'r-'+u.id,user:{id:u.id,email:u.email,user_metadata:{name:u.name}}};localStorage.setItem('fakeSession',JSON.stringify(session));emit('SIGNED_IN',session);return{data:{session},error:null}};
const emit=(ev,s)=>setTimeout(()=>subs.forEach(f=>f(ev,s)),0);
const now=s=>{s.t++;return new Date(1700000000000+s.t*1000).toISOString()};
function shares(){let del=false,filters=[],single=false;const api={
  upsert(o){const s=st();s.shares=s.shares||{};for(const x of[].concat(o)){if(!session)return Promise.resolve({error:{message:'not signed in'}});const old=s.shares[x.token];if(old&&old.user_id!==session.user.id)return Promise.resolve({error:{message:'RLS'}});s.shares[x.token]={done:{},...old,...x,user_id:session.user.id}}put(s);window.__shareUps=(window.__shareUps||0)+1;return Promise.resolve({error:null})},
  delete(){del=true;return api},select(){return api},eq(c,v){filters.push(x=>x[c]===v);return api},maybeSingle(){single=true;return api},
  then(res){const s=st();s.shares=s.shares||{};const L=Object.values(s.shares).filter(x=>session&&x.user_id===session.user.id&&filters.every(f=>f(x)));
    if(del){for(const x of L)delete s.shares[x.token];put(s);window.__shareDels=(window.__shareDels||0)+L.length;return res({error:null})}
    res(single?{data:L[0]?{...L[0]}:null,error:null}:{data:L,error:null})}};return api}
// reminder_log: what the server sent (tests put rows in fakeServer.remlog)
function remlog(){const filters=[];const api={select(){return api},gte(c,v){filters.push(x=>x[c]>=v);return api},
  then(res){const s=st();res({data:(s.remlog||[]).filter(x=>session&&x.user_id===session.user.id&&filters.every(f=>f(x))),error:null})}};return api}
function q(table){if(table==='shared_programs')return shares();if(table==='reminder_log')return remlog();let rows=null,filters=[],ord=null,rng=null,single=false;const api={
  upsert(r){const s=st();for(const x of r){if(x.user_id!==session.user.id)return Promise.resolve({error:{message:'RLS'}});const i=s.records.findIndex(y=>y.user_id===x.user_id&&y.kind===x.kind&&y.id===x.id);const rec={...x,updated_at:now(s)};if(i>=0)s.records[i]=rec;else s.records.push(rec)}put(s);window.__upserts=(window.__upserts||0)+r.length;return Promise.resolve({error:null})},
  select(){return api},gt(c,v){filters.push(x=>x[c]>v);return api},gte(c,v){filters.push(x=>x[c]>=v);return api},eq(c,v){filters.push(x=>x[c]===v);return api},order(){ord=1;return api},range(a,b){rng=[a,b];return api},maybeSingle(){single=true;return api},
  // tests can make reads of the records fail (window.__failReads = how many) and act between two pages of a download (window.__onRead)
  then(res){if(table==='records'&&window.__failReads>0){window.__failReads--;return res({data:null,error:{message:'Failed to fetch'}})}
    const s=st();let L=(table==='records'?s.records.filter(x=>x.user_id===session.user.id):s.profiles).filter(x=>filters.every(f=>f(x)));if(ord)L.sort((a,b)=>a.updated_at.localeCompare(b.updated_at)||String(a.kind).localeCompare(String(b.kind))||String(a.id).localeCompare(String(b.id)));if(rng)L=L.slice(rng[0],rng[1]+1);
    const out=single?{data:L[0]||null,error:null}:{data:L.map(x=>({...x})),error:null};if(table==='records'&&rng&&window.__onRead)window.__onRead(L);res(out)}};return api}
window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:f=>{subs.push(f);return{data:{subscription:{unsubscribe(){}}}}},
    signUp:async({email,password,options})=>{const s=st();if(s.users.find(u=>u.email===email))return{error:{message:'User already registered'}};const u={id:'u-'+s.users.length,email,password,confirmed:localStorage.getItem('fakeConfirm')!=='1',name:options.data.name};window.__redirect=options.emailRedirectTo;s.users.push(u);s.profiles.push({id:u.id,name:options.data.name,plan:'trial',trial_ends:new Date(Date.now()+30*864e5).toISOString()});put(s);if(!u.confirmed)return{data:{session:null,user:{id:u.id}},error:null};session={user:{id:u.id,email,user_metadata:{name:u.name}}};localStorage.setItem('fakeSession',JSON.stringify(session));emit('SIGNED_IN',session);return{data:{session},error:null}},
    signInWithPassword:async({email,password})=>{const u=st().users.find(u=>u.email===email&&u.password===password);if(!u)return{error:{message:'Invalid login credentials'}};if(!u.confirmed)return{error:{message:'Email not confirmed'}};const same=session&&session.user.id===u.id;session={user:{id:u.id,email,user_metadata:{name:u.name}}};if(same){localStorage.setItem('fakeSession',JSON.stringify(session));return{data:{session},error:null}}localStorage.setItem('fakeSession',JSON.stringify(session));emit('SIGNED_IN',session);return{data:{session},error:null}},
    signOut:async()=>{session=null;localStorage.removeItem('fakeSession');emit('SIGNED_OUT',null);return{error:null}},
    updateUser:async({password})=>{const s=st();s.users.find(u=>u.id===session.user.id).password=password;put(s);return{error:null}},resend:async()=>{window.__resent=(window.__resent||0)+1;return{error:null}},getUser:async t=>{const u=tokUser(t);return u?{data:{user:{id:u.id,email:u.email,user_metadata:{name:u.name}}},error:null}:{data:{user:null},error:{message:'invalid JWT'}}},
    // like the real client: an expired access token is swapped for a new session with the refresh token; a live one is checked with the server
    setSession:async({access_token,refresh_token})=>{const p=readTok(access_token);if(!p)return{data:{session:null},error:{message:'Invalid token'}};const s=st();
      const u=p.exp*1000>Date.now()?tokUser(access_token):s.users.find(u=>'r-'+u.id===refresh_token);if(!u)return{data:{session:null},error:{message:'Invalid token'}};
      s.users.find(x=>x.id===u.id).confirmed=true;put(s);window.__setSessions=(window.__setSessions||0)+1;return signIn(u)},signInWithOtp:async()=>({error:null}),verifyOtp:async()=>({error:{message:'Token has expired or is invalid'}})},
  from:q,
  rpc:async(n)=>{const s=st();s.records=s.records.filter(x=>x.user_id!==session.user.id);s.users=s.users.filter(u=>u.id!==session.user.id);put(s);return{error:null}}})};
})();
