const foods=[
{id:1,name:'Osh',category:'Milliy',emoji:'🍲',price:38000,desc:'Xonaki sabzi, go\'sht va ziravorlar bilan'},
{id:2,name:'Manti',category:'Milliy',emoji:'🥟',price:32000,desc:'Bug\'da pishirilgan, qatiq bilan'},
{id:3,name:'Lag\'mon',category:'Milliy',emoji:'🍜',price:36000,desc:'Qo\'lda tortilgan lag\'mon'},
{id:4,name:'Chivapchichi',category:'Go\'shtli',emoji:'🥩',price:42000,desc:'Qazonda tozalangan mol go\'shti'},
{id:5,name:'Tovuq shashlik',category:'Go\'shtli',emoji:'🍢',price:28000,desc:'Tandirda pishgan tovuq go\'shti'},
{id:6,name:'Burger “Taomix”',category:'Fastfud',emoji:'🍔',price:34000,desc:'Mol go\'shti, pishloq, sabzavot'},
{id:7,name:'Pizza “Pesto”',category:'Fastfud',emoji:'🍕',price:46000,desc:'Pesto, pomidor, mozzarella'},
{id:8,name:'Sezar salati',category:'Salatlar',emoji:'🥗',price:26000,desc:'Tovuq, romen va sezar sousi'},
{id:9,name:'Limonli ichimlik',category:'Ichimliklar',emoji:'🥤',price:12000,desc:'Qora choy, limon va muz'}
];
let cart=JSON.parse(localStorage.getItem('taomix-cart')||'[]');
let orders=[];
let reportStats={dailyRevenue:0,ordersToday:0,customerCount:0,averageOrderValue:0};
let managedUsers=[];
let auditLogs=[];
let currentRole='mijoz';let activeCategory='Hammasi';
localStorage.removeItem('taomix-orders');
const app=document.querySelector('#app');
const fmt=n=>new Intl.NumberFormat('uz-UZ').format(n)+' so\'m';
const statusNames={new:'Yangi',cooking:'Tayyorgarlik',ready:'Tayyor',served:'Topshirildi',paid:'To\'landi'};
function save(){localStorage.setItem('taomix-cart',JSON.stringify(cart));}
function render(){
 if(currentRole==='mijoz')renderCustomer();
 if(currentRole==='ofitsiant')renderWaiter();
 if(currentRole==='oshpaz')renderChef();
 if(currentRole==='menejer')renderManager();
 updateCart();
}
function renderCustomer(){
 const firstName=window.authUser?.name.trim().split(/\s+/)[0]||'Aziz';
 document.querySelector('#pageTitle').textContent=`Xush kelibsiz, ${firstName}! 👋`;
 const cats=['Hammasi','Milliy','Go\'shtli','Fastfud','Salatlar','Ichimliklar'];
 const query=document.querySelector('#globalSearch').value.trim().toLowerCase();
 const list=foods.filter(f=>(activeCategory==='Hammasi'||f.category===activeCategory)&&(!query||f.name.toLowerCase().includes(query)||f.category.toLowerCase().includes(query)));
 app.innerHTML=`<section><div class="section-head"><div><h2>Menyudan tanlang</h2><p>Eng sevimli taomlaringizni buyurtma qiling</p></div></div><div class="category-row">${cats.map(c=>`<button class="category-chip ${activeCategory===c?'active':''}" data-category="${c}">${c==='Milliy'?'Milliy taomlar':c==='Go\'shtli'?'Go\'shtli':c==='Fastfud'?'Fastfud':c==='Salatlar'?'Salatlar':c==='Ichimliklar'?'Ichimliklar':c}</button>`).join('')}</div><div class="menu-grid">${list.map(f=>`<article class="food-card"><div class="food-image"><small>${f.category}</small>${f.emoji}</div><div class="food-info"><h3>${f.name}</h3><p>${f.desc}</p><div class="food-bottom"><strong>${fmt(f.price)}</strong><button class="add-button" data-add="${f.id}" aria-label="${f.name} qo'shish">+</button></div></div></article>`).join('')||'<p>Taom topilmadi.</p>'}</div><div class="section-head" style="margin-top:24px"><div><h2>Buyurtmalarim</h2><p>Faqat siz yaratgan buyurtmalar ko‘rinadi</p></div></div><div class="panel"><div class="panel-title"><h2>Mening buyurtmalarim</h2><span class="status served">${orders.length} ta</span></div><div class="orders-list">${orders.length?orderRows():'<p>Hozircha buyurtmalar yo‘q.</p>'}</div></div></section>`;
 document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{activeCategory=b.dataset.category;render()});
 document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>addToCart(+b.dataset.add));
}
function renderWaiter(){
 document.querySelector('#pageTitle').textContent='Stol buyurtmalari';
 const paidTotal=orders.filter(order=>order.status==='paid').reduce((sum,order)=>sum+order.total,0);
 app.innerHTML=`<section><div class="section-head"><div><h2>Faol buyurtmalar</h2><p>Mijozlar uchun buyurtmalar holatini boshqaring</p></div></div><div class="stats-grid"><div class="stat-card"><span>Yangi buyurtmalar<b>🆕</b></span><strong>${orders.filter(o=>o.status==='new').length}</strong></div><div class="stat-card"><span>Bo'sh stol<b>🪑</b></span><strong>6</strong></div><div class="stat-card"><span>Tayyor<b>✅</b></span><strong>${orders.filter(o=>o.status==='ready').length}</strong></div><div class="stat-card"><span>Bugungi savdo<b>💳</b></span><strong>${fmt(paidTotal)}</strong></div></div><div class="panel"><div class="panel-title"><h2>Buyurtmalar</h2><span class="status served">${orders.length} ta</span></div><div class="orders-list">${orderRows()}</div></div><div class="section-head" style="margin-top:24px"><div><h2>Stollar</h2><p>Joriy stol holati</p></div></div><div class="table-grid">${[1,2,3,4,5,6,7,8].map(n=>`<article class="table-card ${n===3||n===7||n===10?'busy':'free'}"><h3>${n}-stol</h3><p>${n===3||n===7?'Buyurtma faol':'Bo‘sh'}</p></article>`).join('')}</div></section>`;bindOrderActions();
}
function renderChef(){
 document.querySelector('#pageTitle').textContent='Oshxona navbati';
 app.innerHTML=`<section><div class="section-head"><div><h2>Tayyorlanayotgan buyurtmalar</h2><p>Navbat va tayyorlik holatini boshqaring</p></div></div><div class="stats-grid"><div class="stat-card"><span>Yangi<b>🔔</b></span><strong>${orders.filter(o=>o.status==='new').length}</strong></div><div class="stat-card"><span>Tayyorlanmoqda<b>🔥</b></span><strong>${orders.filter(o=>o.status==='cooking').length}</strong></div><div class="stat-card"><span>Tayyor<b>🍽️</b></span><strong>${orders.filter(o=>o.status==='ready').length}</strong></div><div class="stat-card"><span>O'rtacha vaqt<b>⏱️</b></span><strong>18 min</strong></div></div><div class="panel"><div class="panel-title"><h2>Oshxona ekrani</h2><span class="status cooking">Jonli</span></div><div class="orders-list">${orderRows()}</div></div></section>`;bindOrderActions();
}
function renderManager(){
 document.querySelector('#pageTitle').textContent='Boshqaruv paneli';
 app.innerHTML=`<section><div class="stats-grid"><div class="stat-card"><span>Bugungi tushum</span><strong>${fmt(reportStats.dailyRevenue)}</strong></div><div class="stat-card"><span>Buyurtmalar</span><strong>${reportStats.ordersToday}</strong></div><div class="stat-card"><span>Mijozlar</span><strong>${reportStats.customerCount}</strong></div><div class="stat-card"><span>O'rtacha chek</span><strong>${fmt(reportStats.averageOrderValue)}</strong></div></div><div class="panel"><div class="panel-title"><h2>Foydalanuvchilar va rollar</h2><span class="status served">${managedUsers.length} ta</span></div><div class="orders-list">${managedUsers.map(user=>`<div class="order-row"><div class="order-details"><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(user.login)}</small></div><select class="action-select" data-role-user-id="${escapeHtml(user.id)}" ${user.id===window.authUser?.id?'disabled':''}>${APP_ROLE_OPTIONS.map(role=>`<option value="${role}" ${user.role===role?'selected':''}>${ROLE_NAMES[role]}</option>`).join('')}</select>${user.id===window.authUser?.id?'<span class="status served">Siz</span>':'<button class="action-select" data-save-role="${escapeHtml(user.id)}">Saqlash</button>'}</div>`).join('')}</div></div><div class="panel" style="margin-top:24px"><div class="panel-title"><h2>Xavfsizlik jurnali</h2><span class="status served">${auditLogs.length} yozuv</span></div><div class="orders-list">${auditLogs.map(entry=>`<div class="order-row"><div class="order-id">${AUDIT_ACTION_NAMES[entry.action]||escapeHtml(entry.action)}<small style="display:block;color:#9aa1af">${new Date(entry.timestamp).toLocaleString('uz-UZ')}</small></div><div class="order-details"><strong>${escapeHtml(entry.login||'Anonim')}</strong><small>${escapeHtml(entry.ip)} · ${escapeHtml(entry.details||'')}</small></div><span class="status ${entry.result==='muvaffaqiyatli'?'paid':entry.result==='bloklandi'?'cooking':'served'}">${escapeHtml(entry.result)}</span></div>`).join('')||'<p>Jurnal bo‘sh.</p>'}</div></div><div class="panel" style="margin-top:24px"><div class="panel-title"><h2>So‘nggi buyurtmalar</h2><button class="category-chip" id="resetDemo">Demo reset</button></div><div class="orders-list">${orderRows()}</div></div></section>`;bindOrderActions();bindRoleActions();document.querySelector('#resetDemo').onclick=async()=>{try{const response=await fetch('/api/orders/reset',{method:'POST'});const data=await readAuthResponse(response);orders=data.orders;await loadRoleData();showToast('Demo buyurtmalar tiklandi')}catch(error){showToast(authErrorMessage(error))}};
}
function orderRows(){return orders.map(o=>`<div class="order-row"><div class="order-id">${o.id}<small style="display:block;color:#9aa1af">${o.time}</small></div><div class="order-details">${o.items}<small>${o.table} · ${fmt(o.total)}</small></div><span class="status ${o.status}">${statusNames[o.status]}</span>${o.nextStatus?`<button class="action-select" data-order-id="${o.id}" data-next-status="${o.nextStatus}">${{cooking:'Tayyorlashga ol',ready:'Tayyor qildi',served:'Topshirish',paid:'To‘lov qildi'}[o.nextStatus]}</button>`:''}<span class="status paid">Aktiv</span></div>`).join('')}
function bindOrderActions(){document.querySelectorAll('[data-order-id]').forEach(button=>button.onclick=async()=>{try{const response=await fetch(`/api/orders/${encodeURIComponent(button.dataset.orderId)}/status`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:button.dataset.nextStatus})});await readAuthResponse(response);await loadRoleData();showToast(`${button.dataset.orderId} holati yangilandi`)}catch(error){showToast(authErrorMessage(error))}})}
const APP_ROLE_OPTIONS=['mijoz','ofitsiant','oshpaz','menejer'];
const ROLE_NAMES={mijoz:'Mijoz',ofitsiant:'Ofitsiant',oshpaz:'Oshpaz',menejer:'Menejer'};
const AUDIT_ACTION_NAMES={login_success:'Kirish',login_failed:'Muvaffaqiyatsiz urinish',logout:'Chiqish',logout_all:'Barcha qurilmadan chiqish',role_change:'Rol o‘zgarishi',role_change_denied:'Rol o‘zgarishi rad etildi',access_denied:'Ruxsat rad etildi'};
function escapeHtml(value){return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch])}
function bindRoleActions(){document.querySelectorAll('[data-save-role]').forEach(button=>button.onclick=async()=>{const userId=button.dataset.saveRole;const select=document.querySelector(`[data-role-user-id="${CSS.escape(userId)}"]`);try{const response=await fetch(`/api/users/${encodeURIComponent(userId)}/role`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:select.value})});const data=await readAuthResponse(response);const index=managedUsers.findIndex(user=>user.id===userId);if(index>=0)managedUsers[index]=data.user;render();showToast(`${data.user.name} roli yangilandi`)}catch(error){showToast(authErrorMessage(error))}})}
function addToCart(id){const food=foods.find(f=>f.id===id);const item=cart.find(i=>i.id===id);item?item.qty++:cart.push({id,name:food.name,emoji:food.emoji,price:food.price,qty:1});save();updateCart();showToast(`${food.name} savatchaga qo'shildi`)}
function updateCart(){const count=cart.reduce((a,i)=>a+i.qty,0);document.querySelector('#cartCount').textContent=count;const total=cart.reduce((a,i)=>a+i.price*i.qty,0);document.querySelector('#cartTotal').textContent=fmt(total);document.querySelector('#cartItems').innerHTML=cart.length?cart.map(i=>`<div class="cart-item"><div class="cart-item-icon">${i.emoji}</div><div><h4>${i.name}</h4><small>${fmt(i.price)}</small></div><div class="qty"><button data-minus="${i.id}">−</button><b>${i.qty}</b><button data-plus="${i.id}">+</button></div></div>`).join(''):'<div class="cart-empty"><span>🛒</span>Hozircha savatcha bo‘sh</div>';document.querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>{cart.find(i=>i.id===+b.dataset.plus).qty++;save();updateCart()});document.querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>{const i=cart.find(x=>x.id===+b.dataset.minus);i.qty--;if(i.qty<=0)cart=cart.filter(x=>x.id!==i.id);save();updateCart()});}
function openCart(){document.querySelector('#cartDrawer').classList.add('open');document.querySelector('#overlay').classList.add('open')}
function closeCart(){document.querySelector('#cartDrawer').classList.remove('open');document.querySelector('#overlay').classList.remove('open');document.querySelector('.sidebar').classList.remove('open')}
function showToast(text){const t=document.querySelector('#toast');t.textContent=text;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2200)}
function openModal(html){document.querySelector('#modalContent').innerHTML=html;document.querySelector('#modalBackdrop').classList.add('open')}
function closeModal(){document.querySelector('#modalBackdrop').classList.remove('open')}
document.querySelectorAll('.role-button').forEach(b=>b.onclick=()=>{if(!window.authUser){showToast('Avval tizimga kiring');return}if(b.dataset.role!==window.authUser.role){showToast('Sizning rolingiz uchun bu bo‘lim mavjud emas');return}document.querySelectorAll('.role-button').forEach(x=>x.classList.remove('active'));b.classList.add('active');currentRole=b.dataset.role;closeCart();render()});
document.querySelector('#openCart').onclick=openCart;document.querySelector('#closeCart').onclick=closeCart;document.querySelector('#overlay').onclick=closeCart;document.querySelector('#menuToggle').onclick=()=>document.querySelector('.sidebar').classList.toggle('open');document.querySelector('#modalClose').onclick=closeModal;document.querySelector('#modalBackdrop').onclick=e=>{if(e.target.id==='modalBackdrop')closeModal()};
document.querySelector('#globalSearch').oninput=()=>render();
document.querySelector('#checkoutButton').onclick=()=>{
 if(!cart.length){showToast('Savatcha bo\'sh');return}
 openModal(`<h2 id="modalTitle">Buyurtmani tasdiqlash</h2><div class="form-grid"><label>Stol raqami<select id="checkoutTable"><option>1-stol</option><option>2-stol</option><option selected>3-stol</option><option>4-stol</option><option>5-stol</option><option>6-stol</option></select></label><label>Izoh<textarea id="checkoutNote" rows="3" placeholder="Masalan: achchiq bo'lsin"></textarea></label><div class="cart-total"><span>To‘lov:</span><strong>${document.querySelector('#cartTotal').textContent}</strong></div><button class="primary-button" id="confirmOrder">Tasdiqlash</button></div>`);
 document.querySelector('#confirmOrder').onclick=async()=>{
  const table=document.querySelector('#checkoutTable').value;
  const button=document.querySelector('#confirmOrder');
  button.disabled=true;
  try{
   const response=await fetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({table,items:cart.map(item=>({id:item.id,qty:item.qty}))})});
   const data=await readAuthResponse(response);
   cart=[];save();updateCart();closeCart();closeModal();
   await loadRoleData();
   openModal(`<div class="order-success"><div class="success-icon">✓</div><h2>Buyurtma qabul qilindi!</h2><p>${data.order.table} uchun buyurtma oshxonaga yuborildi.</p><button class="primary-button" id="successClose">Davom etish</button></div>`);
   document.querySelector('#successClose').onclick=closeModal;
  }catch(error){showToast(authErrorMessage(error));button.disabled=false}
 };
};
const date=new Intl.DateTimeFormat('uz-UZ',{day:'numeric',month:'long',year:'numeric'}).format(new Date());document.querySelector('#todayDate').textContent=date.charAt(0).toUpperCase()+date.slice(1);
render();
// Autentifikatsiya (bcryptjs bcrypt bilan serverda parol hashlarini saqlaydi)
let authMode='login';
window.authUser=null;
const authScreen=document.querySelector('#authScreen');
const authTitle=document.querySelector('#authTitle');
const authSubtitle=document.querySelector('#authSubtitle');
const authError=document.querySelector('#authError');

