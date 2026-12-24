// Viralize Delivery Cloudflare — same-origin API; no database credentials in browser.
const te=new TextEncoder(), uuid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
const DAY=86400000, SESSION_AGE=7*DAY, MAX_IMAGE=3*1024*1024;
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
class ApiError extends Error{constructor(message,status=400){super(message);this.status=status}}
const err=(message,status)=>{throw new ApiError(message,status)};
const db=(env,sql,...params)=>env.DB.prepare(sql).bind(...params);
const one=(env,sql,...params)=>db(env,sql,...params).first();
const all=async(env,sql,...params)=>(await db(env,sql,...params).all()).results||[];
const run=(env,sql,...params)=>db(env,sql,...params).run();
const changes=r=>Number(r?.meta?.changes||0);
const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('');
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const sha=async(v)=>hex(await crypto.subtle.digest('SHA-256',te.encode(v)));
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0}
function validateSecrets(env){if(typeof env.AUTH_SECRET!=='string'||env.AUTH_SECRET.length<32)err('Configure o Secret AUTH_SECRET (mínimo 32 caracteres aleatórios).',503)}
// Password stretching runs in the HTTPS browser (PBKDF2-SHA256, 600k rounds).
// The Worker accepts only its derived proof and stores a separately peppered verifier.
// A proof is password-equivalent: never log or persist it on the client.
async function authHmac(env,value){validateSecrets(env);const k=await crypto.subtle.importKey('raw',te.encode(env.AUTH_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,te.encode(value)))}
const passwordSalt=(env,e)=>authHmac(env,'vd-password-salt-v3:'+e);
function proof(v){if(typeof v!=='string'||! /^[0-9a-f]{64}$/.test(v))err('Senha inválida ou versão do aplicativo desatualizada. Recarregue a página.');return v}
async function passwordHash(env,e,v){return 'p3$'+await authHmac(env,'vd-password-verifier-v3:'+e+':'+proof(v))}
const legacyHash=v=>typeof v==='string'&&(/^[0-9a-f]{64}$/.test(v)||v==='reset-required');
function text(v,max=100,required=false){if(typeof v!=='string')err('Campo de texto inválido');v=v.trim();if(v.length>max||(required&&!v.length))err('Campo inválido ou muito longo');return v}
function email(v){v=text(v,254,true).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))err('E-mail inválido');return v}
function phone(v,required=true){const n=text(v,30,required).replace(/\D/g,'');if((n.length<10&&required)||n.length>15)err('WhatsApp inválido');return n}
function num(v,max=100000){if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>max)err('Valor inválido');return Math.round(v*100)/100}
function int(v,max=100000){if(!Number.isInteger(v)||v<0||v>max)err('Número inteiro inválido');return v}
function bool(v){if(v===true||v===1)return 1;if(v===false||v===0)return 0;err('Valor booleano inválido')}
function id(v){if(typeof v!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))err('Identificador inválido');return v}
function slug(v){v=text(v,50,true);if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v)||['painel','pedido','setup','api'].includes(v))err('Link inválido ou reservado');return v}
function list(v,max=40){if(!Array.isArray(v)||v.length>max)err('Lista inválida');return v}
// V4 stores the new configuration in the existing JSON options column.
function optionList(v,max=60){const opts=list(v,max).map(x=>({name:text(x?.name,100,true),price:num(x?.price,10000)}));if(new Set(opts.map(x=>x.name.toLowerCase())).size!==opts.length)err('Opções duplicadas');return opts}
function productOptions(v){
 if(Array.isArray(v))return optionList(v,40);
 if(!v||typeof v!=='object'||v.version!==2)err('Configuração de opções inválida');
 const size=text(v.size||'',40),extras=optionList(v.extras||[],40),groups=list(v.groups||[],12).map(g=>{
  const name=text(g?.name,80,true),min=int(g?.min,60),max=int(g?.max,60),rule=g?.rule,items=optionList(g?.items,60);
  if(!['sum','highest','average'].includes(rule)||max<1||min>max||max>items.length)err('Limites inválidos no grupo '+name);
  return{name,min,max,rule,items};
 });
 if(new Set(groups.map(g=>g.name.toLowerCase())).size!==groups.length)err('Nomes de grupos duplicados');
 if(groups.reduce((n,g)=>n+g.items.length,0)>200)err('Limite de 200 opções por produto');
 return {version:2,size,extras,groups};
}
function config(p){return Array.isArray(p.options)?{size:'',extras:p.options,groups:[]}:(p.options||{size:'',extras:[],groups:[]})}
function productLabel(p){const size=config(p).size;return p.name+(size?' · '+size:'')}
function orderChoices(p,v){
 const groups=config(p).groups||[],requested=list(v||[],12),byName=new Map();
 for(const r of requested){const name=text(r?.group,80,true);if(byName.has(name)||!groups.some(g=>g.name===name))err('Grupo indisponível: '+name);byName.set(name,list(r?.names,60).map(x=>text(x,100,true)))}
 return groups.map(g=>{
  const names=byName.get(g.name)||[];
  if(names.length<g.min||names.length>g.max||new Set(names).size!==names.length)err(g.name+': escolha '+(g.min===g.max?'exatamente '+g.min:'de '+g.min+' a '+g.max)+' opção(ões)');
  const items=names.map(n=>{const item=g.items.find(x=>x.name===n);if(!item)err('Opção indisponível em '+g.name);return item});
  const prices=items.map(x=>Math.round(x.price*100)),sum=prices.reduce((n,x)=>n+x,0),charge=!items.length?0:g.rule==='highest'?Math.max(...prices):g.rule==='average'?Math.round(sum/items.length):sum;
  return{group:g.name,items,charge:charge/100};
 }).filter(g=>g.items.length);
}
const fields={stores:['name','slug','whatsapp','plan','description','logo_url','banner_url','color','address','eta','active','is_open','delivery_enabled','pickup_enabled','default_fee','min_order','payment_methods','open_time','close_time','closed_days','free_over','coupons','cashback_pct','couriers','pix_key','pix_city'],categories:['name','position'],products:['name','description','price','position','category_id','active','image_url','options'],zones:['name','fee']};
function imageUrl(v,storeId,origin){v=text(v,2000);if(!v)return '';let u;try{u=new URL(v,origin)}catch{err('URL de imagem inválida')}if(u.protocol!=='https:'&&u.origin!==origin)err('Use uma URL HTTPS');if(u.origin===origin&&u.pathname.startsWith('/api/media/')&&!u.pathname.startsWith('/api/media/'+storeId+'/'))err('Imagem pertence a outra empresa',403);return u.href}
function sanitize(table,body,storeId,origin,isAdmin=false,create=false){if(!body||typeof body!=='object'||Array.isArray(body))err('Dados inválidos');const ret={};for(const k of fields[table]){if(!Object.hasOwn(body,k))continue;const v=body[k];switch(k){
case 'name':ret[k]=text(v,table==='categories'?70:100,true);break;
case 'slug':if(!isAdmin)err('Campo reservado à Viralize',403);ret[k]=slug(v);break;
case 'plan':if(!isAdmin)err('Campo reservado à Viralize',403);if(!['Básico','Pro','Premium'].includes(v))err('Plano inválido');ret[k]=v;break;
case 'active':if(table==='stores'&&!isAdmin)err('Campo reservado à Viralize',403);ret[k]=bool(v);break;
case 'whatsapp':ret[k]=phone(v);break;
case 'description':ret[k]=text(v,400);break;
case 'logo_url':case 'banner_url':case 'image_url':ret[k]=imageUrl(v,storeId,origin);break;
case 'color':if(!/^#[a-fA-F0-9]{6}$/.test(v))err('Cor inválida');ret[k]=v;break;
case 'address':ret[k]=text(v,250);break;
case 'eta':ret[k]=text(v,60);break;
case 'is_open':case 'delivery_enabled':case 'pickup_enabled':ret[k]=bool(v);break;
case 'open_time':case 'close_time':{const t=text(v,5);if(t&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))err('Horário inválido');ret[k]=t;break}
case 'coupons':ret[k]=text(v,1000);break;
case 'closed_days':{const t=text(v,20);if(!/^([0-6](,[0-6])*)?$/.test(t))err('Dias fechados: use números de 0 a 6');ret[k]=t;break}
case 'couriers':ret[k]=text(v,500);break;
case 'pix_key':ret[k]=text(v,77);break;
case 'pix_city':ret[k]=text(v,15);break;
case 'cashback_pct':ret[k]=Math.min(num(v),50);break;
case 'free_over':case 'default_fee':case 'min_order':case 'price':case 'fee':ret[k]=num(v);break;
case 'position':ret[k]=int(v,100000);break;
case 'category_id':ret[k]=v===null||v===''?null:id(v);break;
case 'payment_methods':{const p=list(v,20).map(x=>text(x,80,true));if(!p.length)err('Informe uma forma de pagamento');ret[k]=JSON.stringify([...new Set(p)]);break}
case 'options':ret[k]=JSON.stringify(productOptions(v));break;
}}if(create&&!ret.name)err('Nome obrigatório');if(create&&table==='stores'&&(!ret.slug||!ret.whatsapp))err('Link e WhatsApp obrigatórios');if(create&&table==='products'&&ret.price===undefined)err('Preço obrigatório');if(create&&table==='zones'&&ret.fee===undefined)err('Taxa obrigatória');return ret}
function decode(row){if(!row)return null;const out={...row};for(const k of ['options','payment_methods','items'])if(typeof out[k]==='string'){try{out[k]=JSON.parse(out[k])}catch{out[k]=[]}}return out}
function publicStore(s){const r=decode(s);delete r.plan;delete r.coupons;delete r.couriers;delete r.created_at;return r}
function filter(url,k){const v=url.searchParams.get(k);if(!v?.startsWith('eq.'))err('Filtro obrigatório: '+k);return id(v.slice(3))}
async function body(req){const len=Number(req.headers.get('Content-Length')||0);if(len>500000)err('Requisição muito grande',413);const t=await req.text();if(t.length>500000)err('Requisição muito grande',413);try{const v=JSON.parse(t||'{}');if(!v||Array.isArray(v)||typeof v!=='object')err('Dados inválidos');return v}catch(e){if(e instanceof ApiError)throw e;err('JSON inválido')}}
function cookie(req){const v=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-vd_session=([0-9a-f]{64})(?:;|$)/);return v?.[1]||''}
const sessionCookie=t=>'__Host-vd_session='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+Math.floor(SESSION_AGE/1000);
const clearCookie='__Host-vd_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
async function getUser(env,req,required=true){const token=cookie(req);if(!token){if(required)err('Entre no painel.',401);return null}
 const u=await one(env,'SELECT u.id,u.email,u.role,s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?',await sha(token),Date.now());if(!u&&required)err('Sessão expirada. Entre novamente.',401);return u}
