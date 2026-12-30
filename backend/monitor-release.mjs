// Read-only release health and bot-readiness check. No credentials, identity data,
// messages, or provider tokens are accepted or printed. Run against your own host.
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
export function validateOrigin(input){
 let u;
 try{u=new URL(input)}catch{throw Error('Provide an exact HTTPS origin (or a local loopback HTTP origin)')}
 const loopback=['127.0.0.1','localhost','[::1]'].includes(u.hostname);
 if(u.origin!==input||u.username||u.password||!(u.protocol==='https:'||(loopback&&u.protocol==='http:')))
   throw Error('Provide an exact HTTPS origin (or a local loopback HTTP origin)');
 return u.origin;
}
export async function inspectRelease({origin,requireBots=false,requireOAuth=false,expectedRelease,timeoutMs=8000,fetcher=fetch}){
 origin=validateOrigin(origin);
 if(expectedRelease&&!/^[a-f0-9]{40}$/i.test(expectedRelease))throw Error('Expected release must be a full Git SHA');
 if(!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000)throw Error('Timeout must be 100–60000 ms');
 const result={ok:false,checkedAt:new Date().toISOString(),health:false,version:null,release:null,telegram:null,discord:null,oauthReady:null,failures:[]};
 const json=async path=>{
   const start=performance.now();
   try{
     const r=await fetcher(origin+path,{method:'GET',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
     const latencyMs=Math.round(performance.now()-start);
     if(!r.ok)return {error:'HTTP '+r.status,latencyMs};
     if(!/application\/json/i.test(r.headers.get('content-type')||''))return {error:'Unexpected content type',latencyMs};
     return {data:await r.json(),latencyMs};
   }catch{return {error:'Request failed or timed out',latencyMs:Math.round(performance.now()-start)}}
 };
 const [health,integrations]=await Promise.all([json('/api/v1/health'),json('/api/v1/integrations')]);
 result.healthLatencyMs=health.latencyMs;
 result.integrationLatencyMs=integrations.latencyMs;
 if(health.error)result.failures.push('Health: '+health.error);
 else if(health.data?.ok!==true)result.failures.push('Database / API not ready');
 else {
   result.health=true;
   if(typeof health.data.version==='string'&&/^[\w.-]{1,40}$/.test(health.data.version))result.version=health.data.version;
   if(typeof health.data.release==='string'&&/^[a-f0-9]{40}$/i.test(health.data.release))result.release=health.data.release.toLowerCase();
 }
 if(expectedRelease&&expectedRelease.toLowerCase()!==result.release)result.failures.push('Deployed release does not match expected SHA');
 if(integrations.error)result.failures.push('Integrations: '+integrations.error);
 else for(const provider of ['telegram','discord']){
   const state=integrations.data?.[provider];
   if(typeof state?.configured!=='boolean'||typeof state?.ready!=='boolean'){result.failures.push(provider+': invalid readiness response');continue;}
   result[provider]=state.configured?(state.ready?'ready':'unavailable'):'disabled';
   if((requireBots||state.configured)&&result[provider]!=='ready')result.failures.push(provider+': '+result[provider]);
   if(provider==='discord')result.oauthReady=state.oauthReady===true;
 }
 if(requireOAuth&&result.oauthReady!==true)result.failures.push('discord: OAuth not configured');
 result.ok=result.failures.length===0;
 return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
   const {values}=parseArgs({options:{origin:{type:'string'},'require-bots':{type:'boolean'},'require-oauth':{type:'boolean'},'expected-release':{type:'string'},'timeout-ms':{type:'string'}},strict:true});
   const result=await inspectRelease({origin:values.origin,requireBots:values['require-bots'],requireOAuth:values['require-oauth'],expectedRelease:values['expected-release'],timeoutMs:values['timeout-ms']?Number(values['timeout-ms']):8000});
   console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
 }catch(e){console.error(e.message);process.exitCode=1}
}
