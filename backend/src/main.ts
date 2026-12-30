import 'reflect-metadata';
import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Request, Response, NextFunction } from 'express';
import express from 'express';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseModule } from './database.module';
import { PrismaService } from './prisma.service';
import { AuthModule } from './auth.module';
import { MeetingsModule } from './meetings.module';
import { CompaniesModule } from './companies.module';
import { IntegrationsModule } from './integrations.module';
import {miniEnabled,validateMiniConfig} from './telegram-mini';
import {validateMailConfig} from './email-auth';
@Controller()
class HealthController { constructor(private readonly db:PrismaService){} @Get('health') async health(){try{await this.db.$queryRaw`SELECT 1`;const release=process.env.RITM_RELEASE_SHA||process.env.RENDER_GIT_COMMIT||process.env.NF_GIT_SHA||'';return {ok:true,version:'0.3.6',...(/^[0-9a-f]{40}$/i.test(release)?{release}: {})}}catch{throw new ServiceUnavailableException('База данных недоступна.')}} }
@Module({imports:[DatabaseModule,AuthModule,MeetingsModule,CompaniesModule,IntegrationsModule],controllers:[HealthController]})
class AppModule{}
async function bootstrap(){
 if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required');
 if(!process.env.INVITE_SECRET||process.env.INVITE_SECRET.length<32)throw Error('Set INVITE_SECRET to a unique random secret of at least 32 characters');
 const mail=validateMailConfig(process.env);
 validateMiniConfig(process.env);
 if(process.env.RITM_TRUST_PROXY_HOPS!==undefined&&(process.env.RITM_TRUST_PROXY_HOPS!=='1'||process.env.NODE_ENV!=='production'))throw Error('RITM_TRUST_PROXY_HOPS permits only one trusted production proxy');
 if(process.env.NODE_ENV==='production'&&!process.env.PUBLIC_ORIGIN)throw Error('PUBLIC_ORIGIN is required in production');
 const beta=process.env.RITM_PUBLIC_BETA==='1';
 if(beta&&(process.env.NODE_ENV!=='production'||!process.env.BETA_SIGNUP_CODE||process.env.BETA_SIGNUP_CODE.length<12||!/^https:\/\/[^/]+$/.test(process.env.PUBLIC_ORIGIN||'')))throw Error('Public beta requires HTTPS and a private registration code.');
 if(beta&&miniEnabled())throw Error('Mini App is deferred for this closed beta.');
 const app=await NestFactory.create(AppModule,{bodyParser:false});
 app.setGlobalPrefix('api/v1');app.enableShutdownHooks();
 const server=app.getHttpAdapter().getInstance() as express.Express;
 server.disable('x-powered-by');
 if((process.env.NODE_ENV==='production'&&process.env.RENDER==='true')||process.env.RITM_TRUST_PROXY_HOPS==='1')server.set('trust proxy',1);
 // Public frontend files are explicitly allowlisted. Never expose source, .env, DB or node_modules.
 server.use((req:Request,res:Response,next:NextFunction)=>{
   res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
   if(beta){res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('Strict-Transport-Security','max-age=31536000');}
   if(req.path.startsWith('/api/'))res.setHeader('Cache-Control','no-store');
   if(['POST','PUT','PATCH','DELETE'].includes(req.method)){
    const expected=process.env.PUBLIC_ORIGIN||req.protocol+'://'+req.get('host');
    if(req.get('sec-fetch-site')==='cross-site'||(req.get('origin')&&req.get('origin')!==expected)){res.status(403).json({message:'Источник запроса запрещён.'});return}
    if(req.method!=='DELETE'&&!req.is('application/json')){res.status(415).json({message:'Требуется JSON.'});return}
   }
   next()
 });
 // A public temporary QA tunnel must not expose the ordinary site or its
 // unrelated signup/guest APIs; use a separate database and allowlist.
 if(process.env.TELEGRAM_MINI_APP_ONLY==='1'){
   if(!miniEnabled()||!process.env.TELEGRAM_MINI_APP_ALLOW_IDS?.split(',').some(id=>/^\d+$/.test(id.trim())))throw Error('Mini-only pilot requires an explicit Telegram tester allowlist');
   server.use((req:Request,res:Response,next:NextFunction)=>{
     const p=req.path;
     if(req.method==='GET'&&(p==='/'||p==='/index.html')){res.redirect(302,'/mini');return}
     const asset=req.method==='GET'&&(/^\/(mini\/?|css\/(mini|golos)\.css|js\/mini\.js|assets\/mini-boss-(idle|celebrate)\.webp|assets\/fonts\/golos-text-[a-z-]+\.woff2)$/.test(p));
     const api=/^\/api\/v1\/(health|auth\/telegram-mini|workspace|mini\/(invite|request)|meetings(\/[0-9a-f-]{36}(\/(vote|confirm|access\/[0-9a-f-]{36}))?)?|companies\/[0-9a-f-]{36}(\/chat)?|member-meetings\/[0-9a-f-]{36}\/vote)$/.test(p);
     if(!asset&&!api){res.status(404).send('Эта функция недоступна в закрытом тесте.');return}next();
   });
 }
 server.use(express.json({limit:'64kb'}));
 const root=resolve(process.env.FRONTEND_DIR||resolve(__dirname,'../..'));
 for(const path of ['css','js','assets'])server.use('/'+path,express.static(resolve(root,path),{dotfiles:'deny',index:false,fallthrough:false}));
 server.get(['/mini','/mini/'],(_req,res)=>{
    if(!miniEnabled()){res.status(404).send('Telegram Mini App пока не включено.');return}
    const bot=process.env.TELEGRAM_MINI_APP_BOT_USERNAME||'';
    const username=/^[A-Za-z0-9_]{5,32}$/.test(bot)?bot:'';
    const pilot=process.env.TELEGRAM_MINI_APP_ONLY==='1';
    const html=readFileSync(resolve(root,'mini.html'),'utf8').replace('</head>','<meta name="ritm-mini-bot" content="'+username+'">\n<meta name="ritm-mini-pilot" content="'+(pilot?'1':'0')+'">\n</head>');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    res.type('html').send(html);
 });
 if(beta)server.get('/robots.txt',(_req,res)=>res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
 server.get('/logo.svg',(_req,res)=>res.sendFile(resolve(root,'logo.svg')));
 server.get(['/', '/index.html'],(_req,res)=>{
    const html=readFileSync(resolve(root,'index.html'),'utf8').replace('</head>','<meta name="ritm-backend" content="/api/v1"><meta name="ritm-meeting-chat" content="2">\n<meta name="ritm-email" content="'+(mail.driver==='off'?'off':mail.required?'required':'enabled')+'">\n'+(beta?'<meta name="ritm-beta" content="closed">\n':'')+'</head>');
    res.setHeader('Cache-Control','no-store');res.type('html').send(html);
 });
 const listenHost=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||3100);
 await app.listen(port,listenHost);console.log('Ritm test server: http://'+listenHost+':'+port);
}
bootstrap().catch(e=>{console.error(e instanceof Error?e.message:'Server failed');process.exit(1)});