async function readAuthResponse(response){
 const contentType=response.headers.get('content-type')||'';
 if(!contentType.includes('application/json'))throw new Error('Backend javob bermadi. Terminalda node server.js buyrug‘ini ishga tushiring va http://localhost:5500 manzilini oching.');
 const data=await response.json();
 if(!response.ok)throw new Error(data.error||`Server xatosi (${response.status})`);
 return data;
}

function authErrorMessage(error){
 return error instanceof TypeError?'Backend serveriga ulanib bo‘lmadi. Terminalda node server.js buyrug‘ini ishga tushiring.':error.message;
}

async function loadRoleData(){
 const role=window.authUser?.role;
 orders=[];
 reportStats={dailyRevenue:0,ordersToday:0,customerCount:0,averageOrderValue:0};
 managedUsers=[];
 auditLogs=[];
 try{
  if(['mijoz','ofitsiant','oshpaz','menejer'].includes(role)){
   const response=await fetch('/api/orders',{headers:{'Cache-Control':'no-store'}});
   orders=(await readAuthResponse(response)).orders;
  }
  if(role==='menejer'){
   const response=await fetch('/api/reports',{headers:{'Cache-Control':'no-store'}});
   reportStats=await readAuthResponse(response);
   const usersResponse=await fetch('/api/users',{headers:{'Cache-Control':'no-store'}});
   managedUsers=(await readAuthResponse(usersResponse)).users;
   const auditResponse=await fetch('/api/audit',{headers:{'Cache-Control':'no-store'}});
   auditLogs=(await readAuthResponse(auditResponse)).entries;
  }
  render();
 }catch(error){
  render();
  showToast(authErrorMessage(error));
 }
}