async function newSession(env,user){const token=random(32);await run(env,'INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)',await sha(token),user.id,Date.now()+SESSION_AGE);return token}
function admin(u){if(u.role!=='admin')err('Acesso reservado à Viralize',403)}
async function canManage(env,u,sid){if(u.role==='admin'){if(!await one(env,'SELECT id FROM stores WHERE id=?',sid))err('Empresa não encontrada',404);return}if(!await one(env,'SELECT 1 FROM store_members WHERE store_id=? AND user_id=?',sid,u.id))err('Acesso negado',403)}
async function rate(env,key,limit,seconds){const h=await sha(key),t=Math.floor(Date.now()/1000);const row=await one(env,`INSERT INTO auth_attempts(key_hash,window_start,count) VALUES(?,?,1)
ON CONFLICT(key_hash) DO UPDATE SET count=CASE WHEN window_start<=? THEN 1 ELSE count+1 END,window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END RETURNING count`,h,t,t-seconds,t-seconds);if(row.count>limit)err('Muitas tentativas. Aguarde alguns minutos.',429)}
const ip=req=>req.headers.get('CF-Connecting-IP')||'unknown';
async function auth(env,req,path){validateSecrets(env);
 if(path==='session'&&req.method==='GET'){const u=await getUser(env,req,false);return json({authenticated:!!u,admin:u?.role==='admin',email:u?.email||null})}
 if(req.method!=='POST')err('Método inválido',405);
 if(path==='logout'){const u=await getUser(env,req,false);if(u)await run(env,'DELETE FROM sessions WHERE token_hash=?',u.token_hash);return json({ok:true},200,{'Set-Cookie':clearCookie})}
 const b=await body(req);
 // Same pseudorandom salt for this email regardless of account existence.
 if(path==='salt')return json({salt:await passwordSalt(env,email(b.email))});
 if(path==='setup'){
  await rate(env,'setup-v3:'+ip(req),6,300);if(!env.BOOTSTRAP_KEY||env.BOOTSTRAP_KEY.length<24)err('Configure o Secret BOOTSTRAP_KEY antes da instalação.',503);
  const supplied=text(b.bootstrap_key,256,true);if(!equal(await sha(supplied),await sha(env.BOOTSTRAP_KEY)))err('Código de instalação inválido',403);
  const e=email(b.email),hash=await passwordHash(env,e,b.password_proof);
  const existing=await one(env,"SELECT id,email,password_hash,role FROM users WHERE role='admin'");
  let user;
  if(existing){
   // One-time migration of the pre-existing V2 admin. No deletion of data or membership.
   if(existing.email.toLowerCase()!==e||!legacyHash(existing.password_hash))err('Administrador já possui senha. Use o painel.',409);
   const result=await env.DB.batch([db(env,"UPDATE users SET password_hash=?,must_change=0 WHERE id=? AND role='admin' AND password_hash=?",hash,existing.id,existing.password_hash),db(env,'DELETE FROM sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND password_hash=?)',existing.id,existing.id,hash)]);
   if(!changes(result[0]))err('Administrador já atualizado. Use o painel.',409);
   user=existing;
  }else{
   user={id:uuid(),email:e,role:'admin'};
   try{await run(env,'INSERT INTO users(id,email,password_hash,role,created_at) VALUES(?,?,?,?,?)',user.id,e,hash,'admin',now())}catch{err('Administrador já criado ou e-mail em uso.',409)}
  }
  const token=await newSession(env,user);return json({authenticated:true,email:e,admin:true},201,{'Set-Cookie':sessionCookie(token)});
 }
 if(path==='signin'){const e=email(b.email);await rate(env,'login-v3-ip:'+ip(req),30,300);await rate(env,'login-v3-email:'+e,8,300);const hash=await passwordHash(env,e,b.password_proof);const u=await one(env,'SELECT id,email,password_hash,role FROM users WHERE email=?',e);if(!u||!equal(u.password_hash,hash))err('E-mail ou senha inválida. Se seu acesso era por chave, solicite uma nova senha à Viralize.',401);const token=await newSession(env,u);return json({authenticated:true,email:u.email,admin:u.role==='admin'},200,{'Set-Cookie':sessionCookie(token)})}
 if(path==='rotate'){const u=await getUser(env,req);await rate(env,'rotate-v3:'+u.id,8,300);const old=await passwordHash(env,u.email,b.password_proof),record=await one(env,'SELECT password_hash FROM users WHERE id=?',u.id);if(!equal(record?.password_hash,old))err('Senha atual inválida',400);const hash=await passwordHash(env,u.email,b.new_password_proof);if(equal(old,hash))err('Escolha uma senha diferente da atual');const result=await env.DB.batch([db(env,'UPDATE users SET password_hash=?,must_change=0 WHERE id=? AND password_hash=?',hash,u.id,old),db(env,'DELETE FROM sessions WHERE user_id=? AND token_hash<>? AND EXISTS(SELECT 1 FROM users WHERE id=? AND password_hash=?)',u.id,u.token_hash,u.id,hash)]);if(!changes(result[0]))err('A senha foi alterada. Entre novamente.',409);return json({ok:true})}
 err('Rota não encontrada',404)
}
export function withinHours(s,date=new Date()){const l=new Date(date.getTime()-3*3600000),now=l.getUTCHours()*60+l.getUTCMinutes(),mins=t=>+t.slice(0,2)*60 + +t.slice(3);let day=l.getUTCDay(),open=true;if(s.open_time&&s.close_time){const a=mins(s.open_time),b=mins(s.close_time);if(a<b)open=now>=a&&now<b;else if(a>b){open=now>=a||now<b;if(now<b)day=(day+6)%7}}return open&&!String(s.closed_days||'').split(',').includes(String(day))}
export function couponCents(s,code,sub){code=String(code||'').trim().toUpperCase();if(!code)return 0;for(const line of String(s.coupons||'').split('\n')){const [c,v='']=line.split('=').map(x=>x.trim());if(c.toUpperCase()!==code)continue;const n=Number(v.replace('%','').replace(',','.'));if(!(n>0))break;return Math.min(sub,Math.round(v.endsWith('%')?sub*Math.min(n,100)/100:n*100))}err('Cupom inválido')}
async function menu(env,s){const st=await one(env,'SELECT * FROM stores WHERE slug=? AND active=1',slug(s));if(!st)return null;const [categories,products,zones]=await Promise.all([all(env,'SELECT * FROM categories WHERE store_id=? ORDER BY position,name',st.id),all(env,'SELECT * FROM products WHERE store_id=? AND active=1 AND (stock IS NULL OR stock>0) ORDER BY position,name',st.id),all(env,'SELECT * FROM zones WHERE store_id=? ORDER BY name',st.id)]);return{store:{...publicStore(st),is_open:!!st.is_open&&withinHours(st),free_over:st.free_over||0},categories,products:products.map(decode),zones}}
const cents=v=>Math.round(num(Number(v))*100);
async function placeOrder(env,req,b){const s=await one(env,'SELECT * FROM stores WHERE slug=? AND active=1 AND is_open=1',slug(b.p_slug));if(!s)err('Estabelecimento fechado ou indisponível');
 const o=b.p_order;if(!o||typeof o!=='object')err('Pedido inválido');if(!withinHours(s))err('Estabelecimento fechado neste horário');const customer=text(o.customer_name,100,true),ph=phone(o.customer_phone),mode=o.fulfillment;const orderId=o.request_id?id(o.request_id):uuid();const earlier=await one(env,'SELECT * FROM orders WHERE id=?',orderId);if(earlier){if(earlier.store_id!==s.id||earlier.customer_phone!==ph)err('Identificador de pedido inválido',409);return decode(earlier);}
 if(!['delivery','pickup'].includes(mode)||mode==='delivery'&&!s.delivery_enabled||mode==='pickup'&&!s.pickup_enabled)err('Modalidade indisponível');
 const pm=decode(s).payment_methods,pay=text(o.payment,80,true);if(!pm.includes(pay))err('Forma de pagamento indisponível');
 await rate(env,'order-ip:'+ip(req)+':'+s.id,25,300);
 let zone=null,fee=0,addr='';if(mode==='delivery'){addr=text(o.address,250,true);if(addr.length<5)err('Informe o endereço completo');
 if(o.zone_id){const z=await one(env,'SELECT * FROM zones WHERE id=? AND store_id=?',id(o.zone_id),s.id);if(!z)err('Bairro não atendido');zone=z.id;fee=cents(z.fee)}
 else{if(await one(env,'SELECT 1 FROM zones WHERE store_id=? LIMIT 1',s.id))err('Selecione um bairro');fee=cents(s.default_fee)}}
 const ls=list(o.items,50);if(!ls.length)err('Carrinho vazio');let subtotal=0;const items=[];
 // One indexed store query, not one DB query per cart item.
 const productIds=[...new Set(ls.map(x=>id(x.product_id)))];const products=await all(env,'SELECT * FROM products WHERE store_id=? AND active=1 AND id IN ('+productIds.map(()=>'?').join(',')+')',s.id,...productIds);
 for(const ln of ls){const p=decode(products.find(x=>x.id===ln.product_id));if(!p)err('Produto indisponível');const qty=int(ln.qty,20);if(qty<1)err('Quantidade inválida');
 const names=list(ln.extras||[],40).map(x=>text(x,100,true));if(new Set(names).size!==names.length)err('Adicional duplicado');
 const extras=names.map(n=>{const x=config(p).extras.find(v=>v.name===n);if(!x)err('Adicional indisponível');return x});
 const choices=orderChoices(p,ln.choices);
 subtotal+=qty*(cents(p.price)+extras.reduce((n,x)=>n+cents(x.price),0)+choices.reduce((n,x)=>n+Math.round(x.charge*100),0));
 items.push({product_id:p.id,name:productLabel(p),price:p.price,qty,extras,choices,note:text(ln.note||'',250)});}

 if(subtotal<cents(s.min_order))err('Pedido abaixo do valor mínimo');if(s.free_over>0&&subtotal>=cents(s.free_over))fee=0;
 const token=uuid(),timestamp=now(),code=random(4).toUpperCase(),notes=text(o.notes||'',300),since=new Date(Date.now()-300000).toISOString();
 const discount=couponCents(s,o.coupon,subtotal);
 const scheduled=text(o.scheduled||'',16);if(scheduled){const t=Date.parse(scheduled+':00-03:00');if(!(t>Date.now()&&t<Date.now()+7*86400000))err('Agende para os próximos 7 dias')}
 const need={};for(const i of o.items)need[i.id]=(need[i.id]||0)+Number(i.qty);for(const [pid,q] of Object.entries(need)){const p=await one(env,'SELECT name,stock FROM products WHERE id=? AND store_id=?',pid,s.id);if(p&&p.stock!==null&&p.stock<q)err('Estoque insuficiente: '+p.name)}
 let result;try{result=await run(env,`INSERT INTO orders(id,store_id,tracking_token,code,created_at,updated_at,customer_name,customer_phone,fulfillment,zone_id,address,payment,notes,items,subtotal,delivery_fee,total,discount)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE
 EXISTS(SELECT 1 FROM stores WHERE id=? AND active=1 AND is_open=1)
 AND (SELECT count(*) FROM orders WHERE store_id=? AND customer_phone=? AND created_at>?)<5`,
 orderId,s.id,token,code,timestamp,timestamp,customer,ph,mode,zone,addr,pay,notes,JSON.stringify(items),subtotal/100,fee/100,(subtotal-discount+fee)/100,discount/100,s.id,s.id,ph,since)}catch(e){const existing=await one(env,'SELECT * FROM orders WHERE id=? AND store_id=? AND customer_phone=?',orderId,s.id,ph);if(existing)return decode(existing);throw e}
 if(result?.meta?.changes!==0){for(const [pid,q] of Object.entries(need))await run(env,'UPDATE products SET stock=max(stock-?,0) WHERE id=? AND store_id=? AND stock IS NOT NULL',q,pid,s.id);if(scheduled)await run(env,'UPDATE orders SET scheduled=? WHERE id=?',scheduled,orderId)}
 if(!changes(result))err('Loja indisponível ou muitas tentativas de pedido.',429);
 return decode(await one(env,'SELECT * FROM orders WHERE id=?',orderId))
}
async function mgmt(env,sid,b){const a=b.action,money=v=>Math.round(num(Number(v))*100)/100;
 const openCash=()=>one(env,'SELECT * FROM cash_sessions WHERE store_id=? AND closed_at IS NULL',sid);
 const sales="SELECT total,payment,updated_at AS at FROM orders WHERE store_id=?1 AND status='delivered' UNION ALL SELECT total,payment,closed_at FROM tabs WHERE store_id=?1 AND closed_at IS NOT NULL";
 const expected=async c=>money(c.opening+(await one(env,`SELECT coalesce(sum(total),0) v FROM (${sales}) WHERE payment LIKE 'Dinheiro%' AND at>=?2`,sid,c.opened_at)).v);
 if(a==='report'){const period=async days=>{const since=new Date(Date.now()-3*3600000-(days-1)*86400000).toISOString().slice(0,10);return{total:await one(env,`SELECT count(*) n,coalesce(sum(total),0) v FROM (${sales}) WHERE date(at,'-3 hours')>=?2`,sid,since),pay:await all(env,`SELECT payment,sum(total) v FROM (${sales}) WHERE date(at,'-3 hours')>=?2 GROUP BY payment`,sid,since)}};
  const rows=await all(env,"SELECT items FROM orders WHERE store_id=?1 AND status='delivered' AND created_at>=?2 UNION ALL SELECT items FROM tabs WHERE store_id=?1 AND closed_at>=?2",sid,new Date(Date.now()-30*86400000).toISOString()),top={};for(const r of rows)for(const i of JSON.parse(r.items))top[i.name]=(top[i.name]||0)+i.qty;
  const c=await openCash();return{today:await period(1),month:await period(30),top:Object.entries(top).sort((x,y)=>y[1]-x[1]).slice(0,5),cash:c?{opening:c.opening,expected:await expected(c)}:null,rating:await one(env,'SELECT count(*) n,avg(stars) v FROM reviews WHERE store_id=?',sid)}}
 if(a==='cash_open'){if(await openCash())err('Já existe um caixa aberto');await run(env,'INSERT INTO cash_sessions(id,store_id,opened_at,opening) VALUES(?,?,?,?)',uuid(),sid,now(),money(b.value))}
 if(a==='cash_close'){const c=await openCash();if(!c)err('Nenhum caixa aberto');const e=await expected(c),v=money(b.value);await run(env,'UPDATE cash_sessions SET closed_at=?,counted=?,expected=? WHERE id=?',now(),v,e,c.id);return{expected:e,difference:money(Math.abs(v-e))*(v<e?-1:1)}}
 if(a==='tab_new')await run(env,'INSERT INTO tabs(id,store_id,label,opened_at) VALUES(?,?,?,?)',uuid(),sid,text(b.label,40,true),now());
 if(a==='tab_add'||a==='tab_close'){const t=await one(env,'SELECT * FROM tabs WHERE id=? AND store_id=? AND closed_at IS NULL',id(b.tab),sid);if(!t)err('Comanda não encontrada');
  if(a==='tab_close')await run(env,'UPDATE tabs SET payment=?,closed_at=? WHERE id=?',text(b.payment,80,true),now(),t.id);
  else{const p=await one(env,'SELECT name,price FROM products WHERE id=? AND store_id=?',id(b.product),sid),q=Number(b.qty);if(!p||!Number.isInteger(q)||q<1||q>99)err('Item inválido');const price=money(b.price),items=[...JSON.parse(t.items),{name:p.name,qty:q,price}];if(items.length>100)err('Comanda cheia');await run(env,'UPDATE tabs SET items=?,total=? WHERE id=?',JSON.stringify(items),money(items.reduce((n,i)=>n+i.qty*i.price,0)),t.id)}}
 if(a==='cashback'||a==='redeem'){const ph=phone(b.phone),pct=(await one(env,'SELECT cashback_pct v FROM stores WHERE id=?',sid)).v;const bal=async()=>{const e=(await one(env,"SELECT coalesce(sum(CAST((subtotal-discount)*? AS INTEGER)),0) v FROM orders WHERE store_id=? AND customer_phone=? AND status='delivered'",pct,sid,ph)).v,r=(await one(env,'SELECT coalesce(sum(amount),0) v FROM redemptions WHERE store_id=? AND phone=?',sid,ph)).v;return Math.round(e-r*100)/100};
  if(a==='redeem'){const v=money(b.value);if(!v||v>await bal())err('Saldo insuficiente');await run(env,'INSERT INTO redemptions VALUES(?,?,?,?,?)',uuid(),sid,ph,v,now())}return{balance:await bal()}}
 if(a==='courier')await run(env,'UPDATE orders SET courier=? WHERE id=? AND store_id=?',text(b.name,60),id(b.order),sid);
 if(a==='stock'){const v=String(b.value??'').trim(),n=v===''?null:Number(v);if(n!==null&&!(Number.isInteger(n)&&n>=0&&n<100000))err('Estoque inválido');await run(env,'UPDATE products SET stock=? WHERE id=? AND store_id=?',n,id(b.product),sid)}
 if(a==='stocks')return{rows:await all(env,'SELECT id,name,stock FROM products WHERE store_id=? ORDER BY name',sid)};
 if(a==='export')return{rows:await all(env,`SELECT at,total,payment FROM (${sales}) ORDER BY at DESC LIMIT 5000`,sid)};
 if(a==='couriers')return{rows:await all(env,"SELECT courier,count(*) n,sum(delivery_fee) v FROM orders WHERE store_id=? AND status='delivered' AND courier<>'' AND date(updated_at,'-3 hours')=date('now','-3 hours') GROUP BY courier",sid)};
 return{tabs:(await all(env,'SELECT * FROM tabs WHERE store_id=? AND closed_at IS NULL ORDER BY opened_at',sid)).map(decode)}}
