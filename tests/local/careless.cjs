// Careless-user tests in a real browser against the local stack (tests/local/stack/start.sh) and a
// build served on port 4174 (see README, "Tes lokal"). Needs: PHOTO=/path/to/a-20MB.jpg
const {chromium}=require('playwright');const {execSync}=require('child_process');const fs=require('fs');const os=require('os');const path=require('path');
const TMP=fs.mkdtempSync(path.join(os.tmpdir(),'nashty-'));fs.writeFileSync(path.join(TMP,'notphoto.txt'),'this is not a photo\n');fs.copyFileSync(path.join(TMP,'notphoto.txt'),path.join(TMP,'fake.jpg'));
const PHOTO=process.env.PHOTO;if(!PHOTO){console.log('Set PHOTO to a large JPEG (about 20 MB).');process.exit(1)}
const B='http://localhost:4174', API='http://localhost:54321';
const K=execSync(`JWT_SECRET=local-dev-secret-local-dev-secret-0123 node ${__dirname}/stack/gateway.mjs --anon-key`).toString().trim();
const sql=q=>execSync(`psql -h localhost -p 54329 -U postgres -d postgres -tAc "${q.replace(/"/g,'\\"')}"`).toString().trim();
const R=[];const rep=(name,ok,detail)=>{R.push({name,ok,detail});console.log(ok?'PASS':'FAIL',name,'|',detail)};
async function login(b,email,pw){const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();
 p.on('pageerror',e=>console.log('PAGEERR',e.message));
 await p.goto(B+'/admin');await p.fill('#em',email);await p.fill('#pw',pw);await p.click('button.btn-fire');await p.waitForSelector('.kpis',{timeout:10000});return {c,p}}