function setAuthMode(mode){
 authMode=mode;
 document.querySelector('#loginTab').classList.toggle('active',mode==='login');
 document.querySelector('#registerTab').classList.toggle('active',mode==='register');
 document.querySelector('#nameField').hidden=mode==='login';
 document.querySelector('#roleField').hidden=mode==='login';
 const passwordInput=document.querySelector('#authPassword');
 passwordInput.autocomplete=mode==='login'?'current-password':'new-password';
 passwordInput.minLength=mode==='login'?8:10;
 passwordInput.placeholder=mode==='login'?'Parolingiz':'Kamida 10 belgi, harf va raqam';
 authTitle.textContent=mode==='login'?'Tizimga kirish':'Yangi hisob yaratish';
 authSubtitle.textContent=mode==='login'?'Hisobingiz bilan davom eting':'Restoran tizimiga qo‘shiling';
 document.querySelector('#authSubmit').textContent=mode==='login'?'Kirish':'Ro‘yxatdan o‘tish';
 authError.textContent='';
}

function initials(name){return name.trim().split(/\s+/).filter(Boolean).map(v=>v[0]).join('').slice(0,2).toUpperCase()}
function applyUser(user){
 window.authUser=user;
 currentRole=user.role;
 orders=[];
 reportStats={dailyRevenue:0,ordersToday:0,customerCount:0,averageOrderValue:0};
 document.querySelectorAll('.role-button').forEach(b=>b.classList.toggle('active',b.dataset.role===user.role));
 document.querySelector('#profileName').textContent=user.name;
 document.querySelector('#profileRole').textContent={mijoz:'Mijoz',ofitsiant:'Ofitsiant',oshpaz:'Oshpaz',menejer:'Menejer'}[user.role];
 document.querySelector('#profileAvatar').textContent=initials(user.name);
 authScreen.classList.add('hidden');
 render();
 loadRoleData();
}

