import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'public');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
http.createServer(async(req,res)=>{try{let p=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(p===path.join(root,'config.js')){res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});return res.end('window.VIRALIZE_CONFIG={mode:"demo"};')}if(p!==root&&!p.startsWith(root+path.sep)){res.writeHead(403);return res.end('Forbidden')}try{if(!(await stat(p)).isFile())p=path.join(root,'index.html')}catch{p=path.join(root,'index.html')}res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await readFile(p));}catch{res.writeHead(500);res.end('Erro')}}).listen(8080,'127.0.0.1',()=>console.log('Viralize Delivery: http://localhost:8080'));
