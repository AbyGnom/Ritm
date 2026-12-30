// Node 22+, PostgreSQL bin directory on PATH (or set PG_BIN).
// No application .env, existing database or existing HTTP server is used.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const backend = path.resolve(__dirname, '..');
const root = path.dirname(backend);
const work = path.join(backend, '.data');
fs.mkdirSync(work, {recursive:true});
const cwd = fs.mkdtempSync(path.join(work, 'qa-'));
const data = path.join(cwd, 'postgres');
const pg = name => path.join(process.env.PG_BIN || '', name);
const node = process.execPath;
const secret = () => randomBytes(32).toString('hex');
const env = {};
for (const key of ['PATH','SystemRoot','COMSPEC','PATHEXT','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA','APPDATA','LANG','RITM_BROWSER_EXE']) {
  if (process.env[key]) env[key] = process.env[key];
}
const run = (binary,args) => execFileSync(binary,args,{cwd,env,windowsHide:true,stdio:'inherit'});
async function port() {
  const socket = net.createServer();
  socket.listen(0,'127.0.0.1');
  await once(socket,'listening');
  const value = socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  return value;
}
async function suite(file,browser=false) {
  const webhook=file==='telegram-webhook.test.cjs', beta = webhook||file==='public-beta.test.cjs', mini = ['telegram-mini.test.cjs','mini-visual.cjs'].includes(file), mail=['email-auth.test.cjs','email-auth-visual.cjs'].includes(file);
  const httpPort = await port();
  const base = 'http://127.0.0.1:'+httpPort;
  const config = {...env,PORT:String(httpPort),HOST:'127.0.0.1',FRONTEND_DIR:root,
    TEST_BASE_URL:base,RITM_ALLOW_E2E:'1',RITM_TEST_EXPIRE_FIXTURE:'1',INVITE_SECRET:secret(),
    TELEGRAM_BOT_POLLING:'off',NODE_ENV:'test',
    ...(mini?{TELEGRAM_MINI_APP_ENABLED:'1',TELEGRAM_BOT_TOKEN:'123456789:DISPOSABLE_'+secret()}:{}),
    ...(mail?{RITM_MAIL_DRIVER:'test',RITM_EMAIL_REQUIRED:'1',PUBLIC_ORIGIN:base,RITM_TEST_MAILBOX_PATH:path.join(cwd,file+'.mailbox')}:{ }),
    ...(webhook?{TELEGRAM_BOT_MODE:'webhook',TELEGRAM_WEBHOOK_SECRET:secret(),TELEGRAM_BOT_USERNAME:'RitmQATestBot'}:{}),
    ...(beta?{NODE_ENV:'production',RITM_PUBLIC_BETA:'1',PUBLIC_ORIGIN:'https://qa.example.test',BETA_SIGNUP_CODE:secret()}:{}),
  };
  console.log('Testing',file);
  const server = spawn(node,['--require','./qa-check.cjs','dist/main.js'],{env:config,cwd,windowsHide:true,stdio:['ignore','pipe','inherit']});
  let ready=false;
  server.stdout.on('data',chunk=>{if(chunk.toString().includes('Ritm test server: '+base))ready=true});
  const done=once(server,'exit');
  try {
    for(let i=0;i<200 && !ready && server.exitCode===null;i++) await sleep(100);
    if(!ready)throw Error('QA API did not start');
    const health=await (await fetch(base+'/api/v1/health')).json();
    if(!health.ok || health.version!==fs.readFileSync(path.join(root,'version.txt'),'utf8').trim())throw Error('Health check or version mismatch');
    const args=browser?[path.join(root,'tests',file)]:['--test','test/'+file];
    if(browser){
      config.RITM_QA_OUTPUT=path.join(work,'screens',path.basename(cwd));
      fs.mkdirSync(config.RITM_QA_OUTPUT,{recursive:true});
      config.RITM_QA_SOFTWARE=process.env.RITM_QA_SOFTWARE||'';
    }
    const test=spawn(node,args,{env:config,cwd,windowsHide:true,stdio:'inherit',timeout:browser?600000:120000});
    const [code,signal]=await once(test,'exit');
    if(code!==0){
      process.exitCode=1;
      console.error('FAILED',file,signal||code);
    }else console.log('PASS',file);
  } finally {
    server.kill();
    await done;
  }
}
async function main(){
  const db='ritm_qa_'+randomBytes(4).toString('hex'),password=secret();
  const pwfile=path.join(cwd,'pg-password');
  const dbPort=await port();
  Object.assign(env,{PGHOST:'127.0.0.1',PGPORT:String(dbPort),PGUSER:'ritm_qa',PGPASSWORD:password,
    PRISMA_HIDE_UPDATE_MESSAGE:'1',DATABASE_URL:'postgresql://ritm_qa:'+password+'@127.0.0.1:'+dbPort+'/'+db});
  // Prisma CLI finds the nearest package.json. Generated clients resolve
  // their .env relative to node_modules/.prisma/client, independent of cwd.
  for(const name of ['src','test','prisma','release-check.mjs','package.json','tsconfig.json','node_modules/@prisma/client','node_modules/.prisma/client']){
    fs.cpSync(path.join(backend,name),path.join(cwd,name),{recursive:true,filter:src=>!path.basename(src).startsWith('.env')});
  }
  fs.writeFileSync(path.join(cwd,'qa-check.cjs'),`
    const url=process.env.DATABASE_URL;
    require('@prisma/client');
    if(process.env.DATABASE_URL!==url || process.env.DISCORD_BOT_TOKEN ||
       process.env.DISCORD_OAUTH_CLIENT_ID || process.env.RESEND_API_KEY || process.env.TELEGRAM_BOT_POLLING!=='off' ||
       (process.env.TELEGRAM_BOT_TOKEN && !process.env.TELEGRAM_BOT_TOKEN.startsWith('123456789:DISPOSABLE_')))
      throw Error('Unexpected integration or database configuration in QA');
  `);
  run(node,[require.resolve('typescript/bin/tsc'),'-p','tsconfig.json']);
  fs.writeFileSync(pwfile,password+'\n',{mode:0o600});
  try {
    run(pg('initdb'),['-D',data,'-U',env.PGUSER,'--pwfile='+pwfile,'--auth=scram-sha-256','--encoding=UTF8','--locale=C','--no-sync']);
  } finally {fs.unlinkSync(pwfile)}
  run(pg('pg_ctl'),['-D',data,'-l',path.join(cwd,'postgres.log'),'-o','-h 127.0.0.1 -p '+env.PGPORT,'-w','start']);
  try {
    run(pg('createdb'),[db]);
    run(node,[require.resolve('prisma/build/index.js'),'migrate','deploy']);
    const browser=process.argv[2]==='--browser';
    const filters=process.argv.slice(browser?3:2);
    const candidates=browser?['open-meeting-visual.cjs','company-shared-visual.cjs','company-camp-server.cjs','avatar-wardrobe-visual.cjs','quick-meeting.cjs','mini-visual.cjs','email-auth-visual.cjs']:
      fs.readdirSync(path.join(cwd,'test')).filter(file=>file.endsWith('.test.cjs'));
    const files=candidates.filter(file=>!filters.length||filters.some(filter=>file.includes(filter)));
    if(!files.length)throw Error('No matching tests');
    for(const file of files)await suite(file,browser);
    if(!browser){
      // Exercise backup and recovery only inside this disposable cluster.
      const copy=db+'_restore',dump=path.join(cwd,'qa.dump');
      run(pg('pg_dump'),['-Fc','--no-owner','-f',dump,db]);
      run(pg('createdb'),[copy]);
      run(pg('pg_restore'),['--exit-on-error','--single-transaction','--no-owner','-d',copy,dump]);
      const query=(database,sql)=>execFileSync(pg('psql'),['-XAt','-v','ON_ERROR_STOP=1','-d',database,'-c',sql],{cwd,env,encoding:'utf8'}).trim();
      const snapshot=database=>{
        const tables=query(database,"SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").split(/\r?\n/);
        if(!tables.includes('MeetingMessage')||!tables.includes('_prisma_migrations'))throw Error('Incomplete schema');
        return query(database,tables.map(name=>'SELECT count(*) FROM "' + name.replaceAll('"','""') + '"').join(';'));
      };
      if(snapshot(db)!==snapshot(copy))throw Error('Restore row counts differ');
      run(node,[require.resolve('prisma/build/index.js'),'migrate','status']);
      run(node,[require.resolve('prisma/build/index.js'),'migrate','diff','--from-schema-datasource','prisma/schema.prisma','--to-schema-datamodel','prisma/schema.prisma','--exit-code']);
      console.log('PASS PostgreSQL backup, restore and table counts');
    }
  } finally {run(pg('pg_ctl'),['-D',data,'-m','fast','-w','stop'])}
}
main().then(()=>fs.rmSync(cwd,{recursive:true,force:true,maxRetries:12,retryDelay:200})).catch(e=>{console.error(e.message);process.exitCode=1});