let pendingTotpId=null;let pendingGoogleLinkId=null;

function resetTotpUi(){
 pendingTotpId=null;
 document.querySelector('#totpField').hidden=true;
 document.querySelector('#authTotp').value='';
 document.querySelector('#authPassword').disabled=false;
 document.querySelector('#authSubmit').textContent=authMode==='login'?'Kirish':'Ro‘yxatdan o‘tish';
 delete document.querySelector('#authSubmit').dataset.totp;
}

const oldSetAuthMode=setAuthMode;
setAuthMode=function(mode){oldSetAuthMode(mode);resetTotpUi();};

document.querySelector('#loginTab').onclick=()=>setAuthMode('login');
document.querySelector('#registerTab').onclick=()=>setAuthMode('register');
document.querySelector('#googleLogin').onclick=()=>window.location.assign('/api/auth/google');

document.querySelector('#authForm').onsubmit=async e=>{
 e.preventDefault();authError.textContent='';

 if(document.querySelector('#authSubmit').dataset.totp==='true'){
  const code=document.querySelector('#authTotp').value.trim();
  try{
   const response=await fetch('/api/auth/login/totp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pendingId:pendingTotpId,code})});
   const data=await readAuthResponse(response);
   resetTotpUi();applyUser(data.user);showToast(data.backupCodeUsed?'Zaxira kodi ishlatildi':'Xavfsiz kirildi');
  }catch(error){authError.textContent=authErrorMessage(error)}
  return;
 }

 if(pendingGoogleLinkId){
  const password=document.querySelector('#authPassword').value;
  try{
   const response=await fetch('/api/auth/google/link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pendingId:pendingGoogleLinkId,password})});
   const data=await readAuthResponse(response);
   if(data.requiresTotp){
    pendingGoogleLinkId=null;
    pendingTotpId=data.pendingId;
    document.querySelector('#totpField').hidden=false;
    document.querySelector('#authPassword').disabled=true;
    document.querySelector('#authSubmit').textContent='2FA kodini tasdiqlash';
    document.querySelector('#authSubmit').dataset.totp='true';
    document.querySelector('#authTotp').focus();
    return;
   }
   pendingGoogleLinkId=null;applyUser(data.user);showToast('Google hisobi muvaffaqiyatli bog‘landi');
  }catch(error){authError.textContent=authErrorMessage(error)}
  return;
 }

 const login=document.querySelector('#authLogin').value.trim();
 const password=document.querySelector('#authPassword').value;
 if(authMode==='register'){
  if(!document.querySelector('#authName').value.trim()){authError.textContent='Ism va familiyani kiriting';return}
  if(password.length<10||!/[A-Za-z]/.test(password)||!/\d/.test(password)){authError.textContent='Parol kamida 10 belgi, harf va raqamdan iborat bo‘lsin';return}
 }
 const body={login,password};
 if(authMode==='register')body.name=document.querySelector('#authName').value.trim(),body.role='mijoz';

 try{
  const endpoint=authMode==='login'?'login':'register';
  const response=await fetch(`/api/auth/${endpoint}`,{method:'POST',headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(body)});
  const data=await readAuthResponse(response);
  if(data.requiresTotp){
   pendingTotpId=data.pendingId;
   document.querySelector('#totpField').hidden=false;
   document.querySelector('#authPassword').disabled=true;
   document.querySelector('#authSubmit').textContent='2FA kodini tasdiqlash';
   document.querySelector('#authSubmit').dataset.totp='true';
   document.querySelector('#authTotp').focus();
   return;
  }
  applyUser(data.user);showToast(authMode==='login'?'Xush kelibsiz!':'Hisob muvaffaqiyatli yaratildi');
 }catch(error){authError.textContent=authErrorMessage(error)}
};

async function restoreAuthSession(){
 try{
  const response=await fetch('/api/auth/me',{headers:{'Cache-Control':'no-store'}});
  if(response.status===401)return;
  const data=await readAuthResponse(response);
  applyUser(data.user);
 }catch(error){authError.textContent=authErrorMessage(error)}
}
restoreAuthSession();

document.querySelector('#forgotPassword').onclick=async()=>{
 const login=document.querySelector('#authLogin').value.trim();
 if(!login){authError.textContent='Avval login yoki emailni kiriting';return}
 try{
  const response=await fetch('/api/auth/password/forgot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login})});
  const data=await response.json();
  authError.style.color='var(--green)';
  authError.textContent=data.message;
 }catch(error){authError.textContent='Xatolik yuz berdi'}
};

document.querySelector('.profile .icon-button').onclick=async()=>{
 if(!window.authUser){return}
 openModal(`<h2 id="modalTitle">Hisob xavfsizligi</h2><div class="form-grid"><p class="security-note">Google Authenticator yoki mos TOTP ilovasi yordamida vaqtga asoslangan kodlardan foydalaning.</p><button type="button" class="primary-button" id="setupTotp">TOTP 2FA sozlash</button><button type="button" class="category-chip" id="logoutButton" style="width:100%">Ushbu qurilmadan chiqish</button><button type="button" class="category-chip" id="logoutAllButton" style="width:100%">Barcha qurilmalardan chiqish</button></div>`);
 document.querySelector('#setupTotp').onclick=async()=>{
  const response=await fetch('/api/auth/2fa/setup',{method:'POST'});
  const data=await response.json();
  if(!response.ok){showToast(data.error);return}
  openModal(`<h2 id="modalTitle">TOTP 2FA sozlash</h2><div class="qr-box"><img alt="Google Authenticator yoki mos TOTP ilovasi uchun QR kodi" src="${data.qrDataUrl}"><p class="totp-secret">${data.secret}</p></div><div class="form-grid"><label>Autentifikator ilovasidagi 6 xonali kod<input id="setupTotpCode" inputmode="numeric" maxlength="6"></label><button class="primary-button" id="verifyTotpSetup">Tasdiqlash</button></div>`);
  document.querySelector('#verifyTotpSetup').onclick=async()=>{
   const code=document.querySelector('#setupTotpCode').value.trim();
   const verify=await fetch('/api/auth/2fa/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({setupId:data.setupId,code})});
   const result=await verify.json();
   if(!verify.ok){showToast(result.error);return}
   if(!Array.isArray(result.backupCodes)||result.backupCodes.length!==10){showToast('2FA yoqildi, ammo zaxira kodlari ko‘rsatilmagan. Administratorga murojaat qiling');return}
   const backupCodes=result.backupCodes;
   openModal(`<h2 id="modalTitle">Zaxira kodlarini saqlang</h2><div class="form-grid"><p class="security-note">Har bir kod faqat bir marta ishlaydi. Kodlar qayta ko‘rsatilmaydi; ularni xavfsiz joyda saqlang.</p><label>Zaxira kodlari<textarea id="backupCodesOutput" rows="10" readonly>${backupCodes.join('\n')}</textarea></label><button class="category-chip" id="copyBackupCodes">Kodlarni nusxalash</button><button class="primary-button" id="closeBackupCodes">Saqladim</button></div>`);
   document.querySelector('#copyBackupCodes').onclick=async()=>{
    try{await navigator.clipboard.writeText(backupCodes.join('\n'));showToast('Zaxira kodlari nusxalandi')}
    catch(error){showToast('Nusxa olinmadi. Kodlarni qo‘lda saqlang')}
   };
   document.querySelector('#closeBackupCodes').onclick=closeModal;
  };
 };
 const logout=async endpoint=>{
  try{
   const response=await fetch(endpoint,{method:'POST'});
   await readAuthResponse(response);
   window.authUser=null;closeModal();authScreen.classList.remove('hidden');setAuthMode('login');
  }catch(error){showToast(authErrorMessage(error))}
 };
 document.querySelector('#logoutButton').onclick=()=>logout('/api/auth/logout');
 document.querySelector('#logoutAllButton').onclick=()=>logout('/api/auth/logout-all');
};
const totpRequiredParam=new URLSearchParams(window.location.search).get('totp_required');
if(totpRequiredParam){pendingTotpId=totpRequiredParam;document.querySelector('#totpField').hidden=false;document.querySelector('#authPassword').disabled=true;document.querySelector('#authSubmit').textContent='2FA kodini tasdiqlash';document.querySelector('#authSubmit').dataset.totp='true';window.history.replaceState({},document.title,window.location.pathname)}
const resetTokenParam=new URLSearchParams(window.location.search).get('reset_token');
if(resetTokenParam){
 window.history.replaceState({},document.title,window.location.pathname);
 openModal(`<h2 id="modalTitle">Yangi parol o‘rnatish</h2><div class="form-grid"><label>Yangi parol<input id="newResetPassword" type="password" minlength="10" autocomplete="new-password" placeholder="Kamida 10 belgi"></label><button class="primary-button" id="confirmPasswordReset">Parolni yangilash</button></div>`);
 document.querySelector('#confirmPasswordReset').onclick=async()=>{
  const password=document.querySelector('#newResetPassword').value;
  if(password.length<10||!/[A-Za-z]/.test(password)||!/\d/.test(password)){showToast('Parol kamida 10 belgi, harf va raqamdan iborat bo‘lsin');return}
  const response=await fetch('/api/auth/password/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:resetTokenParam,password})});
  const data=await response.json();
  if(!response.ok){showToast(data.error);return}
  closeModal();showToast(data.message);
 };
}
const authErrorParam=new URLSearchParams(window.location.search).get('auth_error');
if(authErrorParam){
 authScreen.classList.remove('hidden');
 authError.textContent=authErrorParam;
 window.history.replaceState({},document.title,window.location.pathname);
}
const googleLinkParam=new URLSearchParams(window.location.search).get('google_link');
if(googleLinkParam){
 pendingGoogleLinkId=googleLinkParam;
 setAuthMode('login');
 const loginInput=document.querySelector('#authLogin');
 loginInput.disabled=true;
 loginInput.required=false;
 loginInput.closest('label').hidden=true;
 document.querySelector('#loginTab').hidden=true;
 document.querySelector('#registerTab').hidden=true;
 document.querySelector('#forgotPassword').hidden=true;
 document.querySelector('#googleLogin').hidden=true;
 authTitle.textContent='Google hisobini bog‘lash';
 authSubtitle.textContent='Email tasdiqlandi. Mavjud hisob egasi ekaningizni parol bilan tasdiqlang.';
 document.querySelector('#authSubmit').textContent='Hisoblarni bog‘lash';
 document.querySelector('#authPassword').focus();
 window.history.replaceState({},document.title,window.location.pathname);
}
