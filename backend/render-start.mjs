// Startup for Render only: migrate the dedicated beta DB, then launch the
// existing backend. Never use development environment files or local data.
import {spawn} from 'node:child_process';
import {validateRelease,checkBuild} from './release-check.mjs';
const {origin,db,callback}=validateRelease(process.env);
checkBuild();
process.env.PUBLIC_ORIGIN=origin;
// First closed beta deliberately uses the website and bot commands, not Mini App.
process.env.TELEGRAM_MINI_APP_ENABLED='0';
if(process.env.DISCORD_OAUTH_CLIENT_ID&&!process.env.DISCORD_OAUTH_REDIRECT_URI)process.env.DISCORD_OAUTH_REDIRECT_URI=callback;
process.env.HOST=process.env.HOST||'0.0.0.0';
// Keep connection counts low on a shared free instance.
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
