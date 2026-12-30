// Run ONLY with the disposable-cluster launcher:
// npm --prefix backend run test:isolated -- beta-load
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { setTimeout:sleep } = require('node:timers/promises');
const base = require('./qa-url.cjs')(); // strict local/isolated opt-in
const groups = 6, anonymousPerGroup = 12;
const date = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
const ctx = [];
const reports = [];
const percentile = (values, pct) => values.length ? [...values].sort((a,b)=>a-b)[Math.ceil(values.length*pct)-1] : 0;
const round = value => Math.round(value*10)/10;
let recorded = [];

async function req(label, path, { method='GET', body, cookie, guest, expected=[200] }={}) {
  const headers = { Accept:'application/json' };
  if (body !== undefined) headers['Content-Type']='application/json';
  if (cookie) headers.Cookie = cookie;
  if (guest) headers.Authorization = 'Guest ' + guest;
  const start = performance.now();
  let status = 'network';
  try {
    const res = await fetch(base+'/api/v1'+path, {
      method, headers, body: body===undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000)
    });
    status = res.status;
    const data = await res.json();
    assert(expected.includes(status), label + ': expected ' + expected.join('/') + ', received ' + status);
    return { status, data, cookie:res.headers.get('set-cookie')?.split(';')[0] };
  } finally {
    recorded.push({label, status, ms:performance.now()-start, ok:expected.includes(status),
      expectedConflict:status===409 && expected.includes(409)});
  }
}
function summarize(rows) {
  const ms=rows.map(r=>r.ms);
  return {requests:rows.length, unexpected:rows.filter(r=>!r.ok).length,
    expectedConflicts:rows.filter(r=>r.expectedConflict).length,
    expectedRejections:rows.filter(r=>r.ok&&typeof r.status==='number'&&r.status>=400).length, p50Ms:round(percentile(ms,.50)),
    p95Ms:round(percentile(ms,.95)), p99Ms:round(percentile(ms,.99)), maxMs:round(Math.max(0,...ms))};
}
// Schedule only up to 'limit' requests; drain in-flight tasks after a failure so
// the disposable cluster can stop cleanly. The queue is built round-robin by
// company to reproduce simultaneous activity without flooding a single host.
async function phase(name, limit, jobs) {
  assert(limit>=1 && limit<=24);
  recorded=[]; let cursor=0; const failures=[];
  const start=performance.now();
  await Promise.all(Array.from({length:Math.min(limit,jobs.length)},async()=>{
    while (cursor<jobs.length) {
      const job=jobs[cursor++];
      try { await job(); }
      catch (err) { failures.push(String(err.message)); }
    }
  }));
  const seconds=(performance.now()-start)/1000;
  const report={phase:name,concurrency:limit,wallSec:Math.round(seconds*1000)/1000,
    reqPerSec:round(recorded.length/Math.max(.001,seconds)),...summarize(recorded)};
  for(const label of new Set(recorded.map(r=>r.label)))
    console.log('LOAD endpoint',name,label,JSON.stringify(summarize(recorded.filter(r=>r.label===label))));
  console.log('LOAD phase',JSON.stringify(report));reports.push(report);
  assert.equal(failures.length,0,failures.slice(0,5).join('; '));
  assert.equal(report.unexpected,0);
  // A conservative small-beta service guardrail, not an SLA for a host.
  assert(report.p95Ms<=3000,name+' p95 above 3s');
  assert(report.maxMs<=8000,name+' request above 8s');
}
async function account(name) {
  const r=await req('register','/auth/register',{method:'POST',expected:[201],
    body:{name,email:randomUUID()+'@example.test',password:'Disposable-beta-load-password-42'}});
  assert(r.cookie && r.data.user.id,'missing test account session');
  return r.cookie;
}
function rosterNames(i){return ['Load Member '+i,...Array.from({length:anonymousPerGroup},(_,n)=>'Load Guest '+i+'-'+n)];}
function meetingPlan(i, n) {
  return {title:'Load meeting '+i+'-'+n,group:n===1?'load company':'Load Company',zone:'UTC',note:'',
    guests:rosterNames(i),slots:[{date,start:'19:30',end:'20:30'},{date,start:'21:00',end:'22:00'}]};
}
function voteGuest(g, guest, choices) {
  return req('vote.guest','/guest/vote',{method:'PUT',guest:guest.token,body:{choices}});
}
function voteMember(g, choices) {
  return req('vote.member','/member-meetings/'+g.meeting.id+'/vote',{method:'PUT',cookie:g.member,body:{choices}});
}
function expectedVote(meeting, participant, choices) {
  assert.deepEqual([...meeting.votes[participant]].sort(),[...choices].sort());
}
function mixedJobs(generator) {
  const result=[];
  // Interleave distinct active groups instead of batching all writes to one.
  for(let n=0;n<anonymousPerGroup;n++)for(const g of ctx)result.push(()=>generator(g,n));
  return result;
}

