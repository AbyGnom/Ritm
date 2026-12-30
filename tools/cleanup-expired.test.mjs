import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanupExpired} from '../backend/cleanup-expired.mjs';
function fake(){
 const log=[];
 const db={};
 for(const [table,key] of [['session','tokenHash'],['identityCode','id'],['telegramMiniProof','proofHash'],['emailAction','id']]){
  db[table]={count:async opts=>{log.push(['count',table,opts]);return 2},findMany:async opts=>{log.push(['find',table,opts]);return [{[key]:'private-key'}]},deleteMany:async opts=>{log.push(['delete',table,opts]);return {count:1}}};
 }
 return {db,log};
}
test('dry-run only counts expired records',async()=>{
 const {db,log}=fake(),result=await cleanupExpired(db,{now:new Date('2026-12-30T00:00:00Z')});
 assert.equal(result.mode,'dry-run');assert.equal(result.cutoff,'2026-12-29T00:00:00.000Z');assert.equal(log.length,4);assert(log.every(x=>x[0]==='count'));assert.equal(result.records.sessions.eligible,2);
});
test('apply selects bounded batches with expiry recheck and no raw identifiers in output',async()=>{
 const {db,log}=fake(),result=await cleanupExpired(db,{apply:true,batch:5});
 assert.equal(result.mode,'apply');assert.equal(log.filter(x=>x[0]==='delete').length,4);
 assert(log.filter(x=>x[0]==='find').every(x=>x[2].take===5));
 assert(log.filter(x=>x[0]==='delete').every(x=>x[2].where.expiresAt.lt instanceof Date));
 assert(!JSON.stringify(result).includes('private-key'));
});
test('rejects unbounded batches',async()=>assert.rejects(cleanupExpired(fake().db,{batch:501})));