async function rpc(env,req,path){if(req.method!=='POST')err('Método inválido',405);const b=await body(req);
 if(path==='vd_public_menu')return json(await menu(env,b.p_slug));
 if(path==='vd_coupon'){const s=await one(env,'SELECT * FROM stores WHERE slug=? AND active=1',slug(b.p_slug));if(!s)err('Estabelecimento indisponível');await rate(env,'coupon:'+ip(req)+':'+s.id,20,300);return json({discount:couponCents(s,b.p_code,cents(b.p_subtotal))/100})}
 if(path==='vd_place_order')return json(await placeOrder(env,req,b),201);
 if(path==='vd_track_order'){const o=decode(await one(env,'SELECT code,status,fulfillment,total,items FROM orders WHERE tracking_token=?',id(b.p_token)));if(!o)return json(null);o.items=o.items.map(i=>({name:i.name,qty:i.qty,extras:(i.extras||[]).map(x=>({name:x.name})),choices:(i.choices||[]).map(g=>({group:g.group,items:g.items.map(x=>({name:x.name}))}))}));return json(o)}
 if(path==='vd_review'){const o=await one(env,"SELECT id,store_id FROM orders WHERE tracking_token=? AND status='delivered'",id(b.p_token));if(!o)err('Avalie após a entrega');const n=Number(b.p_stars);if(![1,2,3,4,5].includes(n))err('Nota inválida');await run(env,'INSERT OR REPLACE INTO reviews VALUES(?,?,?,?)',o.id,o.store_id,n,now());return json({ok:true})}
 const u=await getUser(env,req);
 if(path==='vd_mgmt'){const sid=id(b.p_store);await canManage(env,u,sid);return json(await mgmt(env,sid,b))}
 if(path==='vd_my_access'){const stores=u.role==='admin'?await all(env,'SELECT * FROM stores ORDER BY name'):await all(env,'SELECT s.* FROM stores s JOIN store_members m ON m.store_id=s.id WHERE m.user_id=? ORDER BY s.name',u.id);return json({admin:u.role==='admin',stores:stores.map(decode)})}
 if(path==='vd_assign_owner'){admin(u);const sid=id(b.p_store),e=email(b.p_email);await canManage(env,u,sid);let user=await one(env,'SELECT id,email,role,password_hash FROM users WHERE email=?',e);if(user?.role==='admin')err('Use uma conta de empresário diferente da conta administradora.');
  const hash=b.password_proof==null?null:await passwordHash(env,e,b.password_proof);
  if(!user){if(!hash)err('Defina uma senha para a nova conta.');user={id:uuid(),email:e};await env.DB.batch([db(env,'INSERT INTO users(id,email,password_hash,role,created_at) VALUES(?,?,?,?,?)',user.id,e,hash,'owner',now()),db(env,'INSERT INTO store_members(store_id,user_id) VALUES(?,?)',sid,user.id)])}
  else{if(!hash&&legacyHash(user.password_hash))err('Esta conta ainda usa chave. Defina uma senha.');if(hash){await env.DB.batch([db(env,'INSERT OR IGNORE INTO store_members(store_id,user_id) VALUES(?,?)',sid,user.id),db(env,"UPDATE users SET password_hash=?,must_change=0 WHERE id=? AND role='owner'",hash,user.id),db(env,'DELETE FROM sessions WHERE user_id=?',user.id)])}else await run(env,'INSERT OR IGNORE INTO store_members(store_id,user_id) VALUES(?,?)',sid,user.id)}
  return json({email:e,linked:true,password_updated:!!hash})
 }
 if(path==='vd_members'){admin(u);const sid=id(b.p_store);await canManage(env,u,sid);return json(await all(env,'SELECT u.email,u.id FROM users u JOIN store_members m ON m.user_id=u.id WHERE m.store_id=?',sid))}
 if(path==='vd_revoke_owner'){admin(u);const sid=id(b.p_store),who=id(b.p_user);await canManage(env,u,sid);await run(env,'DELETE FROM store_members WHERE store_id=? AND user_id=?',sid,who);return json({ok:true})}
 err('Rota não encontrada',404)
}
async function maybeDeleteMedia(env,oldUrl,sid){if(!env.MEDIA||!oldUrl)return;try{const u=new URL(oldUrl),prefix='/api/media/'+sid+'/';if(!u.pathname.startsWith(prefix))return;const key=u.pathname.slice('/api/media/'.length);if(!await one(env,'SELECT 1 FROM media WHERE key=? AND store_id=?',key,sid))return;const suffix='%/api/media/'+key;const ref=await one(env,'SELECT 1 FROM stores WHERE id=? AND (logo_url LIKE ? OR banner_url LIKE ?) UNION ALL SELECT 1 FROM products WHERE store_id=? AND image_url LIKE ? LIMIT 1',sid,suffix,suffix,sid,suffix);if(!ref){await env.MEDIA.delete(key);await run(env,'DELETE FROM media WHERE key=? AND store_id=?',key,sid)}}catch(e){console.warn('Limpeza de mídia pendente')}}
async function dataApi(env,req,url,table){const u=await getUser(env,req);if(![...Object.keys(fields),'orders'].includes(table))err('Tabela não encontrada',404);
 if(req.method==='GET'){const sid=filter(url,table==='stores'?'id':'store_id');await canManage(env,u,sid);let rs;if(table==='stores')rs=await all(env,'SELECT * FROM stores WHERE id=?',sid);
 else if(table==='orders'){const since=url.searchParams.get('since');if(since&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(since))rs=await all(env,'SELECT * FROM orders WHERE store_id=? AND updated_at>=? ORDER BY updated_at DESC LIMIT 300',sid,since);else rs=await all(env,'SELECT * FROM orders WHERE store_id=? ORDER BY created_at DESC LIMIT 300',sid)}
 else rs=await all(env,'SELECT * FROM '+table+' WHERE store_id=?',sid);return json(rs.map(decode))}
 if(req.method==='POST'){if(table==='orders')err('Use o cardápio para criar pedidos',405);const b=await body(req),rowId=uuid(),sid=table==='stores'?rowId:id(b.store_id);if(table==='stores')admin(u);else await canManage(env,u,sid);const v=sanitize(table,b,sid,url.origin,u.role==='admin',true);if(table==='stores'){v.id=rowId;v.created_at=now()}else{v.id=rowId;v.store_id=sid}if(v.category_id&&!await one(env,'SELECT id FROM categories WHERE id=? AND store_id=?',v.category_id,sid))err('Categoria inválida');const cols=Object.keys(v);try{await run(env,'INSERT INTO '+table+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')',...Object.values(v))}catch(e){if(String(e).includes('UNIQUE'))err('Registro ou link já existe',409);throw e}return json([decode(await one(env,'SELECT * FROM '+table+' WHERE id=?',rowId))],201)}
 if(!['PATCH','DELETE'].includes(req.method))err('Método inválido',405);
 const rowId=filter(url,'id'),old=await one(env,'SELECT * FROM '+table+' WHERE id=?',rowId);if(!old)err('Registro não encontrado',404);const sid=table==='stores'?old.id:old.store_id;await canManage(env,u,sid);
 if(req.method==='DELETE'){if(!['categories','products','zones'].includes(table))err('Exclusão não permitida',405);await run(env,'DELETE FROM '+table+' WHERE id=? AND store_id=?',rowId,sid);if(table==='products')await maybeDeleteMedia(env,old.image_url,sid);return json({ok:true})}
 const b=await body(req);
 if(table==='orders'){const status=b.status,allowed={new:['accepted','cancelled'],accepted:['preparing','cancelled'],preparing:['ready','cancelled'],ready:[old.fulfillment==='pickup'?'delivered':'out','cancelled'],out:['delivered','cancelled'],delivered:[],cancelled:[]};if(status===old.status)return json([decode(old)]);if(!allowed[old.status]?.includes(status))err('Transição de status inválida');const r=await run(env,'UPDATE orders SET status=?,updated_at=? WHERE id=? AND store_id=? AND status=?',status,now(),rowId,sid,old.status);if(!changes(r))err('Pedido atualizado por outra pessoa. Recarregue.',409);return json([decode(await one(env,'SELECT * FROM orders WHERE id=?',rowId))])}
 const v=sanitize(table,b,sid,url.origin,u.role==='admin');if(v.category_id&&!await one(env,'SELECT id FROM categories WHERE id=? AND store_id=?',v.category_id,sid))err('Categoria inválida');
 if(table==='stores'&&!(v.delivery_enabled??old.delivery_enabled)&&!(v.pickup_enabled??old.pickup_enabled))err('Ative entrega ou retirada');const cols=Object.keys(v);if(!cols.length)err('Nenhum campo válido');try{await run(env,'UPDATE '+table+' SET '+cols.map(k=>k+'=?').join(',')+' WHERE id=?'+(table==='stores'?'':' AND store_id=?'),...Object.values(v),rowId,...(table==='stores'?[]:[sid]))}catch(e){if(String(e).includes('UNIQUE'))err('Registro ou link já existe',409);throw e}
 for(const k of ['image_url','logo_url','banner_url'])if(k in v&&old[k]!==v[k])await maybeDeleteMedia(env,old[k],sid);
 return json([decode(await one(env,'SELECT * FROM '+table+' WHERE id=?',rowId))])
}
function validImage(buffer,type){const a=new Uint8Array(buffer);const asc=(i,n)=>String.fromCharCode(...a.slice(i,i+n));return type==='image/jpeg'?a[0]===255&&a[1]===216&&a[2]===255:type==='image/png'?a[0]===137&&asc(1,3)==='PNG':type==='image/webp'?asc(0,4)==='RIFF'&&asc(8,4)==='WEBP':type==='image/gif'?asc(0,6)==='GIF87a'||asc(0,6)==='GIF89a':false}
async function mediaApi(env,req,url,rest){if(!env.MEDIA)err('Bucket R2 não configurado (binding MEDIA).',503);
 const [sid,file,...tail]=rest.split('/');id(sid);if(tail.length)err('Caminho inválido');
 if(req.method==='GET'){if(!file||!/^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/.test(file))err('Imagem inválida',404);const o=await env.MEDIA.get(sid+'/'+file);if(!o)err('Imagem não encontrada',404);return new Response(o.body,{headers:{'Content-Type':o.httpMetadata?.contentType||'application/octet-stream','Cache-Control':'public, max-age=86400, immutable','X-Content-Type-Options':'nosniff'}})}
 if(req.method!=='POST'||file)err('Método inválido',405);const u=await getUser(env,req);await canManage(env,u,sid);
 const type=req.headers.get('Content-Type')?.split(';')[0],ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'}[type];if(!ext)err('Use JPEG, PNG, WebP ou GIF');
 if(Number(req.headers.get('Content-Length')||0)>MAX_IMAGE)err('Imagem acima de 3 MB',413);const buffer=await req.arrayBuffer();if(buffer.byteLength>MAX_IMAGE||!validImage(buffer,type))err('Imagem inválida ou grande demais',413);
 const key=sid+'/'+uuid()+'.'+ext;const r=await run(env,`INSERT INTO media(key,store_id,created_at,bytes) SELECT ?,?,?,? WHERE (SELECT coalesce(sum(bytes),0) FROM media WHERE store_id=?)+?<=104857600`,key,sid,now(),buffer.byteLength,sid,buffer.byteLength);if(!changes(r))err('Limite de mídia da empresa atingido (100 MB).',413);
 try{await env.MEDIA.put(key,buffer,{httpMetadata:{contentType:type}})}catch(e){await run(env,'DELETE FROM media WHERE key=?',key);throw e}
 return json({url:url.origin+'/api/media/'+key},201)
}
async function usage(env,req){const u=await getUser(env,req);admin(u);const rows=await all(env,'SELECT s.id,s.name,coalesce(m.bytes,0) bytes,coalesce(m.n,0) images FROM stores s LEFT JOIN (SELECT store_id,sum(bytes) bytes,count(*) n FROM media GROUP BY store_id) m ON m.store_id=s.id ORDER BY s.name');return json(rows)}
async function cleanup(env){await env.DB.batch([db(env,'DELETE FROM sessions WHERE expires_at<=?',Date.now()),db(env,'DELETE FROM auth_attempts WHERE window_start<?',Math.floor(Date.now()/1000)-DAY/1000)]);if(!env.MEDIA)return;const orphans=await all(env,`SELECT m.key,m.store_id FROM media m WHERE m.created_at<?
 AND NOT EXISTS(SELECT 1 FROM stores s WHERE s.id=m.store_id AND (s.logo_url LIKE '%/api/media/'||m.key OR s.banner_url LIKE '%/api/media/'||m.key))
 AND NOT EXISTS(SELECT 1 FROM products p WHERE p.store_id=m.store_id AND p.image_url LIKE '%/api/media/'||m.key) LIMIT 100`,new Date(Date.now()-7*DAY).toISOString());
 for(const m of orphans){try{await env.MEDIA.delete(m.key);await run(env,'DELETE FROM media WHERE key=?',m.key)}catch{console.warn('Limpeza R2 pendente')}}
}
export default {
 async fetch(req,env){const url=new URL(req.url);if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req);try{if(!env.DB)err('Banco D1 não vinculado (DB).',503);
  if(!['GET','HEAD'].includes(req.method)){const origin=req.headers.get('Origin');if(origin!==url.origin)err('Origem inválida',403)}
  const path=url.pathname.slice(5);
  if(path.startsWith('auth/'))return await auth(env,req,path.slice(5));
  if(path.startsWith('rpc/'))return await rpc(env,req,path.slice(4));
  if(path.startsWith('data/'))return await dataApi(env,req,url,path.slice(5));
  if(path.startsWith('media/'))return await mediaApi(env,req,url,path.slice(6));
  if(path==='usage'&&req.method==='GET')return await usage(env,req);
  err('Rota não encontrada',404);
 }catch(e){if(e instanceof ApiError)return json({message:e.message},e.status);console.error('API error',String(e?.message||e));return json({message:'Erro interno. Confira o banco e os bindings no Cloudflare.'},500)}},
 async scheduled(event,env,ctx){ctx.waitUntil(cleanup(env))}
};