test('small closed-beta concurrency: create, vote, chat, read, and one winning confirmation', {timeout:110000}, async()=>{
  for(let i=0;i<groups;i++)ctx.push({i,owner:null,member:null,meeting:null});
  const accounts=ctx.flatMap(g=>[
    async()=>{g.owner=await account('Load Owner '+g.i)},
    async()=>{g.member=await account('Load Member '+g.i)}
  ]);
  await phase('setup-accounts',2,accounts); // 12 registrations, below the existing rate limiter.
  await phase('create-meetings',12,ctx.flatMap(g=>[0,1].map(n=>async()=>{
    const r=await req('create.meeting','/meetings',{method:'POST',expected:[201],cookie:g.owner,body:meetingPlan(g.i,n)});
    assert.equal(r.data.participants.length,anonymousPerGroup+2);
    assert.equal(r.data.slots.length,2);
    // Two simultaneous meetings with one company name must not create duplicates.
    (g.created??=[]).push(r.data);
  })));
  await phase('setup-members',6,ctx.map(g=>async()=>{
    assert.equal(g.created.length,2);
    assert.notEqual(g.created[0].id,g.created[1].id);
    assert.equal(g.created[0].groupId,g.created[1].groupId);
    g.meeting=g.created[0]; g.group=g.meeting.groupId;
    const ws=(await req('workspace','/workspace',{cookie:g.owner})).data;
    assert.equal(ws.groups.length,1); assert.equal(ws.meetings.length,2);
    const member=ws.groups[0].members.find(p=>p.name==='Load Member '+g.i);
    const link=(await req('company.invite','/companies/'+g.group+'/members/'+member.id+'/invite',
      {method:'POST',expected:[201],cookie:g.owner,body:{}})).data;
    await req('company.join','/companies/join',{method:'POST',expected:[201],cookie:g.member,body:{token:link.token}});
    g.memberPid=g.meeting.participants.find(p=>p.name==='Load Member '+g.i).id;
    g.guests=g.meeting.invites.filter(p=>p.participantId!==g.memberPid);
    assert.equal(g.guests.length,anonymousPerGroup);
    g.slots=g.meeting.slots.map(s=>s.id);
    g.chatPayloads=[];
    for (const [type,cookie] of [['owner',g.owner],['member',g.member]]) {
      for(let j=0;j<4;j++)g.chatPayloads.push({cookie,body:{clientId:randomUUID(),kind:'text',text:'Load '+g.i+' / '+type+' / '+j}});
    }
  }));
  const firstWave=mixedJobs((g,n)=>voteGuest(g,g.guests[n], [g.slots[n%2]]));
  for (const g of ctx) firstWave.push(()=>voteMember(g,[g.slots[0]]));
  await phase('first-votes',12,firstWave);
  await phase('first-readback',12,ctx.map(g=>async()=>{
    const m=(await req('workspace','/workspace',{cookie:g.owner})).data.meetings.find(m=>m.id===g.meeting.id);
    assert.equal(Object.keys(m.votes).length,anonymousPerGroup+2);
    for(let n=0;n<anonymousPerGroup;n++)expectedVote(m,g.guests[n].participantId,[g.slots[n%2]]);
    expectedVote(m,g.memberPid,[g.slots[0]]);
  }));

  const peak=mixedJobs(async(g,n)=>{
    // Second wave changes every vote to a unanimous time.
    await voteGuest(g,g.guests[n],[g.slots[0]]);
  });
  // Seed the mixed workload with 72 guest reads, 48 new company messages
  // and 48 idempotent retries, 24 meeting messages/reads, and UI polling.
  for(let n=0;n<anonymousPerGroup;n++)for(const g of ctx){
    peak.push(async()=>{const r=await req('read.guest','/guest',{guest:g.guests[n].token});assert.equal(r.data.participant.id,g.guests[n].participantId);});
    if(n<4) {
      peak.push(async()=>{const p=g.chatPayloads[n];await req('chat.company.send','/companies/'+g.group+'/chat',{method:'POST',expected:[201],...p});});
      peak.push(async()=>{const p=g.chatPayloads[n+4];await req('chat.company.send','/companies/'+g.group+'/chat',{method:'POST',expected:[201],...p});});
      peak.push(async()=>{const p=g.chatPayloads[n];await req('chat.company.retry','/companies/'+g.group+'/chat',{method:'POST',expected:[201],...p});});
      peak.push(async()=>{const p=g.chatPayloads[n+4];await req('chat.company.retry','/companies/'+g.group+'/chat',{method:'POST',expected:[201],...p});});
      peak.push(async()=>{await req('chat.meeting.send','/meetings/'+g.meeting.id+'/chat',{method:'POST',expected:[201],guest:g.guests[n].token,body:{body:'Meeting load '+g.i+'-'+n}});});
      peak.push(async()=>{await req('chat.meeting.read','/meetings/'+g.meeting.id+'/chat',{guest:g.guests[n].token});});
      peak.push(async()=>{await req('chat.company.read','/companies/'+g.group+'/chat',{cookie:g.member});});
      peak.push(async()=>{await req('workspace','/workspace',{cookie:g.owner});});
      peak.push(async()=>{await req('notifications','/notifications',{cookie:g.owner});});
    }
  }
  // Alternate revised votes with mixed chat/read operations, so reads overlap writes.
  const mixed=[];
  const revisionCount=anonymousPerGroup*groups;
  const revisions=peak.slice(0,revisionCount),others=peak.slice(revisionCount);
  let i=0,j=0;
  while(i<revisions.length||j<others.length) {
    if(i<revisions.length)mixed.push(revisions[i++]);
    for(let k=0;k<4&&j<others.length;k++)mixed.push(others[j++]);
  }
  // A read-only observer uses the same *disposable* DB, but its own one-connection
  // pool. Count service sessions while requests are in flight, not from a real DB.
  const {PrismaClient}=require('@prisma/client');
  const dbUrl=new URL(process.env.DATABASE_URL);dbUrl.searchParams.set('connection_limit','1');
  const db=new PrismaClient({datasourceUrl:dbUrl.toString()});
  let dbSamples=[],sampling=true,sampleError;
  const observe=async()=>{
    while(sampling){
      try{
        const [sample]=await db.$queryRawUnsafe("SELECT count(*)::int AS sessions, count(*) FILTER (WHERE state='active')::int AS active, current_setting('max_connections')::int AS capacity FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid()");
        dbSamples.push(sample);
      }catch(e){sampleError=e;break;}
      if(sampling)await sleep(150);
    }
  };
  const observer=observe();
  try{
    await phase('peak-mixed',24,mixed);
    // js/app.js polls at 2400 ms. Simulate 12 authenticated viewers and 12
    // guest viewers over six full UI cycles before confirming the meetings.
    const poll=async action=>{
      for(let tick=0;tick<6;tick++){
        const start=performance.now();await action();
        if(tick<5)await sleep(Math.max(0,2400-(performance.now()-start)));
      }
    };
    const viewers=ctx.flatMap(g=>[
      ...[g.owner,g.member].map(cookie=>()=>poll(async()=>{
        await req('workspace','/workspace',{cookie});
        await req('notifications','/notifications',{cookie});
      })),
      ...g.guests.slice(0,2).map(guest=>()=>poll(async()=>{
        const r=await req('read.guest','/guest',{guest:guest.token});
        assert.equal(r.data.results.answered,anonymousPerGroup+2);
      }))
    ]);
    await phase('paced-polling',24,viewers);
  }
  finally{sampling=false;await observer;await db.$disconnect();}
  assert(!sampleError,'DB session observer failed');assert(dbSamples.length>=1);
  const dbPeak={samples:dbSamples.length,peakServiceConnections:Math.max(...dbSamples.map(s=>s.sessions)),
    peakActiveConnections:Math.max(...dbSamples.map(s=>s.active)),clusterMaxConnections:dbSamples[0].capacity};
  console.log('LOAD DB pool',JSON.stringify(dbPeak));
  assert(dbPeak.peakServiceConnections<dbPeak.clusterMaxConnections,'DB connection capacity exhausted');

  await phase('race-confirmations',12,ctx.map(g=>async()=>{
    const m=(await req('workspace','/workspace',{cookie:g.owner})).data.meetings.find(m=>m.id===g.meeting.id);
    const ids=[...g.guests.map(p=>p.participantId),g.memberPid];
    assert.equal(Object.keys(m.votes).length,anonymousPerGroup+2);
    for(const id of ids)expectedVote(m,id,[g.slots[0]]);
    const post=()=>req('confirm','/meetings/'+g.meeting.id+'/confirm',{method:'POST',expected:[201,409],cookie:g.owner,body:{slotId:g.slots[0]}});
    // Two requests per job; the outer pool contains 6 jobs (12 sockets maximum).
    const race=await Promise.all([post(),post()]);
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
  }));
  await phase('final-correctness',12,ctx.flatMap(g=>[
    async()=>{
      const guest=(await req('read.guest','/guest',{guest:g.guests[0].token})).data;
      assert.equal(guest.results.answered,anonymousPerGroup+2);
      assert.equal(guest.results.total,anonymousPerGroup+2);
      assert.equal(guest.results.slots.find(s=>s.id===g.slots[0]).count,anonymousPerGroup+2);
      assert.equal(guest.confirmed.slotId,g.slots[0]);
      const rejected=await req('vote.after-confirm','/guest/vote',{method:'PUT',expected:[409],guest:g.guests[0].token,body:{choices:[]}});
      assert.equal(rejected.status,409);
    },
    async()=>{
      const chat=(await req('chat.company.read','/companies/'+g.group+'/chat',{cookie:g.member})).data;
      assert.equal(chat.messages.length,8);
      assert.deepEqual(chat.messages.map(v=>v.text).sort(),g.chatPayloads.map(v=>v.body.text).sort());
      assert.equal(new Set(chat.messages.map(v=>v.id)).size,8);
      const room=(await req('chat.meeting.read','/meetings/'+g.meeting.id+'/chat',{cookie:g.owner})).data;
      assert.equal(room.messages.length,4); assert.equal(new Set(room.messages.map(v=>v.id)).size,4);
      const unread=(await req('chat.meeting.summary','/meetings/'+g.meeting.id+'/chat?summary=1',{cookie:g.owner})).data;
      assert.equal(unread.count,4);
      await req('chat.meeting.ack','/meetings/'+g.meeting.id+'/chat/read',{method:'PUT',cookie:g.owner,body:{through:room.messages.at(-1).id}});
      assert.equal((await req('chat.meeting.summary','/meetings/'+g.meeting.id+'/chat?summary=1',{cookie:g.owner})).data.count,0);
      assert.equal((await req('chat.company.foreign','/companies/'+g.group+'/chat',{cookie:ctx[(g.i+1)%groups].owner,expected:[404]})).status,404);
      assert.equal((await req('chat.meeting.foreign','/meetings/'+g.meeting.id+'/chat',{guest:ctx[(g.i+1)%groups].guests[0].token,expected:[404]})).status,404);
    }
  ]));
  // One organizer can create unrelated group names concurrently too.
  let extra=[];
  await phase('distinct-company-names',2,[0,1].map(n=>async()=>{
    const r=await req('create.meeting','/meetings',{method:'POST',expected:[201],cookie:ctx[0].owner,
      body:{...meetingPlan(0,n),title:'Distinct company '+n,group:'Distinct company '+n,guests:['Extra guest']}});
    extra.push(r.data);
  }));
  assert.notEqual(extra[0].groupId,extra[1].groupId);
  assert(extra.every(m=>m.groupId!==ctx[0].group));
  const ownerGroups=(await req('workspace','/workspace',{cookie:ctx[0].owner})).data.groups;
  assert.equal(ownerGroups.length,3);
  assert.equal(new Set(ctx.map(g=>g.group)).size,groups);
  assert.equal((await req('health','/health')).data.ok,true);
  console.log('LOAD verified',JSON.stringify({companies:groups+2,accounts:groups*2,
    anonymousVoters:groups*anonymousPerGroup,meetings:groups*2+2,confirmed:groups,
    totalRequests:reports.reduce((a,b)=>a+b.requests,0)+2,
    expectedConflicts:reports.reduce((a,b)=>a+b.expectedConflicts,0),
    expectedRejections:reports.reduce((a,b)=>a+b.expectedRejections,0),
    distinctCompanyMessages:groups*8,distinctMeetingMessages:groups*4,
    testProcessPeakRssMiB:round(process.resourceUsage().maxRSS/1024)}));
});
