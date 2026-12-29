// Startup for Render only: migrate the dedicated beta DB, then launch the
// existing backend. Never use development environment files or local data.
import {spawn} from 'node:child_process';
const origin=process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL;
let url;try{url=new URL(origin)}catch{throw Error('An HTTPS public origin is required')}
if(url.protocol!=='https:'||url.origin!==origin||url.username||url.password)throw Error('PUBLIC_ORIGIN must be the exact HTTPS origin');
if(process.env.NODE_ENV!=='production'||process.env.RITM_PUBLIC_BETA!=='1')throw Error('Render must run the restricted public beta in production mode');
if(!process.env.BETA_SIGNUP_CODE||process.env.BETA_SIGNUP_CODE.length<12)throw Error('Set a beta access code with at least 12 characters');
if(!process.env.DATABASE_URL||!process.env.INVITE_SECRET||process.env.INVITE_SECRET.length<32)throw Error('Database connection and invite secret are required');
process.env.PUBLIC_ORIGIN=url.origin;
// First closed beta deliberately uses the website and bot commands, not Mini App.
process.env.TELEGRAM_MINI_APP_ENABLED='0';
if(process.env.DISCORD_OAUTH_CLIENT_ID&&!process.env.DISCORD_OAUTH_REDIRECT_URI)process.env.DISCORD_OAUTH_REDIRECT_URI=url.origin+'/api/v1/integrations/discord/callback';
process.env.HOST=process.env.HOST||'0.0.0.0';
// Keep connection counts low on a shared free instance.
const db=new URL(process.env.DATABASE_URL);
if(!db.searchParams.has('connection_limit'))db.searchParams.set('connection_limit','5');
process.env.DATABASE_URL=db.toString();
const run=(args)=>new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,args,{stdio:'inherit',env:process.env});
 const forward=(sig)=>child.kill(sig);const term=()=>forward('SIGTERM'),intr=()=>forward('SIGINT');
 process.once('SIGTERM',term);process.once('SIGINT',intr);
 child.once('error',reject);child.once('exit',(code,signal)=>{process.removeListener('SIGTERM',term);process.removeListener('SIGINT',intr);resolve(code??(signal?1:0))});
});
const migration=await run(['node_modules/prisma/build/index.js','migrate','deploy']);
if(migration!==0)process.exit(migration);
process.exitCode=await run(['dist/main.js']);
