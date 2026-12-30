import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
const tables=[
 ['sessions','session','tokenHash'],
 ['identityCodes','identityCode','id'],
 ['miniProofs','telegramMiniProof','proofHash'],
 ['emailActions','emailAction','id']
];
export async function cleanupExpired(db,{apply=false,now=new Date(),batch=500}={}){
 if(!Number.isInteger(batch)||batch<1||batch>500||!Number.isFinite(now.getTime()))throw Error('Invalid cleanup options');
 const cutoff=new Date(now.getTime()-86400000);
 const result={mode:apply?'apply':'dry-run',cutoff:cutoff.toISOString(),batch,records:{}};
 for(const [name,model,key] of tables){
   const where={expiresAt:{lt:cutoff}};
   if(!apply){result.records[name]={eligible:await db[model].count({where})};continue}
   // One small deterministic batch. Match expiry again to avoid deleting a
   // row that was renewed concurrently. Never print raw keys.
   const rows=await db[model].findMany({where,orderBy:{expiresAt:'asc'},take:batch,select:{[key]:true}});
   const ids=rows.map(row=>row[key]);
   const deleted=ids.length?(await db[model].deleteMany({where:{...where,[key]:{in:ids}}})).count:0;
   result.records[name]={deleted};
 }
 return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 let db;
 try{
   const {values}=parseArgs({options:{apply:{type:'boolean'},batch:{type:'string'}},strict:true});
   const connection=process.env.DATABASE_URL;
   if(!connection||!['postgres:','postgresql:'].includes(new URL(connection).protocol))throw Error('Provide DATABASE_URL explicitly in the environment');
   if(values.apply&&process.env.RITM_ALLOW_EXPIRED_CLEANUP!=='1')throw Error('Apply is disabled; owner approval and explicit RITM_ALLOW_EXPIRED_CLEANUP=1 required');
   const {PrismaClient}=await import('@prisma/client');
   db=new PrismaClient();
   console.log(JSON.stringify(await cleanupExpired(db,{apply:values.apply===true,batch:values.batch?Number(values.batch):500}),null,2));
 }catch(e){console.error('Cleanup failed:',e.message?.startsWith('Provide DATABASE_URL')?'missing explicit database configuration':e.message?.startsWith('Apply is disabled')?'apply disabled':e.message?.startsWith('Invalid cleanup')?'invalid options':'database or configuration error');process.exitCode=1}
 finally{await db?.$disconnect()}
}
