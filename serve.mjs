import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.glb':'model/gltf-binary','.webp':'image/webp'};
const server=http.createServer(async(req,res)=>{
 try {
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const local=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  const rel=path.relative(root,local);
  if((path.extname(local)==='.glb'&&!rel.startsWith('assets'+path.sep))||rel.startsWith('..')||path.isAbsolute(rel)||!types[path.extname(local)]||rel.split(path.sep).some(x=>x.startsWith('.')||x==='node_modules')){res.writeHead(404);res.end('Not found');return;}
  const bytes=await fs.readFile(local);res.writeHead(200,{'Content-Type':types[path.extname(local)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(bytes)
 } catch {res.writeHead(404);res.end('Not found')}
});
server.listen(8000,'127.0.0.1',()=>console.log('Ритм: http://127.0.0.1:8000'));
