import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectRelease,validateOrigin} from '../backend/monitor-release.mjs';
const origin='https://ritm.example';
const sha='a'.repeat(40);
const ok={ok:true,version:'0.3.5',release:sha};
const bot=(configured,ready)=>({configured,ready,username:'private-username',error:'private-error'});
const failed=Response.json({ok:false},{status:503});
function fake(health=ok,telegram=bot(true,true),discord={...bot(true,true),oauthReady:true}){
 return async url=>url.endsWith('/health')?(health instanceof Response?health:Response.json(health)):Response.json({telegram,discord,identities:[{secret:'must-not-print'}]});
}
test('exact origin, no credentials, no query, HTTPS unless loopback',()=>{
 assert.equal(validateOrigin(origin),origin);
 assert.equal(validateOrigin('http://127.0.0.1:3100'),'http://127.0.0.1:3100');
 for(const url of ['http://example.test','https://user:pass@ritm.example','https://ritm.example/','https://ritm.example?x=1','https://ritm.example/#foo'])assert.throws(()=>validateOrigin(url));
});
test('ready and exact SHA: output contains only health and bot states',async()=>{
 const x=await inspectRelease({origin,requireBots:true,expectedRelease:sha,fetcher:fake()});
 assert.equal(x.ok,true);assert.equal(x.release,sha);assert.equal(x.telegram,'ready');assert.equal(x.discord,'ready');
 assert(!JSON.stringify(x).includes('private-'));assert(!JSON.stringify(x).includes('must-not-print'));
});
test('optional disabled bots versus required; configured failures always fail',async()=>{
 let x=await inspectRelease({origin,fetcher:fake(ok,bot(false,false),bot(false,false))});assert.equal(x.ok,true);
 x=await inspectRelease({origin,requireBots:true,fetcher:fake(ok,bot(false,false),bot(false,false))});assert.equal(x.ok,false);
 x=await inspectRelease({origin,fetcher:fake(ok,bot(true,false),bot(false,false))});assert.equal(x.ok,false);
});
test('database unavailable, wrong release, or unavailable response all fail',async()=>{
 assert.equal((await inspectRelease({origin,fetcher:fake(failed)})).ok,false);
 assert.equal((await inspectRelease({origin,expectedRelease:'b'.repeat(40),fetcher:fake()})).ok,false);
 assert.equal((await inspectRelease({origin,fetcher:async()=>{throw Error('do not leak')}})).ok,false);
});

test('requires OAuth when the release explicitly enables it',async()=>{
 const result=await inspectRelease({origin,requireOAuth:true,fetcher:fake(ok,bot(true,true),bot(true,true))});assert.equal(result.ok,false);
});
