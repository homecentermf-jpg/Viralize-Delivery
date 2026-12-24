import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {pbkdf2Sync,createHmac} from 'node:crypto';
import worker from '../worker.mjs';
const sq=new DatabaseSync(':memory:');sq.exec(fs.readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8')+['0002_horarios_frete','0003_cupons','0004_gestao','0005_etapas789'].map(n=>fs.readFileSync(new URL('../migrations/'+n+'.sql',import.meta.url),'utf8')).join(''));
class Statement{constructor(sql,values=[]){this.sql=sql;this.values=values}bind(...v){return new Statement(this.sql,v)}async first(){return sq.prepare(this.sql).get(...this.values)||null}async all(){return{results:sq.prepare(this.sql).all(...this.values)}}async run(){return{meta:{changes:Number(sq.prepare(this.sql).run(...this.values).changes)}}}}
const objects=new Map();
const env={DB:{prepare:(s)=>new Statement(s),batch:async(ss)=>{sq.exec('BEGIN');try{const results=[];for(const st of ss)results.push(await st.run());sq.exec('COMMIT');return results}catch(e){sq.exec('ROLLBACK');throw e}}},MEDIA:{async put(k,b,o){objects.set(k,{body:b,httpMetadata:o.httpMetadata})},async get(k){return objects.get(k)||null},async delete(k){objects.delete(k)}},AUTH_SECRET:'test-auth-secret-'+ 'x'.repeat(40),BOOTSTRAP_KEY:'test-bootstrap-key-'+ 'x'.repeat(40),ASSETS:{fetch:()=>new Response('static')}};
const origin='https://viralize.example';
async function req(p,{method='GET',data,session,body,type='application/json',originOverride=origin,want=200}={}){const h={'Content-Type':type,Origin:originOverride,'CF-Connecting-IP':'192.0.2.123'};if(session)h.Cookie=session;const r=await worker.fetch(new Request(origin+'/api/'+p,{method,headers:h,body:method==='GET'?undefined:body??JSON.stringify(data||{})}),env);const payload=await r.json().catch(()=>null);assert.equal(r.status,want,p+' '+JSON.stringify(payload));return{data:payload,session:r.headers.get('Set-Cookie')?.split(';')[0],response:r}}
const post=(p,data,session,want=200)=>req(p,{method:'POST',data,session,want});
const get=(table,sid,session,want=200)=>req('data/'+table+'?'+(table==='stores'?'id':'store_id')+'=eq.'+sid,{session,want});
const patch=(t,id,data,session,want=200)=>req('data/'+t+'?id=eq.'+id,{method:'PATCH',data,session,want});
const adminEmail='admin@example.com',ownerEmail='owner@example.com';
const oldAdminPassword='Uma senha boa de teste 2026!',newAdminPassword='Outra senha forte de teste 2026!',ownerPassword='Senha da empresa para teste 2026!';
async function credential(email,password){
 const {data:{salt}}=await post('auth/salt',{email});
 return pbkdf2Sync(password,Buffer.from(salt,'hex'),600000,32,'sha256').toString('hex');
}
const adminProof=await credential(adminEmail,oldAdminPassword),newAdminProof=await credential(adminEmail,newAdminPassword);
const setup=await post('auth/setup',{email:adminEmail,bootstrap_key:env.BOOTSTRAP_KEY,password_proof:adminProof},null,201);
assert.equal(setup.data.access_key,undefined);
const originalAdmin=setup.session;
await post('auth/setup',{email:'second@example.com',bootstrap_key:env.BOOTSTRAP_KEY,password_proof:adminProof},null,409);
assert.equal((await req('auth/session',{session:originalAdmin})).data.admin,true);
await post('auth/logout',{},originalAdmin);
await post('auth/signin',{email:adminEmail,password_proof:'0'.repeat(64)},null,401);
let admin=(await post('auth/signin',{email:adminEmail,password_proof:adminProof})).session;
const a=(await post('data/stores',{name:'Açaí A',slug:'acai-a',whatsapp:'5585999999999'},admin,201)).data[0];
const b=(await post('data/stores',{name:'Pizza B',slug:'pizza-b',whatsapp:'5585988888888'},admin,201)).data[0];
const ownerProof=await credential(ownerEmail,ownerPassword);
await post('rpc/vd_assign_owner',{p_store:a.id,p_email:ownerEmail},admin,400);
await post('rpc/vd_assign_owner',{p_store:a.id,p_email:ownerEmail,password_proof:ownerProof},admin);
const initialOwner=(await post('auth/signin',{email:ownerEmail,password_proof:ownerProof})).session;
// Simulate a V2 installation with the same accounts, stores and memberships.
const adminId=sq.prepare("SELECT id FROM users WHERE role='admin'").get().id;
const ownerId=sq.prepare("SELECT id FROM users WHERE role='owner'").get().id;
const v2Hash=e=>createHmac('sha256',env.AUTH_SECRET).update('vd-access-v1:'+e+':'+ 'a'.repeat(48)).digest('hex');
sq.prepare('UPDATE users SET password_hash=? WHERE id=?').run(v2Hash(adminEmail),adminId);
sq.prepare('UPDATE users SET password_hash=? WHERE id=?').run(v2Hash(ownerEmail),ownerId);
await post('auth/setup',{email:adminEmail,bootstrap_key:'invalid-bootstrap',password_proof:newAdminProof},null,403);
await post('auth/signin',{email:adminEmail,password_proof:adminProof},null,401);
admin=(await post('auth/setup',{email:adminEmail,bootstrap_key:env.BOOTSTRAP_KEY,password_proof:newAdminProof},null,201)).session;
assert.equal(sq.prepare("SELECT id FROM users WHERE role='admin'").get().id,adminId);
assert.equal((await post('rpc/vd_my_access',{},admin)).data.stores.length,2);
await post('auth/setup',{email:adminEmail,bootstrap_key:env.BOOTSTRAP_KEY,password_proof:adminProof},null,409);
await post('auth/logout',{},admin);
admin=(await post('auth/signin',{email:adminEmail,password_proof:newAdminProof})).session;
await post('rpc/vd_assign_owner',{p_store:a.id,p_email:ownerEmail,password_proof:ownerProof},admin);
assert.equal(sq.prepare("SELECT id FROM users WHERE role='owner'").get().id,ownerId);
assert.equal((await req('auth/session',{session:initialOwner})).data.authenticated,false);
let owner=(await post('auth/signin',{email:ownerEmail,password_proof:ownerProof})).session;
const nextOwnerProof=await credential(ownerEmail,'Segunda senha forte de teste 2026!');
await post('auth/rotate',{password_proof:'0'.repeat(64),new_password_proof:nextOwnerProof},owner,400);
await post('auth/rotate',{password_proof:ownerProof,new_password_proof:nextOwnerProof},owner);
await post('auth/logout',{},owner);
await post('auth/signin',{email:ownerEmail,password_proof:ownerProof},null,401);
owner=(await post('auth/signin',{email:ownerEmail,password_proof:nextOwnerProof})).session;
assert.match(sq.prepare('SELECT password_hash FROM users WHERE id=?').get(ownerId).password_hash,/^p3\$[0-9a-f]{64}$/);
assert.equal((await post('rpc/vd_my_access',{},owner)).data.stores.length,1);
await get('stores',b.id,owner,403);
await post('data/products',{store_id:b.id,name:'Invasão',price:1},owner,403);
await patch('stores',a.id,{active:false},owner,403);
await get('orders',a.id,null,401);
const c=(await post('data/categories',{store_id:a.id,name:'Açaí',position:1},owner,201)).data[0];
const p=(await post('data/products',{store_id:a.id,category_id:c.id,name:'Açaí 500 ml',price:20,active:true,options:[{name:'Granola',price:3}]},owner,201)).data[0];
await post('data/products',{store_id:b.id,category_id:c.id,name:'Categoria cruzada',price:10},admin,400);
const z=(await post('data/zones',{store_id:a.id,name:'Marcos Freire',fee:4},owner,201)).data[0];
const menu=(await post('rpc/vd_public_menu',{p_slug:a.slug})).data;
assert.equal(menu.products.length,1);assert.equal(menu.store.plan,undefined);
const purchase={request_id:crypto.randomUUID(),customer_name:'Cliente',customer_phone:'85987654321',fulfillment:'delivery',zone_id:z.id,address:'Rua 123, 10',payment:'Dinheiro',notes:'',items:[{product_id:p.id,qty:2,extras:['Granola'],price:0,note:'sem leite'}],total:1};
const order=(await post('rpc/vd_place_order',{p_slug:a.slug,p_order:purchase},null,201)).data;
const retried=(await post('rpc/vd_place_order',{p_slug:a.slug,p_order:purchase},null,201)).data;assert.equal(retried.id,order.id);assert.equal(order.total,50);assert.equal(order.delivery_fee,4);assert.equal(order.items[0].price,20);
assert.equal((await get('orders',a.id,owner)).data.length,1);
const progress=await post('rpc/vd_track_order',{p_token:order.tracking_token});assert.equal(progress.data.customer_phone,undefined);assert.equal(progress.data.status,'new');
await patch('orders',order.id,{status:'delivered'},owner,400);
await patch('orders',order.id,{status:'accepted',total:0},owner);
assert.equal((await post('rpc/vd_track_order',{p_token:order.tracking_token})).data.status,'accepted');
assert.equal((await get('orders',a.id,owner)).data[0].total,50);
await post('rpc/vd_place_order',{p_slug:b.slug,p_order:{...purchase,request_id:crypto.randomUUID()}},null,400);
await req('data/stores?id=eq.'+a.id,{method:'PATCH',data:{name:'csrf'},session:owner,originOverride:'https://evil.example',want:403});
const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0]);
const im=(await req('media/'+a.id,{method:'POST',body:png,type:'image/png',session:owner,want:201})).data;
assert.equal(objects.size,1);
await req('media/'+b.id,{method:'POST',body:png,type:'image/png',session:owner,want:403});
await patch('products',p.id,{image_url:im.url},owner);
assert.equal((await req('usage',{session:admin})).data.find(x=>x.id===a.id).bytes,png.length);
await patch('products',p.id,{image_url:''},owner);assert.equal(objects.size,0);
// Simulate a full media allotment without allocating 100 MB.
sq.prepare('INSERT INTO media(key,store_id,created_at,bytes) VALUES(?,?,?,?)').run('quota-test',a.id,new Date().toISOString(),104857600);
await req('media/'+a.id,{method:'POST',body:png,type:'image/png',session:owner,want:413});
sq.prepare('DELETE FROM media WHERE key=?').run('quota-test');
// V4: size-specific products, fixed/elective limits and authoritative pricing.
const opts={version:2,size:'G',extras:[],groups:[
 {name:'Sabores',min:2,max:2,rule:'highest',items:[{name:'Calabresa',price:40},{name:'Frango',price:48},{name:'Portuguesa',price:45}]},
 {name:'Borda',min:0,max:1,rule:'sum',items:[{name:'Catupiry',price:7}]}
]};
const pizza=(await post('data/products',{store_id:a.id,name:'Pizza',price:0,options:opts},owner,201)).data[0];
assert.equal(pizza.options.size,'G');
const invalidOpts={...opts,groups:[{...opts.groups[0],max:4}]};
await post('data/products',{store_id:a.id,name:'Inválido',price:0,options:invalidOpts},owner,400);
const pastaOptions={version:2,size:'',extras:[],groups:[
 {name:'Massa',min:1,max:1,rule:'sum',items:[{name:'Penne',price:0},{name:'Espaguete',price:0}]},
 {name:'Ingredientes',min:0,max:5,rule:'sum',items:[{name:'Milho',price:0},{name:'Tomate',price:0},{name:'Frango',price:4},{name:'Bacon',price:3},{name:'Queijo',price:2},{name:'Cebola',price:0}]}
]};
const pasta=(await post('data/products',{store_id:a.id,name:'Monte seu macarrão',price:20,options:pastaOptions},owner,201)).data[0];
const pizzaOrder=(choices,product=pizza,phone='85981110000')=>({p_slug:a.slug,p_order:{request_id:crypto.randomUUID(),customer_name:'Personalizado',customer_phone:phone,fulfillment:'pickup',payment:'Dinheiro',items:[{product_id:product.id,qty:1,extras:[],choices,price:0}]}});
await post('rpc/vd_place_order',pizzaOrder([{group:'Sabores',names:['Calabresa']}]),null,400);
await post('rpc/vd_place_order',pizzaOrder([{group:'Sabores',names:['Calabresa','Frango','Portuguesa']}]),null,400);
await post('rpc/vd_place_order',pizzaOrder([{group:'Sabores',names:['Calabresa','Calabresa']}]),null,400);
await post('rpc/vd_place_order',pizzaOrder([{group:'Sabores',names:['Calabresa','Inventado']}]),null,400);
await post('rpc/vd_place_order',pizzaOrder([{group:'Sabores',names:['Calabresa','Frango']},{group:'Inventado',names:['Teste']}]),null,400);
const selected=[{group:'Sabores',names:['Calabresa','Frango'],charge:0},{group:'Borda',names:['Catupiry']}];
const pizzaResult=(await post('rpc/vd_place_order',pizzaOrder(selected),null,201)).data;
assert.equal(pizzaResult.total,55);assert.equal(pizzaResult.items[0].name,'Pizza · G');assert.equal(pizzaResult.items[0].choices[0].charge,48);
assert.deepEqual(pizzaResult.items[0].choices[0].items.map(x=>x.name),['Calabresa','Frango']);
const pizzaTrack=(await post('rpc/vd_track_order',{p_token:pizzaResult.tracking_token})).data;
assert.equal(pizzaTrack.items[0].choices[0].items[1].name,'Frango');
await patch('products',pizza.id,{options:{...opts,groups:[{...opts.groups[0],rule:'average'},opts.groups[1]]}},owner);
assert.equal((await post('rpc/vd_place_order',pizzaOrder(selected),null,201)).data.total,51);
assert.equal((await get('orders',a.id,owner)).data.find(o=>o.id===pizzaResult.id).total,55);
const pastaSelection=[{group:'Massa',names:['Penne']},{group:'Ingredientes',names:['Milho','Tomate','Frango','Bacon','Queijo']}];
assert.equal((await post('rpc/vd_place_order',pizzaOrder(pastaSelection,pasta,'85981110001'),null,201)).data.total,29);
await post('rpc/vd_place_order',pizzaOrder([{group:'Massa',names:['Penne']},{group:'Ingredientes',names:pastaOptions.groups[1].items.map(x=>x.name)}],pasta,'85981110001'),null,400);
await post('rpc/vd_place_order',pizzaOrder([{group:'Ingredientes',names:['Milho','Tomate']}],pasta,'85981110001'),null,400);
const members=(await post('rpc/vd_members',{p_store:a.id},admin)).data;
await post('rpc/vd_revoke_owner',{p_store:a.id,p_user:members[0].id},admin);
await get('orders',a.id,owner,403);
await patch('stores',a.id,{active:false},admin);
assert.equal((await post('rpc/vd_public_menu',{p_slug:a.slug})).data,null);
{const m=async(action,x={},want=200)=>(await post('rpc/vd_mgmt',{p_store:a.id,action,...x},admin,want)).data;
await m('cash_open',{value:100});await m('tab_new',{label:'Mesa 1'});const t=(await m('tabs')).tabs[0];
const pid=sq.prepare('SELECT id FROM products WHERE store_id=?').get(a.id).id;
await m('tab_add',{tab:t.id,product:pid,qty:2,price:10});await m('tab_close',{tab:t.id,payment:'Dinheiro'});
const r=await m('report');assert.ok(r.today.total.v>=20);assert.ok(r.cash.expected>=120);await m('cash_close',{value:r.cash.expected});
assert.equal((await m('cashback',{phone:'85999998888'})).balance,0);await m('redeem',{phone:'85999998888',value:5},400);await m('stock',{product:pid,value:3});assert.equal((await m('stocks')).rows.find(x=>x.id===pid).stock,3);await m('couriers');assert.ok((await m('export')).rows.length);console.log('PASS: gestão')}
await post('auth/logout',{},admin);await req('auth/session',{session:admin}).then(x=>assert.equal(x.data.authenticated,false));
console.log('PASS: V4 pizza highest/average, pasta with 5 choices, exact limits, unknown/duplicate options, price validation and historical order snapshots');
console.log('PASS: D1/SQLite schema, setup, password upgrade, repeat signin, password change, session, multiempresa, tenant isolation, server pricing, order status, media quota/cleanup, revocation, CSRF and suspension');
