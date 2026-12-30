const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),{randomUUID,createHash}=require('node:crypto');
const {setTimeout:sleep}=require('node:timers/promises');
const base=require('./qa-url.cjs')(),{PrismaClient}=require('@prisma/client');
const {validateMailConfig}=require('../dist/email-auth.js');
const {createProviderAccount,issueLoginCode}=require('../dist/verified-identity.js');
const mailbox=process.env.RITM_TEST_MAILBOX_PATH;
assert(process.env.RITM_MAIL_DRIVER==='test'&&mailbox&&!process.env.RESEND_API_KEY,'Use the isolated fake mailbox only');
const password='Only-disposable-old-password-42',nextPassword='Only-disposable-new-password-96';
const makeEmail=()=>randomUUID()+'@example.test';
const digest=token=>createHash('sha256').update('ritm-email-action-v1:'+token).digest('hex');
const call=async(path,{method='POST',body={},cookie,origin}={})=>{
 const response=await fetch(base+'/api/v1'+path,{method,headers:{'Accept':'application/json',...(method!=='GET'?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});
 return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
};
const ok=(r,status)=>{assert.equal(r.status,status,'unexpected API status');return r.data};
const register=async email=>{const r=await call('/auth/register',{body:{email,password,name:'Mail QA'}});ok(r,201);return {id:r.data.user.id,email,cookie:r.cookie,user:r.data.user}};
const login=(email,value=password)=>call('/auth/login',{body:{email,password:value}});
async function messages(){
 try{return (await fs.readFile(mailbox,'utf8')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))}
 catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return [];throw e}
}
async function waitMail(email,purpose,count=1){
 for(let i=0;i<100;i++){
   const found=(await messages()).filter(m=>m.to===email&&m.purpose===purpose);
   if(found.length>=count){
     const m=found[count-1],url=new URL(m.url);assert.equal(url.origin,base);
     const [kind,token]=url.hash.slice(1).split('/');assert.equal(kind,purpose==='VERIFY'?'verify-email':'reset-password');
     assert(/^[A-Za-z0-9_-]{43}$/.test(token));assert(m.text.includes(m.url));return token;
   }
   await sleep(50);
 }
 throw Error('Expected fake mail did not arrive');
}
test('mail transport fails closed outside isolated QA; release config rejects fake mode and malformed provider setup',async()=>{
 assert.throws(()=>validateMailConfig({RITM_EMAIL_REQUIRED:'1'}));
 assert.throws(()=>validateMailConfig({...process.env,NODE_ENV:'production'}));
 assert.throws(()=>validateMailConfig({...process.env,DATABASE_URL:'postgresql://test@localhost/ritm'}));
 assert.throws(()=>validateMailConfig({NODE_ENV:'production',RITM_MAIL_DRIVER:'resend',PUBLIC_ORIGIN:'http://localhost:3000',RITM_MAIL_FROM:'test@example.com',RESEND_API_KEY:'re_'+'x'.repeat(20)}));
 assert.equal(validateMailConfig({NODE_ENV:'production',RITM_MAIL_DRIVER:'resend',PUBLIC_ORIGIN:'https://example.test',RITM_MAIL_FROM:'test@example.com',RESEND_API_KEY:'re_'+'x'.repeat(20)}).driver,'resend');
 const {validateRelease}=await import('../release-check.mjs');
 const release={NODE_ENV:'production',RITM_PUBLIC_BETA:'1',BETA_SIGNUP_CODE:'disposable-code',INVITE_SECRET:'a'.repeat(32),DATABASE_URL:'postgresql://test@db.invalid/ritm_beta',PUBLIC_ORIGIN:'https://example.test'};
 for(const change of [{RITM_MAIL_DRIVER:'test'},{RITM_EMAIL_REQUIRED:'1'},{RITM_MAIL_DRIVER:'resend'},{RITM_TRUST_PROXY_HOPS:'2'}])assert.throws(()=>validateRelease({...release,...change}));
});
test('confirmation and recovery use one-time hashed capabilities, do not enumerate accounts, and revoke prior sessions',async()=>{
 const db=new PrismaClient();
 try{
  const a=await register(makeEmail()),b=await register(makeEmail());
  assert.equal(a.user.emailVerified,false);assert.equal(a.user.emailVerificationRequired,true);
  assert.equal((await call('/workspace',{method:'GET',cookie:a.cookie})).status,403);
  assert.equal(ok(await call('/auth/me',{method:'GET',cookie:a.cookie}),200).user.id,a.id);
  const aVerify=await waitMail(a.email,'VERIFY'),bVerify=await waitMail(b.email,'VERIFY');
  const stored=await db.emailAction.findUnique({where:{tokenHash:digest(aVerify)}});
  assert.equal(stored.userId,a.id);assert.equal(stored.purpose,'VERIFY');assert(stored.tokenHash!==aVerify);
  assert.equal(await db.emailAction.count({where:{tokenHash:aVerify}}),0);
  assert.equal((await call('/auth/email/verify',{body:{token:aVerify}})).status,401);
  assert.equal((await call('/auth/email/verify',{cookie:b.cookie,body:{token:aVerify}})).status,400);
  assert.equal((await call('/auth/email/verify',{cookie:a.cookie,body:{token:aVerify},origin:'https://invalid.example'})).status,403);
  const unknown=makeEmail();
  const unknownReply=await call('/auth/password/request',{body:{email:unknown}}),unverified=await call('/auth/password/request',{body:{email:a.email}});
  assert.deepEqual(ok(unknownReply,202),{ok:true});assert.deepEqual(ok(unverified,202),unknownReply.data);
  await sleep(250);assert(!(await messages()).some(m=>m.purpose==='RESET'&&[unknown,a.email].includes(m.to)));
  const parallel=await Promise.all([call('/auth/email/verify',{cookie:a.cookie,body:{token:aVerify}}),call('/auth/email/verify',{cookie:a.cookie,body:{token:aVerify}})]);
  assert.deepEqual(parallel.map(r=>r.status).sort(),[200,400]);
  const me=ok(await call('/auth/me',{method:'GET',cookie:a.cookie}),200).user;
  assert.equal(me.emailVerified,true);assert.equal(me.emailVerificationRequired,false);
  assert.equal((await call('/workspace',{method:'GET',cookie:a.cookie})).status,200);
  assert.equal((await call('/auth/email/verify',{cookie:a.cookie,body:{token:aVerify}})).status,400);
  await db.emailAction.update({where:{tokenHash:digest(bVerify)},data:{expiresAt:new Date(Date.now()-1000)}});
  assert.equal((await call('/auth/email/verify',{cookie:b.cookie,body:{token:bVerify}})).status,400);
  ok(await call('/auth/email/resend',{cookie:b.cookie}),202);
  await sleep(250);assert.equal((await messages()).filter(m=>m.to===b.email&&m.purpose==='VERIFY').length,1);
  await db.emailAction.update({where:{tokenHash:digest(bVerify)},data:{createdAt:new Date(Date.now()-120_000)}});
  ok(await call('/auth/email/resend',{cookie:b.cookie}),202);
  const resent=await waitMail(b.email,'VERIFY',2);ok(await call('/auth/email/verify',{cookie:b.cookie,body:{token:resent}}),200);
  const actor={provider:'telegram',id:'98765432123456',name:'Mail-less Telegram QA'};
  const identity=await createProviderAccount(db,actor),code=await issueLoginCode(db,actor);
  const provider=await call('/auth/external',{body:{code:code.code}});ok(provider,201);
  assert.equal(provider.data.user.id,identity.userId);assert.equal(provider.data.user.email,null);
  assert.equal(provider.data.user.emailVerificationRequired,false);
  assert.equal((await call('/workspace',{method:'GET',cookie:provider.cookie})).status,200);
  const secondSession=await login(a.email);ok(secondSession,201);
  assert.deepEqual(ok(await call('/auth/password/request',{body:{email:a.email.toUpperCase()}}),202),unknownReply.data);
  const firstReset=await waitMail(a.email,'RESET');
  assert.equal((await call('/auth/email/verify',{cookie:a.cookie,body:{token:firstReset}})).status,400);
  assert.equal((await call('/auth/password/reset',{body:{token:aVerify,password:nextPassword}})).status,400);
  await db.emailAction.update({where:{tokenHash:digest(firstReset)},data:{createdAt:new Date(Date.now()-120_000),expiresAt:new Date(Date.now()-1000)}});
  assert.equal((await call('/auth/password/reset',{body:{token:firstReset,password:nextPassword}})).status,400);
  ok(await call('/auth/password/request',{body:{email:a.email}}),202);
  const live=await waitMail(a.email,'RESET',2);
  await db.emailAction.update({where:{tokenHash:digest(live)},data:{createdAt:new Date(Date.now()-120_000)}});
  ok(await call('/auth/password/request',{body:{email:a.email}}),202);
  const sibling=await waitMail(a.email,'RESET',3);
  assert.equal((await call('/auth/password/reset',{body:{token:sibling,password:'short'}})).status,400);
  const resets=await Promise.all([call('/auth/password/reset',{body:{token:live,password:nextPassword}}),call('/auth/password/reset',{body:{token:sibling,password:nextPassword}})]);
  assert.deepEqual(resets.map(r=>r.status).sort(),[200,400]);
  assert.equal((await call('/auth/password/reset',{body:{token:live,password:nextPassword}})).status,400);
  for(const cookie of [a.cookie,secondSession.cookie])assert.equal((await call('/workspace',{method:'GET',cookie})).status,401);
  assert.equal((await login(a.email)).status,401);ok(await login(a.email,nextPassword),201);
  assert.equal((await call('/workspace',{method:'GET',cookie:b.cookie})).status,200);
  let countLimited=0;
  for(let i=0;i<5;i++){const reply=await call('/auth/password/request',{body:{email:makeEmail()}});if(reply.status===429)countLimited++;else assert.deepEqual(ok(reply,202),{ok:true})}
  assert(countLimited>0);
 }finally{await db.$disconnect()}
});