const id=name=>sql(`select id from menu_items where name_id='${name}'`);
(async()=>{const b=await chromium.launch();
 const {c:oc,p:o}=await login(b,'owner@test.local','owner-pass-1');
 const kentang=id('Paket Kentang');
 await o.goto(B+'/admin#/edit/'+kentang);await o.waitForSelector('#nid');
 // 1 empty fields
 await o.fill('#nid','');await o.fill('#pr','');await o.click('.sticky-save .btn-fire');await o.waitForTimeout(300);
 let errs=await o.locator('.err').allTextContents();
 rep('Empty fields',errs.some(e=>e.includes('Nama (Indonesia) wajib'))&&errs.some(e=>e.includes('Harga wajib')),errs.join(' / '));
 // 2 price 0
 await o.fill('#nid','Paket Kentang');await o.fill('#pr','0');await o.click('.sticky-save .btn-fire');await o.waitForTimeout(300);
 errs=await o.locator('.err').allTextContents();rep('Price 0',errs.some(e=>e.includes('lebih dari 0'))&&sql(`select price from menu_items where id='${kentang}'`)==='47000',errs[0]);
 await o.fill('#pr','abc');await o.click('.sticky-save .btn-fire');await o.waitForTimeout(300);errs=await o.locator('.err').allTextContents();rep('Price letters',errs.some(e=>e.includes('hanya angka')),errs[0]);
 await o.fill('#pr','47');await o.click('.sticky-save .btn-fire');await o.waitForTimeout(300);
 rep('Absurd price asks first',await o.locator('.confirm h4').first().textContent()==='Yakin harganya?' && sql(`select price from menu_items where id='${kentang}'`)==='47000','price 47 -> confirm box, DB unchanged');
 await o.click('.confirm .btn-ghost');await o.fill('#pr','47000');
 // 3 double tap save
 const before=sql(`select count(*) from change_log where row_id='${kentang}'`);
 await o.fill('#did','Mint coleslaw, saus cocol, basic atau majestical fries. TEST');
 await o.locator('.sticky-save .btn-fire').dblclick();await o.locator('.sticky-save .btn-fire').click({force:true}).catch(()=>{});await o.waitForTimeout(1500);
 const after=sql(`select count(*) from change_log where row_id='${kentang}'`);
 rep('Double-tap Save',after-before===1 && (await o.locator('.status').textContent()).includes('Tersimpan'),`${after-before} change saved, status "${await o.locator('.status').textContent()}"`);
 // undo toast
 await o.click('.toast button');await o.waitForTimeout(1000);
 rep('Undo toast (Batalkan)',sql(`select desc_id from menu_items where id='${kentang}'`).endsWith('fries.'),sql(`select desc_id from menu_items where id='${kentang}'`));
 // 4 text file as photo / 20MB photo
 await o.goto(B+'/admin#/menu');await o.waitForTimeout(300);await o.goto(B+'/admin#/edit/'+kentang);await o.waitForSelector('#nid');
 await o.locator('input[type=file]').nth(1).setInputFiles(path.join(TMP,'notphoto.txt'));await o.waitForTimeout(500);
 rep('Text file as photo',(await o.locator('.fld .err').first().textContent()).includes('bukan foto'),await o.locator('.fld .err').first().textContent());
 await o.locator('input[type=file]').nth(1).setInputFiles({name:'fake.jpg',mimeType:'image/jpeg',buffer:fs.readFileSync(path.join(TMP,'fake.jpg'))});await o.waitForTimeout(800);
 rep('Text file renamed .jpg',(await o.locator('.fld .err').first().textContent()).includes('tidak bisa dibaca'),await o.locator('.fld .err').first().textContent());
 const t0=Date.now();await o.locator('input[type=file]').nth(1).setInputFiles(PHOTO);await o.waitForSelector('.crop.live img',{timeout:30000});
 await o.click('.sticky-save .btn-fire');await o.waitForFunction(()=>document.querySelector('.status')?.textContent.includes('Tersimpan'),null,{timeout:60000});
 const url=sql(`select image_url from menu_items where id='${kentang}'`);const file='/tmp/nashty-stack/storage/menu-photos/'+url.split('/menu-photos/')[1];
 const size=fs.statSync(file).size;rep('20 MB photo',size<=120*1024 && /\.(webp|jpg)$/.test(file),`${(fs.statSync(PHOTO).size/1048576).toFixed(1)} MB JPEG 6000x4500 -> ${(size/1024).toFixed(0)} KB ${file.split('.').pop()} in ${((Date.now()-t0)/1000).toFixed(1)} s`);
 
 // 5 closing tab mid-edit
 const nasi=id('Paket Nasi');await o.goto(B+'/admin#/edit/'+nasi);await o.waitForSelector('#nid');await o.fill('#did','Draft yang belum disimpan');await o.waitForTimeout(400);
 await o.close();const o2=await oc.newPage();await o2.goto(B+'/admin#/edit/'+nasi);await o2.waitForSelector('#nid');await o2.waitForTimeout(500);
 const hasDraft=await o2.locator('text=Ada isian yang belum disimpan').count();await o2.click('button:has-text("Pakai lagi")');
 rep('Closing the tab mid-edit',hasDraft===1&&(await o2.inputValue('#did'))==='Draft yang belum disimpan','draft offered again after reopening, restored text');
 // 6 offline mid-edit
 await oc.setOffline(true);await o2.evaluate(()=>window.dispatchEvent(new Event('offline')));await o2.waitForTimeout(300);
 await o2.click('.sticky-save .btn-fire');await o2.waitForTimeout(300);
 const offMsg=await o2.locator('.a-body .err').first().textContent();const bar=await o2.locator('.a-off').count();
 await oc.setOffline(false);await o2.evaluate(()=>window.dispatchEvent(new Event('online')));await o2.waitForTimeout(1500);
 await o2.click('.sticky-save .btn-fire');await o2.waitForTimeout(1500);
 rep('Going offline mid-edit',bar===1&&offMsg.includes('Offline')&&sql(`select desc_id from menu_items where id='${nasi}'`)==='Draft yang belum disimpan',`offline bar shown, "${offMsg}", saved after reconnect`);
 // 7 two logins same dish
 const {c:ac,p:a}=await login(b,'owner@test.local','owner-pass-1');const {c:kc,p:k}=await login(b,'operator@test.local','operator-pass-1');
 await o2.goto(B+'/admin#/edit/'+nasi);await o2.waitForSelector('#nid');await a.goto(B+'/admin#/edit/'+nasi);await a.waitForSelector('#nid');
 await o2.fill('#den','Edit by tab 1');await a.fill('#did','Edit by tab 2');
 await o2.click('.sticky-save .btn-fire');await o2.waitForTimeout(1200);await a.click('.sticky-save .btn-fire');await a.waitForTimeout(1200);
 await a.waitForTimeout(800);const cmsg=(await a.locator('.a-body .box.confirm').first().textContent().catch(()=>''));
 rep('Two logins edit the same dish',/diubah orang lain/i.test(cmsg)&&sql(`select desc_id from menu_items where id='${nasi}'`)==='Draft yang belum disimpan',`second save refused: "${cmsg}"`);
 
 // 8 operator trying owner actions
 await k.goto(B+'/admin#/edit/'+nasi);await k.waitForSelector('#nid');
 const prDisabled=await k.locator('#pr').isDisabled();
 const tok=await k.evaluate(()=>JSON.parse(localStorage.getItem('nashty-admin-auth')).access_token);
 const tryApi=async(method,path,body)=>(await fetch(API+'/rest/v1/'+path,{method,headers:{apikey:K,Authorization:'Bearer '+tok,'content-type':'application/json',Prefer:'return=representation'},body:body&&JSON.stringify(body)}).then(async r=>r.status+' '+(await r.text()).slice(0,90)));
 const r1=await tryApi('PATCH',`menu_items?id=eq.${nasi}`,{price:1000});
 const r2=await tryApi('DELETE',`menu_items?id=eq.${nasi}`);
 const r3=await tryApi('POST','menu_categories',{name_id:'Hack',name_en:'Hack'});
 const r4=await tryApi('PATCH',`menu_items?id=eq.${nasi}`,{promo_price:5000,promo_active:true});
 const r5=await tryApi('GET','change_log?select=id&limit=1');const r6=await tryApi('GET','staff?select=email');
 rep('Operator tries owner actions',prDisabled&&r1.includes('Hanya owner')&&r2.startsWith('200 []')&&r3.includes('row-level security')&&r4.includes('terlalu rendah')&&r5.startsWith('200 []')&&!r6.includes('owner@'),
   `UI price field disabled=${prDisabled}; price change: ${r1}; delete: ${r2}; new category: ${r3}; promo 13%: ${r4}; change log: ${r5}; staff list: ${r6}`);
 await k.goto(B+'/admin#/kategori');await k.waitForTimeout(800);
 await k.goto(B+'/admin#/menu');await k.waitForTimeout(800);
 // operator Habis toggle works, guest sees it
 await k.locator('.ai').filter({hasText:'Lava Fries'}).locator('.sw').click();await k.waitForTimeout(1200);
 const g=await (await b.newContext({viewport:{width:390,height:844}})).newPage();await g.goto(B+'/');await g.waitForTimeout(2000);
 const lava=await g.locator('.mc, .dish, [role=button]').filter({hasText:'Lava Fries'}).first().getAttribute('class');
 rep('Operator Habis switch reaches guests',sql(`select available from menu_items where name_id='Lava Fries'`)==='f'&&/so/.test(lava),`guest card class "${lava}"`);
 // 9 guest writing to DB
 const anon=async(method,path,body)=>(await fetch(API+'/rest/v1/'+path,{method,headers:{apikey:K,'content-type':'application/json'},body:body&&JSON.stringify(body)}).then(async r=>r.status+' '+(await r.text()).slice(0,70)));
 const g1=await anon('PATCH',`menu_items?id=eq.${nasi}`,{price:1});const g2=await anon('POST','menu_items',{name_id:'x',name_en:'x',price:1,category_id:sql(`select category_id from menu_items where id='${nasi}'`)});
 const g3=await anon('DELETE',`menu_items?id=eq.${nasi}`);const g4=await anon('GET','menu_items?select=price_wings&limit=1');const g5=await anon('POST','rpc/restore_change',{p_log_id:1});
 rep('Guest writes to the DB',[g1,g2,g3,g4,g5].every(x=>x.startsWith('401')||x.startsWith('403')||x.includes('permission denied')),`update: ${g1}; insert: ${g2}; delete: ${g3}; read hidden column: ${g4}; call restore: ${g5}`);
 // 10 delete then restore
 const tebs=id('Tebs');const {p:o3}=await login(b,'owner@test.local','owner-pass-1');
 await o3.goto(B+'/admin#/edit/'+tebs);await o3.waitForSelector('#nid');await o3.click('text=Pindah ke tempat sampah');await o3.click('.confirm .btn-fire');await o3.waitForTimeout(1500);
 await g.reload();await g.waitForTimeout(2000);const goneGuest=await g.locator('text="Tebs"').count();
 await o3.goto(B+'/admin#/lainnya');await o3.waitForTimeout(1200);
 await o3.locator('.hist').filter({hasText:'Tebs'}).first().locator('button:has-text("Pulihkan")').click();await o3.waitForTimeout(1500);
 await g.reload();await g.waitForTimeout(2000);const backGuest=await g.locator('text="Tebs"').count();
 rep('Delete then restore',goneGuest===0&&backGuest>0&&sql(`select deleted_at is null from menu_items where id='${tebs}'`)==='t',`guest shows Tebs: after delete ${goneGuest}, after restore ${backGuest}`);
 // history restore (Kembalikan)
 await o3.goto(B+'/admin#/lainnya');await o3.waitForTimeout(1200);
 const row=o3.locator('.hist').filter({hasText:'Lava Fries: Habis'}).first();await row.locator('button:has-text("Kembalikan")').click();await o3.click('.confirm .btn-fire');await o3.waitForTimeout(1500);
 rep('Riwayat: Kembalikan',sql(`select available from menu_items where name_id='Lava Fries'`)==='t','Lava Fries back to Tersedia, by Kasir 1 change reverted by owner');
 
 // promo higher than normal
 await o3.goto(B+'/admin#/highlight');await o3.waitForTimeout(1000);await o3.fill('#pp','50000');await o3.waitForTimeout(200);
 const perr=await o3.locator('.err').first().textContent();const goDis=await o3.locator('button:has-text("Tayangkan promo")').isDisabled();
 await o3.fill('#pp','25000');await o3.click('button:has-text("Tayangkan promo")');await o3.waitForTimeout(1200);
 rep('Promo higher than normal',perr.includes('lebih murah')&&goDis&&sql(`select promo_price||'/'||promo_active from menu_items where name_id='Paket Nasi'`)==='25000/true',`50000 on Rp38K: "${perr}", button disabled=${goDis}; 25000 then saved and live`);
 
 await g.reload();await g.waitForTimeout(2000);
 console.log('\nSUMMARY',R.filter(r=>r.ok).length,'/',R.length,'passed');process.exitCode=R.every(r=>r.ok)?0:1;
 await b.close();})().catch(e=>{console.log('CRASH',e.message);process.exit(1)});
