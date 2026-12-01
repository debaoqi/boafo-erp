/* ================= Boafo ERP · 用户端（移动端 + 网站端） ================= */
const V={};
const WEB=document.body.classList.contains('web'),ADMIN=document.body.classList.contains('admin');const LOGO=window.LOGO_DATA||'logo.svg';
/* 每个页面需要的权限：没有权限直接回首页，部门之间不能越界 */
const NEED={printers:null,mgmt:'mgmt',m_users:'mgmt',m_stores:'mgmt',chat_leave:null,leave:null};
const LIVE=new Set(['printers','chat','msgs','me','mgmt','m_users','m_stores']);
const whName=id=>nm((DB.get('wh',id)||{}).n)||id||'';
const ptName=id=>nmP((DB.get('partners',id)||{}).n)||'—';
const P_=id=>DB.get('products',id)||{n:{zh:'已删除商品',en:'Deleted item'},unit:{zh:'',en:''}};
const pName=id=>nm(P_(id).n);
const unit=p=>nm(p.unit);
const userName=id=>{const u=DB.get('users',id);return u?userDisplayName(u):(S.me&&S.me.id===id?userDisplayName(S.me):'—')};
const thumb=(p,sz)=>`<div class="thumb"${sz?` style="width:${sz}px;height:${sz}px"`:''}>${p.thumb||p.photo?`<img src="${esc(p.thumb||p.photo)}" alt="" loading="lazy" decoding="async">`:esc(nm(p.n).replace(/[^\p{L}\p{N}]/gu,'').slice(0,1))}</div>`;
const myWh=()=>(S.me&&S.me.wh)||'W1';
function hdr(title,right){return `<div class="hdr"><button class="icbtn" onclick="back()" aria-label="back">${ic('back')}</button><div class="ttl">${title}</div>${right||'<span class="sp"></span>'}</div>`}
function emptyBox(icon,txt){return `<div class="empty">${ic(icon)}<div>${txt}</div></div>`}
function sw(on,fn){return `<button class="sw ${on?'on':''}" onclick="${fn}" aria-label="switch"></button>`}

/* ---------- 导航（与 ChinaPaw 相同：历史栈 + 返回恢复滚动位置） ---------- */
function go(v,p={}){S.hist.push({view:S.view,params:S.params,top:$('#screen').scrollTop});S.view=v;S.params=p;render(true)}
function back(){if(sheetOn())return closeSheet();const p=S.hist.pop();if(!p)return tab('home');S.view=p.view;S.params=p.params;render(false);if(S.view==='chat_room')chatScrollLatest();else $('#screen').scrollTop=p.top||0}
function tab(v){S.hist=[];S.view=v;S.params={};render(true)}
function replace(v,p={}){S.view=v;S.params=p;render(true)}
/* 保存后跳到单据详情：如果上一页就是这张单据，就不重复入栈 */
function finish(v,p){const t=S.hist[S.hist.length-1];if(t&&t.view===v&&t.params&&t.params.id===p.id)S.hist.pop();replace(v,p)}
function render(top,soft){
  if(VREC&&S.view==='chat_room'&&S.chId===VREC.ch){chatPaint();return}
  if(!S.me&&S.view!=='login')S.view='login';
  if(!S.me&&sheetOn())closeSheet(true);
  if(S.me&&V[S.view]&&NEED[S.view]&&!can(NEED[S.view])){S.view='home';S.hist=[]}
  document.body.classList.toggle('chat-ui',['chat','chat_room','chat_leave'].includes(S.view));document.body.classList.toggle('chat-room-ui',S.view==='chat_room');const sc=$('#screen');let h='';try{h=(V[S.view]||V.home)()}catch(e){console.error(e);h=`<div class="pad"><div class="note-r">${esc(e.message)}</div></div>`}
  /* soft = 后台数据更新后的刷新：不播放淡入动画、保持滚动位置（避免闪动） */
  sc.innerHTML=`<div class="${soft?'':'fade'}">${S.me?topBars():''}${h}<div class="scroll-end-space" aria-hidden="true"></div></div>`;S.rv=DB.ver;
  const fx=$('#fixed');fx.innerHTML='';sc.querySelectorAll('.bbar').forEach(e=>fx.appendChild(e));if(['chat','chat_room','chat_leave'].includes(S.view)){const header=sc.querySelector('.chat-home-head')||sc.querySelector('.hdr');if(header){header.classList.add('chat-fixed-header');fx.appendChild(header)}}
  const isTab=TABS().some(t=>t[0]===S.view)&&!!S.me;sc.classList.toggle('nonav',!isTab);
  $('#navwrap').innerHTML=S.me&&(isTab||WEB)?tnav():'';document.body.classList.toggle('authed',!!S.me);
  if(top)sc.scrollTop=0;
  if(window.languageServiceStatus&&S.me&&['work','chat','chat_room'].includes(S.view))languageServiceStatus().catch(()=>{});syncUI();updateUnreadBadge();try{pwaBar()}catch(e){}fitText();measureBottomSpace();chatBindViewport(top);requestAnimationFrame(()=>{fitText();measureBottomSpace()});
}
let bottomSpaceObserver=null;
function measureBottomSpace(){const sc=$('#screen');if(!sc?.getBoundingClientRect)return;const rect=sc.getBoundingClientRect();let overlap=0;const bars=document.querySelectorAll('#navwrap .tnav,#fixed .bbar');bars.forEach(bar=>{const r=bar.getBoundingClientRect();if(r.height&&r.top>rect.top+rect.height/2&&r.left<rect.right&&r.right>rect.left)overlap=Math.max(overlap,rect.bottom-r.top)});sc.style.setProperty('--bottom-ui-height',Math.ceil(Math.max(0,overlap))+'px');if(window.ResizeObserver){if(!bottomSpaceObserver)bottomSpaceObserver=new ResizeObserver(()=>measureBottomSpaceValue());bottomSpaceObserver.disconnect();bars.forEach(bar=>bottomSpaceObserver.observe(bar))}}
function measureBottomSpaceValue(){const sc=$('#screen');if(!sc?.getBoundingClientRect)return;const rect=sc.getBoundingClientRect();let overlap=0;document.querySelectorAll('#navwrap .tnav,#fixed .bbar').forEach(bar=>{const r=bar.getBoundingClientRect();if(r.height&&r.top>rect.top+rect.height/2&&r.left<rect.right&&r.right>rect.left)overlap=Math.max(overlap,rect.bottom-r.top)});sc.style.setProperty('--bottom-ui-height',Math.ceil(Math.max(0,overlap))+'px')}
addEventListener('resize',()=>requestAnimationFrame(measureBottomSpaceValue));
/* 标题一律一行：放不下时先缩小字号（最多到 65%），仍放不下才用省略号（与 ChinaPaw v4.3.2 相同） */
/* Shared horizontal navigation cards: readable in Chinese, English and large text. */
function entryDescription(action){const route=(String(action).match(/(?:go|tab)\('([^']+)'/)||[])[1];const copy={
 so_new:['选客户 → 加商品 → 提交','Customer → items → submit'],
 docs:['查看订单进度与待审批单据','Order progress and approvals'],
 po_new:['选供应商 → 加商品 → 下单','Supplier → items → place order'],
 stock:['查询商品、批次与可用数量','Items, batches and availability'],
 recv_pick:['登记到货 → 核对 → 审批入库','Register arrivals → check → receive'],
 take:['录入实盘数量 → 提交复核','Count quantities → submit for review'],
 fin:['收付款、核对与财务审批','Receipts, payments and financial reviews'],
 logi:['查看发货、在途与签收状态','Dispatch, transit and delivery status'],
 m_partners:['新增申请、联系信息与往来档案','Requests, contacts and partner records'],
 m_products:['商品信息、条码与价格申请','Item details, barcodes and price requests'],
 att:['上班、下班与外勤拜访打卡','Clock in, clock out and record field visits'],
 att_stats:['查看出勤、请假与考勤审核','View attendance, leave and corrections'],
 report:['查看日/月销量与业务统计','Daily/monthly sales and business totals'],
 exp:['提交费用凭证 → 审批 → 付款','Submit receipts → review → payment'],
 policy_requests:['客户、价格、人员与费用申请','Customer, price, staff and expense requests'],
 business_control:['应收应付、价格与库存业务','Receivables, payables, pricing and stock'],
 stock_requests:['提交期初库存 → 审批 → 入库','Request opening stock → review → receive'],
 mgmt:['按权限管理账号与公司设置','Accounts and company settings'],
 grns:['查看入库批号与审批进度','View receipt batches and approval progress'],
 pr_new:['关联采购入库单 → 退货申请','Link a goods receipt → request return'],
 sr_new:['关联销售订单 → 退货申请','Link a sales order → request return'],
 import_data:['上传表格 → 预览与校验','Upload a spreadsheet → preview and validate'],
 vehicles:['拍摄铭牌 → 核对车辆信息','Capture a vehicle label → check details']};
 return copy[route]?L(...copy[route]):/scanLookup/.test(action)?L('扫描条码 → 查看商品库存','Scan a barcode → check stock'):''}
/* Reference palette: stable per action, with distinct shades for related entries. */
function entryTheme(action,bg){let key=(String(action).match(/mod:'(\w+)'|k:'(\w+)'|billNew\('(\w+)'|type:'(\w+)'/)||[]).slice(1).find(Boolean)||(String(action).match(/(?:go|tab)\('([^']+)'/)||[])[1]||'';if(key==='docs'&&String(action).includes("docF='approved'"))key='dispatch';if(/scanLookup/.test(action))key='scan';if(/pickImage2/.test(action))key=/,true\)/.test(action)?'camera':'photo';if(/chLoc\(/.test(action))key='location';if(/chatFilePick\(/.test(action))key='file';
 const colors={po:'#F15C50',pur:'#5B83F5',PUR:'#5B83F5',so:'#9D7BF7',sal:'#F9CF49',SAL:'#F9CF49',tf:'#7DA6F3',oi:'#ACDCC4',oo:'#F4A96C',ca:'#E4D3A0',pd:'#B6A0F2',inv:'#CFE66D',rec:'#95CFCB',REC:'#95CFCB',pay:'#F4A49D',PAY:'#F4A49D',inc:'#C7E3A0',exp:'#F3BA77',EXP:'#F3BA77',cus:'#C6DEA0',sup:'#B8D7ED',goods:'#E4D3A0',wh:'#D7E987',staff:'#F6CC81',acc:'#B8C9FA',setup:'#CFBBF1',rpts:'#B5A3DE',sys_param:'#C7D7EB',perm:'#393647',oplog:'#D0B7ED',m_backup:'#ACDCC4',so_new:'#F9CF49',docs:'#9D7BF7',po_new:'#F15C50',stock:'#CFE66D',recv_pick:'#5B83F5',dispatch:'#F4A96C',take:'#B6A0F2',fin:'#292929',logi:'#7DA6F3',logi_svc:'#F5DC7B',m_partners:'#C6DEA0',m_products:'#E4D3A0',att:'#F4A49D',att_stats:'#B8D7ED',report:'#B5A3DE',exp:'#F3BA77',policy_requests:'#D0B7ED',business_control:'#7FC8C4',stock_requests:'#E0C68F',import_data:'#ACDCC4',vehicles:'#EEA8C9',mgmt:'#393647',grns:'#AC8AE7',scan:'#D7E987',msgs:'#95CFCB',photo:'#B8C9FA',camera:'#F6CC81',location:'#C7E3A0',file:'#CFBBF1'};
 const color=colors[key]||({'var(--gold)':'#F9CF49','var(--purple)':'#9D7BF7','var(--green)':'#CFE66D','var(--blue)':'#5B83F5','var(--orange)':'#F15C50'}[bg])||'#C7D7EB';return {bg:color,ink:['#292929','#393647'].includes(color)?'#fff':'#202024'}
}
function entryCard(bg,icon,title,sub,action,fg){const theme=entryTheme(action,bg),ink=theme.ink;bg=theme.bg;return `<button type="button" class="wtile entry-card" style="background:${bg};color:${ink}" onclick="${action}"><span class="wti">${ic(icon,22)}</span><span class="entry-copy"><span class="b">${title}</span>${sub||entryDescription(action)?`<span class="wsub">${sub||entryDescription(action)}</span>`:''}</span><span class="go entry-arrow" aria-hidden="true">${ic('arrow',18)}</span></button>`}
function normalizeEntryCards(){document.querySelectorAll('#screen .wtile,#sheet .wtile,#screen .sc,#screen .wcard').forEach(card=>{const theme=entryTheme(card.getAttribute('onclick'),card.style.background);card.style.background=theme.bg;card.style.color=theme.ink;if(!card.matches('.wtile'))return;if(!card.querySelector(':scope > .entry-arrow,:scope > .go')){const arrow=document.createElement('span');arrow.className='go entry-arrow';arrow.setAttribute('aria-hidden','true');arrow.innerHTML=ic('arrow',18);card.appendChild(arrow)}})}
let entryLabelCanvas=null;
function fitEntryLabels(){document.querySelectorAll('#screen .wtile .b,#screen .wtile .wsub,#screen .sc .t,#screen .sc .roles,#screen .wcard .b,#screen .wcard .xs,#screen .control-title,#sheet .wtile .b,#sheet .wtile .wsub').forEach(e=>{
  if(!e.offsetParent||!e.clientWidth)return;if(e.dataset.entryBaseSize===undefined)e.dataset.entryBaseSize=e.style.fontSize;e.style.fontSize=e.dataset.entryBaseSize;const cs=getComputedStyle(e),base=parseFloat(cs.fontSize);
  entryLabelCanvas=entryLabelCanvas||document.createElement('canvas');const ctx=entryLabelCanvas.getContext('2d');if(!ctx)return;ctx.font=`${cs.fontStyle} ${cs.fontWeight} ${base}px ${cs.fontFamily}`;
  const text=e.textContent.trim().replace(/\s+/g,' '),spacing=parseFloat(cs.letterSpacing)||0,width=ctx.measureText(text).width+Math.max(0,text.length-1)*spacing,room=e.clientWidth;
  let size=width>room?Math.max(1,Math.floor(base*room/width*2)/2):base;e.style.fontSize=size===base?e.dataset.entryBaseSize:size+'px';e.style.whiteSpace='nowrap';e.style.overflow='visible';e.style.textOverflow='clip';
  /* Use the rendered width too: Android text scaling and bold fonts can differ from canvas metrics. */
  for(let i=0;e.scrollWidth>room+1&&size>1&&i<8;i++){size=Math.max(1,Math.min(size-.5,Math.floor(size*room/e.scrollWidth*2)/2));e.style.fontSize=size+'px'}
})}
function fitText(){decorateActions();$$('#screen .hero,#screen .sc .t,#screen .stat .n,#screen .wtile .b,#screen .fit,#screen .ptitle,.seg button,.rolebtn,.badge').forEach(e=>{if(!e.offsetParent||e.closest('.wtile,.sc,.wcard,.control-row'))return;e.style.fontSize='';const cs=parseFloat(getComputedStyle(e).fontSize);let f=cs,i=0;
  e.style.whiteSpace='nowrap';e.style.overflow='hidden';while(e.scrollWidth>e.clientWidth+1&&f>Math.max(12,cs*.75)&&i<20){f-=.5;e.style.fontSize=f+'px';i++}});fitEntryLabels()}
function decorateActions(){normalizeEntryCards();document.querySelectorAll('#screen [onclick],#sheet [onclick]').forEach(e=>{if(/^(BUTTON|INPUT|SELECT|TEXTAREA|IMG|CANVAS)$/.test(e.tagName)||(e.tagName==='A'&&e.hasAttribute('href'))||e.querySelector('button,input,select,textarea,[onclick]'))return;if(!e.hasAttribute('role')){e.classList.add(e.matches('.wtile,.wcard,.box,.sc,.wc,.stat,.av')?'action-card':'action-control');e.setAttribute('role','button');e.setAttribute('tabindex','0')}})}
document.addEventListener('keydown',e=>{const t=e.target;if(!t?.matches?.('.action-control[role="button"],.action-card[role="button"]')||!['Enter',' '].includes(e.key))return;e.preventDefault();t.click()});
addEventListener('resize',()=>{clearTimeout(window._fz);window._fz=setTimeout(fitText,150)});
let _soft=0;
/* 后台刷新：只有数据真的变化（或翻译、汇率更新）时才重画；正在输入或打开弹层时不打断 */
function softRender(force){if(S.me&&S.view==='chat_room'){if(!force&&S.rv===DB.ver)return;chatPaint();S.rv=DB.ver;return}if(!S.me&&!(force&&S.view==='login'))return;if(!force&&S.rv===DB.ver)return;const a=document.activeElement;
  if(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&$('#screen').contains(a))return;if(sheetOn()||!(LIVE.has(S.view)||S.view==='login'))return;
  clearTimeout(_soft);_soft=setTimeout(()=>{const t=$('#screen').scrollTop;render(false,true);$('#screen').scrollTop=t},120)}
let BADGE_TIMER=0,BADGE_LAST='';
function updateUnreadBadge(force=false){clearTimeout(BADGE_TIMER);BADGE_TIMER=setTimeout(async()=>{const user=S.me&&S.me.id,count=S.me?chatUnread()+Alerts.unread():0;const stamp=(user||'')+':'+count;if(!force&&stamp===BADGE_LAST)return;
  if(!isNative()&&navigator.serviceWorker)navigator.serviceWorker.ready.then(r=>r.active&&r.active.postMessage({type:'bf-badge',userId:user||'',count})).catch(()=>{});
  if(navigator.setAppBadge){try{if(count)await navigator.setAppBadge(count);else await navigator.clearAppBadge()}catch(e){}}
  if(isNative()&&NX()){const caps=await voiceCaps();if(caps.notifications){if((S.me&&S.me.id||'')!==(user||''))return;try{await NX().setUnreadBadge({count,text:L(`${count} 条未读消息 / 业务通知`,`${count} unread messages / business notices`)});BADGE_LAST=stamp}catch(e){/* Permission is managed in Me → Phone permissions. */}}}else BADGE_LAST=stamp;
},80)}
let PUSH_DEVICE_TOKEN='',PUSH_BINDING=false,PUSH_STATUS='idle',PUSH_ERROR='';
async function bindPushRegistration(manual=false){if(PUSH_BINDING||!S.me||!DB.cloud||!S.token)return;if(!isNative()||!NX())return bindWebPush(manual);PUSH_BINDING=true;const user=S.me.id,session=S.token;
  try{if(manual)await nativePerms(['notifications']);const caps=await voiceCaps();if(!caps.push){PUSH_STATUS='update';if(manual)toast(L('请安装新版 APP 以启用后台推送','Install the latest app for background push'));return}
    const result=await NX().registerPush();if(!result.token)throw new Error('No FCM token');if(!S.me||S.me.id!==user||S.token!==session)return;
    await rpc('bf_register_push',{p_token:session,p_device_token:result.token});if(!S.me||S.me.id!==user||S.token!==session){await rpc('bf_unregister_push',{p_token:session,p_device_token:result.token}).catch(()=>{});return}
    PUSH_DEVICE_TOKEN=result.token;await NX().setPushUser({userId:user});
    if(NX().notificationStatus){try{const status=await NX().notificationStatus();if(!status.enabled||!status.channelEnabled||!status.badgeEnabled){PUSH_STATUS='permission';PUSH_ERROR=L('推送已注册，但系统通知或图标角标被关闭，请打开手机通知设置。','Push registered, but notifications or badges are disabled in system settings.');if(manual)toast(PUSH_ERROR);return}}catch(e){/* Older APKs do not expose diagnostics. */}}
    PUSH_ERROR='';PUSH_STATUS='ready';updateUnreadBadge(true);if(manual)toast(L('后台推送已连接，请允许系统通知','Background push connected; allow system notifications'),false);
  }catch(e){PUSH_STATUS='setup';PUSH_ERROR=String(e.message||e);if(manual)toast(L('后台推送未就绪：','Background push not ready: ')+String(e.message||e))}finally{PUSH_BINDING=false}}
async function revokePushRegistration(session){if(!isNative())await revokeWebPush(session);const token=PUSH_DEVICE_TOKEN;PUSH_DEVICE_TOKEN='';PUSH_STATUS='idle';try{const caps=await voiceCaps();if(caps.push)await NX().setPushUser({userId:''})}catch(e){}if(session&&token)await rpc('bf_unregister_push',{p_token:session,p_device_token:token}).catch(()=>{})}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&S.me){bindPushRegistration();updateUnreadBadge(true)}});
function todoCount(){return erpTodo().n}
/* 底部导航：按部门显示各自的功能（网页版显示在左侧） */
/* 底部导航：每个职位最多 5 个，“消息”固定在中间；其余功能都在“工作台” */
function TABS(){if(!S.me)return [];const r=S.me.role;const P=can('report')&&['chair','gm','ops','acct','cashier'].includes(r)?['rpts','chart',L('报表','Reports')]:can('stock')&&['buyer','keeper','clerk'].includes(r)?['inv','box',L('库存','Stock')]:['docs','doc',L('单据','Documents')];
  return [['home','home',L('首页','Home')],['work','grid',L('工作台','Work')],['chat','messages-square',L('消息','Chat')],P,['me','user',L('我的','Me')]]}
function tnav(){const v=S.view;const b=n=>n?`<span class="cnt">${n>99?'99+':n}</span>`:'';
  const cnt={work:todoCount(),chat:chatUnread(),me:Alerts.unread()};
  let h=TABS().map(([k,icon,label])=>`<button class="${v===k?'on':''} ${k==='chat'?'nav-chat':''}" onclick="tab('${k}')" aria-label="${esc(label)}"><span class="ti">${ic(icon,22)}${b(cnt[k])}</span><span class="tl">${label}</span></button>`).join('');
  if(WEB){h=`<div class="wbrand"><img class="logo" src="${LOGO}" alt=""><b class="one">${BRAND()}</b></div>`+h+
    [can('report')?['rpts','chart',L('报表','Reports')]:null,['msgs','bell',L('消息','Messages')],can('mgmt')?['mgmt','gear',L('后台管理','Management')]:null].filter(Boolean).map(([k,icon,label])=>`<button class="${v===k||(k==='mgmt'&&v.startsWith('m_'))?'on':''}" onclick="tab('${k}')"><span class="ti">${ic(icon,22)}${k==='msgs'?b(Alerts.unread()):''}</span><span class="tl">${label}</span></button>`).join('')+
    `<div class="wfoot"><div class="row gap6">${ctryBtn()}${langBtn()}${curBtn()}</div><div class="xs" style="margin-top:8px;opacity:.7">${esc(nmP(S.me.name))} · ${esc(userTitle(S.me))}</div></div>`}
  return `<nav class="tnav">${h}</nav>`}
function topBars(){let h='';
  if(!S.online)h+=`<div class="offbar">${ic('cloud',16)} ${L('网络未连接：可查看已缓存数据，开单会暂存本机，联网后自动提交','Offline: cached data available. New orders are saved on this phone and submitted when back online')}</div>`;
  else if(hasUpd())h+=`<div class="updbar" onclick="showUpd(UPD.remote,'web')">${ic('download',16)} ${L('有新版本','New version')} v${esc(UPD.remote.version)} · ${L('点此更新','tap to update')}</div>`;
  return h}
function syncUI(){const c=$('#syncChip');if(!c)return;const n=DB.outbox.length;
  c.className='syncchip'+(!S.online?' off':S.syncing?' busy':'');
  c.innerHTML=`<i></i>${!S.online?L('离线','Offline')+(n?' · '+n:''):S.syncing?L('同步中','Syncing'):n?n+L(' 待提交',' pending'):DB.cloud?L('已同步','Synced'):L('本机','Local')}`}
function syncSheet(){const n=DB.outbox.length;
  openSheet(`<div class="sh">${L('自动同步','Automatic sync')}</div>
   <div class="kv" style="margin-top:12px"><div><div class="l">${L('网络','Network')}</div><div class="v ${S.online?'green':'red'}">${S.online?L('在线','Online'):L('离线','Offline')}</div></div>
   <div><div class="l">${L('待上传','Waiting to upload')}</div><div class="v">${n} ${L('条','item(s)')}</div></div></div>
   <div class="note-g" style="margin-top:14px">${L('数据自动保存、实时同步，不需要手动操作。没有网络时先保存在手机上，联网后自动上传。','Data saves and syncs automatically. Without a network it is kept on the phone and uploads when you are back online.')}</div>`);if(n&&S.online)Sync.run()}

/* ================= 消息提醒 ================= */
const pnL=(id,l)=>{const n=(DB.get('partners',id)||{}).n;return n&&typeof n==='object'?(n[l]||n.zh||n.en):(n||'')};
const prL=(p,l)=>p&&typeof p.n==='object'?(p.n[l]||p.n.zh||p.n.en):((p&&p.n)||'');
const unL=(p,l)=>p&&typeof p.unit==='object'?(p.unit[l]||''):((p&&p.unit)||'');
const Alerts={
  key(){return 'notes_'+(S.me?S.me.id:'x')},
  list(){return LS.get(this.key(),[])},save(a){LS.set(this.key(),a.slice(0,80));updateUnreadBadge()},
  unread(){return S.me?this.list().filter(n=>!n.read).length:0},
  prefs(){return Object.assign({order:true,low:true,check:true},LS.get('prefs_'+(S.me&&S.me.id),{}))},
  add(n,show,t){const a=this.list();if(n.key&&a.some(x=>x.key===n.key))return;n.id=uid('n');n.t=n.t||Date.now();a.unshift(n);this.save(a);if(show)banner(n)},
  scan(rows,show=true){if(!S.me)return;const pf=this.prefs();
    rows.forEach(({k,d})=>{const _add=this.add.bind(this);const self={add:(n,s)=>{n.t=show?Date.now():(d.u||d.t);_add(n,s)}};
      if(k==='msg'){if(show&&!d.rc&&(!d.mem||d.mem.includes(S.me.id))&&!(S.view==='chat_room'&&S.chId===d.ch)&&Date.now()-d.t<60e3){const c=chGet(d.ch);const at=(d.at||[]).includes(S.me.id)||(d.at||[]).includes('all');
        const txt=(c&&c.type!=='dm'?chName(c)+' · ':'')+userName(d.by)+'：'+(d.voice?L('[语音]','[Voice]'):d.img?L('[图片]','[Photo]'):d.loc?L('[位置]','[Location]'):d.file?L('[文件] ','[File] ')+d.file.name:d.text);banner({ic:'chat',c:at?'var(--red)':'var(--green)',zh:(at?'[有人@你] ':'')+txt,en:(at?'[Mentioned] ':'')+txt,go:['chat_room',{ch:d.ch}]})}return};
      if(k!=='bill'||d.by===S.me.id||d.del||!BT[d.type])return;const m=BT[d.type].mod;const T=BT[d.type];
      if(!d.checked&&can(m+'.check')&&pf.check)self.add({key:'bk'+d.id+(d.u||''),ic:'check',c:'var(--purple)',zh:`${T.zh} ${d.no} 待审核 · ${userName(d.by)}`,en:`${T.en} ${d.no} to check · ${userName(d.by)}`,go:['bill',{id:d.id}]},show);
      else if(T.order&&can(d.type==='PO'?'pur.add':'sal.add')&&pf.order)self.add({key:'bo'+d.id,ic:'doc',c:'var(--gold)',zh:`新${T.zh} ${d.no} · ${(DB.get('partners',d.partner)||{n:{}}).n.zh||''}`,en:`New ${T.en} ${d.no}`,go:['bill',{id:d.id}]},show);
      if(d.checked&&d.by===S.me.id&&pf.check)self.add({key:'bc'+d.id+(d.checkAt||''),ic:'check',c:'var(--green)',zh:`${T.zh} ${d.no} 已审核`,en:`${T.en} ${d.no} checked`,go:['bill',{id:d.id}]},show)});
    if(rows.some(r=>r.k==='bill'))this.low(show)},
  low(show){if(!S.me||!this.prefs().low||!can('stock'))return;const day=fday(Date.now());
    DB.all('products').forEach(p=>{if(p.disabled||!+p.min)return;const q=qtyAt(p.id);if(q<+p.min)this.add({key:'low'+p.id+day,ic:'alert',c:'var(--red)',zh:`库存不足：${prL(p,'zh')} 仅剩 ${n2(q)} ${unL(p,'zh')}`,en:`Low stock: ${prL(p,'en')} — ${n2(q)} ${unL(p,'en')} left`,go:['goods_view',{id:p.id}]},show)})},
  first(){if(LS.get('notesInit_'+S.me.id,0))return;const rows=[];DB.all('bill').forEach(d=>rows.push({k:'bill',d}));this.scan(rows,false);LS.set('notesInit_'+S.me.id,1)}
};
function banner(n){noticeSound();const b=$('#banner');if(!b)return;b.innerHTML=`<div class="qi" style="background:${n.c||'var(--gold)'};color:#fff">${ic(n.ic||'bell',18)}</div><div style="flex:1;min-width:0"><div class="b sm">${L('新消息','New')}</div><div class="sm one">${esc(L(n.zh,n.en))}</div></div>`;
  b.onclick=()=>{b.classList.remove('on');markRead(n.id);if(n.go)go(n.go[0],n.go[1])};b.classList.add('on');try{navigator.vibrate&&navigator.vibrate(40)}catch(e){}
  clearTimeout(b._t);b._t=setTimeout(()=>b.classList.remove('on'),4500)}
function markRead(id){const a=Alerts.list();a.forEach(n=>{if(!id||n.id===id)n.read=true});Alerts.save(a)}

/* ================= 登录：只输入密码（不需要手机号），系统按密码识别部门与账号 ================= */
const ROLE_COLOR={chair:'#161616',gm:'#161616',ops:'#3D4A5C',buyer:'#2367B0',sales:'#F2B705',field:'#C98E00',keeper:'#0B7A4B',acct:'#7B4FA0',cashier:'#E87A2B'};
/* 登录：① 部门 → ② 职位（本部门的基本职位 + 后台新增的职位）→ ③ 密码 */
const lgTitle=()=>{const p=S.lgPos&&posById(S.lgPos);return p?nm(p.n):roleName(S.lgRole)};
const lgOpts=d=>[...d.roles.map(r=>({r,p:null,n:roleName(r)})),...positions().filter(p=>!p.del&&p.dept===d.id&&d.roles.includes(p.role)).map(p=>({r:p.role,p:p.id,n:nm(p.n)}))];
function lgDept(id){S.lgDept=id;LS.set('lgDept',id);const o=lgOpts(DEPTS.find(d=>d.id===id));if(o.length===1){S.lgRole=o[0].r;S.lgPos=null}else if(!o.some(x=>x.r===S.lgRole&&(x.p||null)===(S.lgPos||null))){S.lgRole=null;S.lgPos=null}LS.set('lgRole',S.lgRole);LS.set('lgPos',S.lgPos);render(false);setTimeout(()=>{if(S.lgRole){const i=$('#lgPw');i&&i.focus()}},50)}
function lgPick(b,r,p){S.lgRole=r;S.lgPos=p;LS.set('lgRole',r);LS.set('lgPos',p);const pp=lgPeople();if(!pp.some(u=>u.id===S.lgUid))S.lgUid=pp.length===1?pp[0].id:(pp.find(u=>u.id===LS.get('lgUid',''))||{}).id||null;render(false);setTimeout(()=>{const i=$('#lgPw');if(i&&(pp.length<2||S.lgUid))i.focus()},50)}
/* 同一职位的人员（登录时选择）：云端从 bf_staff 取（只有姓名和职位），本机从账号列表取 */
function lgPeople(){if(!S.lgRole)return [];const all=DB.cloud?LS.get('staff',[]):DB.all('users').map(u=>({id:u.id,name:u.name,role:u.role,pos:u.pos||null,active:u.active!==false}));
  const pv=S.lgPos||null;return all.filter(u=>u.active!==false&&u.role===S.lgRole&&(pv?u.pos===pv:!(u.pos&&posById(u.pos))))}
V.login=()=>{if(S.lgRole===undefined){S.lgRole=LS.get('lgRole',null);S.lgPos=LS.get('lgPos',null);S.lgDept=LS.get('lgDept',null)||(S.lgRole?deptOf(S.lgRole).id:null)}
  if(S.lgPos&&!posById(S.lgPos))S.lgPos=null;const dd=DEPTS.find(d=>d.id===S.lgDept);
  if(DB.cloud&&!S._stF){S._stF=1;rpc('bf_staff',{}).then(l=>{if(Array.isArray(l)&&JSON.stringify(l)!==JSON.stringify(LS.get('staff',[]))){LS.set('staff',l);if(S.view==='login')render(false)}}).catch(()=>{})}
  if(S.lgUid===undefined)S.lgUid=LS.get('lgUid',null);const ppl=lgPeople();if(ppl.length===1)S.lgUid=ppl[0].id;
  if(DB.cloud&&!S._posF){S._posF=1;rpc('bf_positions',{}).then(l=>{if(Array.isArray(l)&&JSON.stringify(l)!==JSON.stringify(LS.get('pos',[]))){LS.set('pos',l);if(S.view==='login')render(false)}}).catch(()=>{})}
  return `<div class="login-hero"><div class="row between"><div class="row gap6" style="min-width:0"><img class="logo" src="${LOGO}" alt=""><b style="font-size:18px" class="one">${BRAND()}</b></div><div class="row" style="gap:8px">${ctryBtn()}${langBtn()}</div></div></div>
  <div class="pad" style="padding-top:20px">
   <div class="fld"><label>${L('① 选择部门','① Choose your department')}</label><div class="rolegrid">${DEPTS.map(d=>`<button class="rolebtn ${S.lgDept===d.id?'on':''}" style="--rc:${ROLE_COLOR[d.roles[0]]}" onclick="lgDept('${d.id}')">${esc(deptName(d))}</button>`).join('')}</div></div>
   ${dd?`<div class="fld"><label>${L('② 选择职位','② Choose your position')}</label><div class="chips wrap" id="lgPos">${lgOpts(dd).map(o=>`<span class="chip ${S.lgRole===o.r&&(S.lgPos||null)===o.p?'on':''}" onclick="lgPick(this,'${o.r}',${o.p?`'${o.p}'`:'null'})">${esc(o.n)}</span>`).join('')}</div></div>`:''}
   ${ppl.length>1?`<div class="fld"><label>${L('③ 选择人员','③ Choose your name')}</label><div class="chips wrap" id="lgPpl">${ppl.map(u=>`<span class="chip ${S.lgUid===u.id?'on':''}" onclick="S.lgUid='${u.id}';LS.set('lgUid','${u.id}');$$('#lgPpl .chip').forEach(x=>x.classList.remove('on'));this.classList.add('on');$('#lgPw').focus()">${esc(nmP(u.name))}</span>`).join('')}</div></div>`:''}
   <div class="fld"><label id="lgLab">${(ppl.length>1?L('④ ','④ '):L('③ ','③ '))+(S.lgRole?L('输入','Enter the ')+lgTitle()+L('密码',' password'):L('输入密码','Enter your password'))}</label><div class="row" style="position:relative"><input class="inp" id="lgPw" type="password" inputmode="text" autocomplete="current-password" style="font-size:20px;letter-spacing:3px;text-align:center" placeholder="••••••" onkeydown="if(event.key==='Enter')doLogin()"><button style="position:absolute;right:12px;color:var(--muted)" onclick="const i=$('#lgPw');i.type=i.type==='password'?'text':'password'" aria-label="show">${ic('lock',18)}</button></div></div>
   <div class="row between" style="margin-top:14px"><span class="sm b">${L('自动登录（信任此设备）','Stay signed in (trust this device)')}</span>${sw(LS.get('trust',true),"LS.set('trust',!LS.get('trust',true));render(false)")}</div>
   <div id="lgErr" class="sm red" style="margin-top:10px;min-height:18px"></div>
   <button class="bigbtn" style="width:100%" onclick="doLogin()">${L('登录','Sign in')}</button>
   <div class="xs muted" style="text-align:center;margin-top:22px" data-notr>v${APP_VER} · build ${APP_BUILD} · ${flagE(S.country)} ${esc(C().iso)}</div>
  </div>`};
async function doLogin(){const pw=$('#lgPw').value;const e=$('#lgErr');const ppl=lgPeople();if(ppl.length>1&&!ppl.some(u=>u.id===S.lgUid)){e.textContent=L('请选择人员','Choose your name');return}if(!S.lgDept){e.textContent=L('请先选择部门','Choose your department first');return}if(!S.lgRole){e.textContent=L('请选择职位','Choose your position');return}if(!pw){e.textContent=L('请输入密码','Enter your password');return}
  e.textContent='';try{await login(pw,LS.get('trust',true),S.lgRole,ppl.length>1?S.lgUid:(ppl[0]||{}).id||null);afterLogin()}catch(x){e.textContent=x.message;$('#lgPw').select()}}
function afterLogin(){purgeRestrictedCache();setTimeout(()=>{permAsk(false);bindPushRegistration()},1500);
  S.hist=[];S.view=/mgmt/.test(location.hash)&&can('mgmt')?'mgmt':'home';Alerts.first();Alerts.low(false);render(true);Sync.run('boot');toast(L('欢迎，','Welcome, ')+nmP(S.me.name)+' · '+userTitle(S.me),false)}
function doLogout(){openSheet(`<div class="sh">${L('退出登录？','Sign out?')}</div><div class="sm muted" style="margin-top:6px">${DB.outbox.length?L(`还有 ${DB.outbox.length} 条记录未提交，下次登录后继续提交。`,`${DB.outbox.length} change(s) not yet submitted; they will be sent next time you sign in.`):L('退出后需要重新输入密码登录。','You will need your password to sign in again.')}</div>
  <div class="row gap" style="margin-top:18px"><button class="bigbtn ghost" onclick="closeSheet()">${L('取消','Cancel')}</button><button class="bigbtn red" onclick="closeSheet();logout();S.view='login';render(true)">${L('退出','Sign out')}</button></div>`)}


/* ================= 手机原生能力（安卓 App）：权限、定位、打印、搜索打印机 ================= */
function NX(){try{const P=window.Capacitor&&window.Capacitor.Plugins;return P&&P.JxcNative||null}catch(e){return null}}
/* 申请权限：App 里弹系统的“允许”对话框（只问一次，以后不再问）；网页里由浏览器在第一次使用时询问 */
async function nativePerms(list){const n=NX();if(!n)return {};const st=await n.checkPerms();const need=list.filter(k=>st[k]!=='granted');if(!need.length)return st;return await n.requestPerms({list:need})}
async function permAsk(force){const n=NX();if(!n||!S.me)return;const k='permAsked_v180';if(!force&&LS.get(k,0))return;LS.set(k,1);
  try{const st=await n.checkPerms();const need=['location','camera','microphone','notifications'].filter(x=>st[x]!=='granted');if(!need.length)return;
    openSheet(`<div class="sh">${L('允许 3 个手机权限','Allow 3 phone permissions')}</div><div class="sm" style="margin-top:8px;line-height:1.8">${L('接下来手机会依次弹出窗口，请都点“允许 / 仅在使用中允许”：<br>· <b>位置信息</b>：考勤打卡、发送位置<br>· <b>相机</b>：打卡拍现场照片、拍商品图<br>· <b>麦克风</b>：发语音消息<br>只需要允许这一次，以后使用时不会再问。','Your phone will now ask three times — tap “Allow / While using the app” each time:<br>· <b>Location</b>: check-in, share location<br>· <b>Camera</b>: check-in photo, product photos<br>· <b>Microphone</b>: voice messages<br>You only need to do this once.')}</div>
     <button class="bigbtn" style="width:100%;margin-top:14px" onclick="closeSheet(true);nativePerms(['location','camera','microphone','notifications']).then(()=>updateUnreadBadge(true)).then(()=>toast(L('已设置好','All set'),false)).catch(()=>{})">${ic('check',18)} ${L('好的，开始','OK, go')}</button>`)}catch(e){}}
function pushSettings(){openSheet(`<div class="sh">${L('未读提醒与后台推送','Unread alerts & background push')}</div><div class="note-g">${L('群消息、语音和业务提交会显示未读提示；读完后清除。','Chat, voice and business submissions show an unread badge; reading clears it.')}</div><div class="sm" style="margin-top:12px">${PUSH_STATUS==='ready'?L('后台推送已连接','Background push connected'):esc(PUSH_ERROR||L('尚未连接，请点击下方按钮允许系统通知。','Not connected. Tap below to allow notifications.'))}</div><button class="bigbtn" style="margin-top:12px" onclick="bindPushRegistration(true)">${L('开启通知并连接推送','Allow notifications & connect push')}</button><button class="pill" style="margin-top:12px" onclick="testNoticeSound()">${L('开启提示音并测试','Enable & test sound')}</button>${isNative()?`<button class="pill" style="margin-top:12px" onclick="openPushSystemSettings()">${L('打开系统通知与角标设置','System notification & badge settings')}</button>`:''}<div class="xs muted" style="margin-top:12px">${L('图标显示红点或数字取决于手机桌面；系统强行停止 App 后需重新打开。','Your launcher controls dots/numbers; reopen the app after a system force-stop.')}</div>`)}
function permSheet(){const n=NX();if(!n){openSheet(`<div class="sh">${L('手机权限','Phone permissions')}</div><div class="sm" style="margin-top:8px;line-height:1.8">${isNative()?L('您的安装包是旧版，请安装最新版：新版打开后会自动申请定位、相机、麦克风权限。','This is an old app build — install the latest APK; it asks for location, camera and microphone automatically.')+`<button class="bigbtn" style="width:100%;margin-top:12px" onclick="closeSheet(true);checkUpdate(true)">${ic('refresh',18)} ${L('检查更新','Check for updates')}</button>`:L('网页版在第一次用到时由浏览器询问，点“允许”即可。<br>如果之前点了“拒绝”：Chrome 点地址栏左边的图标 → 权限，把位置、相机、麦克风改成“允许”，再刷新页面。<br>微信里打开的网页不支持定位和录音，请点“…”选“在浏览器打开”。','The browser asks the first time each feature is used — tap Allow.<br>If you tapped Block before: tap the icon left of the address → Permissions → allow Location, Camera and Microphone, then reload.<br>Pages opened inside WeChat cannot use location or recording — open them in Chrome.')}</div>`);return}
  n.checkPerms().then(st=>{const lab={location:[L('位置信息','Location'),L('考勤打卡、发送位置','Check-in, share location')],camera:[L('相机','Camera'),L('打卡拍照、商品图片','Check-in photos, product photos')],notifications:[L('通知与图标未读提示','Notifications & badge'),L('群消息、语音与业务提交提醒','Group chat, voice and submission alerts')],microphone:[L('麦克风','Microphone'),L('语音消息','Voice messages')]};
    openSheet(`<div class="sh">${L('手机权限','Phone permissions')}</div><div class="box" style="padding:4px 16px;margin-top:10px">${Object.keys(lab).map(k=>`<div class="li"><div style="flex:1;min-width:0"><div class="b sm">${lab[k][0]}</div><div class="xs muted">${lab[k][1]}</div></div>${st[k]==='granted'?`<span class="badge b-green">${L('已允许','Allowed')}</span>`:`<button class="pill g" onclick="nativePerms(['${k}']).then(r=>{if(r&&r['${k}']!=='granted')NX().openAppSettings();permSheet()})">${L('允许','Allow')}</button>`}</div>`).join('')}</div>
     <div class="xs muted" style="margin-top:10px;line-height:1.6">${L('如果点“允许”没有弹窗（之前选过“不再询问”），会直接打开本 App 的权限页面，把对应项改成“允许”即可。','If no prompt appears (you chose “Don’t ask again” before), the app’s permission page opens — switch the item to Allow.')}</div>
     <div class="row gap" style="margin-top:12px"><button class="bigbtn ghost" style="flex:1;height:48px" onclick="NX().openAppSettings()">${L('权限页面','Permission page')}</button><button class="bigbtn ghost" style="flex:1;height:48px" onclick="NX().openLocationSettings()">${L('GPS 开关','GPS switch')}</button></div>`)}).catch(()=>{})}
function micHelp(){const n=NX();openSheet(`<div class="sh">${L('麦克风没有打开','Microphone is not allowed')}</div>
  <div class="sm" style="margin-top:8px;line-height:1.8">${n?L('点下面“打开麦克风权限”，在“权限 → 麦克风”里选“仅在使用中允许”，返回后就能发语音。','Tap below → Permissions → Microphone → “Allow while using the app”, then come back.'):isNative()?L('您的安装包是旧版，请安装最新版（会自动申请麦克风权限）。','Old app build — install the latest APK (it asks for the microphone automatically).'):L('Chrome：点地址栏左边的图标 → 权限 → 麦克风 → 允许，然后刷新。微信里打开的网页不能录音，请用 Chrome 打开。','Chrome: tap the icon left of the address → Permissions → Microphone → Allow, then reload. Pages inside WeChat cannot record — use Chrome.')}</div>
  <div class="note-g" style="margin-top:10px">${L('不想开权限也可以：点输入框，用手机键盘上的 🎤 语音输入，说完自动变成文字，同样会自动翻译。这个不需要本软件的任何权限。','No permission needed alternative: tap the text box and use the 🎤 on your phone keyboard — speech becomes text and is translated as usual.')}</div>
  ${n?`<button class="bigbtn" style="width:100%;margin-top:12px" onclick="nativePerms(['microphone']).then(r=>{if(r&&r.microphone!=='granted')NX().openAppSettings();else closeSheet(true)})">${ic('mic',18)} ${L('打开麦克风权限','Allow microphone')}</button>`:''}`)}
V.printers=()=>{const n=NX();const P=S.prn||{};
  return hdr(L('打印机','Printers'))+`<div class="pad">
   <div class="box"><div class="b">${L('WiFi 网络打印机','WiFi network printers')}</div><div class="sm muted" style="margin-top:6px;line-height:1.7">${L('打印机和手机连同一个 WiFi 即可，不用装驱动。打印单据时，系统会自动搜索网络里的打印机，选中后打印；选过一次以后会默认用它。','Put the printer and phone on the same WiFi — no driver needed. When you print, the system searches the network automatically; pick the printer once and it becomes the default.')}</div>
    ${n?`<button class="bigbtn" style="width:100%;margin-top:12px;height:48px" onclick="prnScan()">${ic('refresh',18)} ${P.busy?L('正在搜索…','Searching…'):L('搜索 WiFi 打印机','Search WiFi printers')}</button>
     ${P.list?`<div style="margin-top:10px">${P.list.length?P.list.map(p=>`<div class="li"><div class="qi">${ic('print',18)}</div><div style="flex:1;min-width:0"><div class="b sm one">${esc(p.name)}</div><div class="xs muted one" data-notr>${esc(p.type||'')}${p.host?' · '+esc(p.host):''}</div></div><span class="badge b-green">${L('已找到','Found')}</span></div>`).join(''):`<div class="note-r">${L('没有找到。请确认打印机已开机、已连上 WiFi，并和手机在同一个 WiFi。','Nothing found. Check the printer is on, connected to WiFi, and on the same network as this phone.')}</div>`}</div>`:''}
     <button class="bigbtn ghost" style="width:100%;margin-top:10px;height:48px" onclick="prnTest()">${ic('print',18)} ${L('打印测试页','Print a test page')}</button>`
    :`<button class="bigbtn ghost" style="width:100%;margin-top:12px;height:48px" onclick="prnTest()">${ic('print',18)} ${L('打印测试页','Print a test page')}</button>`}</div>
   <div class="sec-h">${L('第一次使用','First-time setup')}</div><div class="box sm" style="line-height:1.9">
    ${L('1. 打印机连上公司 WiFi（打印机面板上的 WiFi 设置，或用 WPS 按钮）。<br>2. 手机连同一个 WiFi。<br>3. 安卓手机：“设置 → 连接的设备 → 打印”，打开“默认打印服务”（或安装 Mopria Print Service / 打印机品牌插件，如 HP、Canon、Epson）。<br>4. 回到这里点“打印测试页”，在弹出的页面顶部选您的打印机。','1. Connect the printer to the office WiFi (printer panel WiFi setup, or the WPS button).<br>2. Connect the phone to the same WiFi.<br>3. Android: Settings → Connected devices → Printing → turn on “Default Print Service” (or install Mopria Print Service / the HP, Canon or Epson plugin).<br>4. Come back and tap “Print a test page”, then choose your printer at the top.')}</div></div>`};
async function prnScan(){const n=NX();if(!n)return;S.prn={busy:true,list:(S.prn||{}).list};render(false);try{const r=await n.findPrinters({timeout:6000});S.prn={list:(r&&r.printers)||[]}}catch(e){S.prn={list:[]};toast(String(e&&e.message||e))}render(false)}
function prnTest(){const co=(DB.get('settings','app')||{}).co||{};window._pvH=`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${L('打印测试页','Test page')}</title><style>body{font-family:sans-serif;padding:30px}h1{font-size:22px}</style></head><body><h1>${esc(nm(co)||BRAND())}</h1><p>${L('打印机连接正常。','The printer works.')} / Printer test OK</p><p>${new Date().toLocaleString()}</p></body></html>`;pvPrint()}

/* ================= 首页 ================= */
function greet(){const h=new Date().getHours();return h<12?L('上午好','Good morning'):h<18?L('下午好','Good afternoon'):L('晚上好','Good evening')}
const bigCard=(bg,fg,icon,t,sub,fn)=>entryCard(bg,icon,t,sub,fn,fg);
const tile=(bg,icon,t,sub,fn)=>entryCard(bg,icon,t,sub,fn);
const statT=(cls,val,label,fn,cur)=>`<div class="stat ${cls}" onclick="${fn||''}"><div class="n" data-notr>${val}</div><div class="l">${label}</div></div>`;

const CH_ALL='C_all';
const meId=()=>S.me&&S.me.id;
function chList(){const me=meId();const l=DB.all('chat').filter(c=>!c.mem||c.mem.includes(me));if(!l.some(c=>c.id===CH_ALL))l.unshift({id:CH_ALL,type:'all',mem:null,t:0});return l}
function chGet(id){return id===CH_ALL?(DB.get('chat',CH_ALL)||{id:CH_ALL,type:'all',mem:null,t:0}):DB.get('chat',id)}
function chName(c){if(!c)return '';if(c.type==='all')return (nm((DB.get('settings','app')||{}).co)||L('全公司','Company'))+L(' · 全员群',' · everyone');
  if(c.type==='dm'){const o=(c.mem||[]).find(x=>x!==meId())||meId();return userIdentity(DB.get('users',o)||(S.me?.id===o?S.me:{name:userName(o)}))}return nm(c.n)||L('群聊','Group')}
function chMsgs(id){return DB.all('msg').filter(m=>m.ch===id).sort((a,b)=>a.t-b.t)}
const chRead=()=>LS.get('rd_'+meId(),{});
function chUnreadOf(id){const r=chRead()[id]||0;return DB.all('msg').filter(m=>m.ch===id&&m.by!==meId()&&m.t>r&&!m.rc).length}
function chatUnread(){if(!S.me)return 0;return chList().reduce((a,c)=>a+chUnreadOf(c.id),0)}
function chMarkRead(id){const r=chRead();const last=chMsgs(id).slice(-1)[0];r[id]=Math.max(r[id]||0,last?last.t:Date.now());LS.set('rd_'+meId(),r);if(document.visibilityState==='visible'&&S.view==='chat_room'){const rid='rd_'+meId()+'_'+id,old=DB.get('read',rid);if(last&&(!old||old.lastT<last.t))DB.put('read',{id:rid,ch:id,userId:meId(),lastT:last.t,readAt:Date.now()},{quiet:true})}updateUnreadBadge()}
function chMemNames(c){return c.mem?c.mem.map(u=>userName(u)).join('、'):L('全体同事','Everyone')}
const avatar=(uid,sz=36)=>{const u=DB.get('users',uid)||(S.me?.id===uid?S.me:{}),profile=DB.get('profile',uid)||{},n=userDisplayName(u)||'?';return `<div class="av" style="width:${sz}px;height:${sz}px;font-size:${Math.round(sz*.4)}px;flex:none;overflow:hidden;background:${ROLE_COLOR[u.role]||'#F2B900'};color:#fff">${profile.photo?`<img src="${esc(profile.photo)}" style="width:100%;height:100%;object-fit:cover" alt="${esc(n)}">`:esc(profile.emoji||n.slice(0,1))}</div>`};
/* 翻译：按阅读者的语言显示译文（缓存，不重复请求） */
const CTRC=new Map(Object.entries(LS.get('ctr',{})));let _trSave=0;
/* 双语：每条消息都显示“原文 + 中文 / 英文”，读者手机若是第三种语言再加一行。发送时翻译一次并保存在消息里，所有人看到同一份译文 */
const gtxT=(text,tl)=>fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl='+encodeURIComponent(tl)+'&dt=t&q='+encodeURIComponent(text)).then(r=>r.json()).then(j=>({src:String(j[2]||'').toLowerCase().split('-')[0],out:(j[0]||[]).map(x=>x[0]).join('').trim()}));
const isZh=t=>/[\u4e00-\u9fff]/.test(t);
const messageTranslationJobs=new Map();
async function msgTr(text){const user=meId();if(window.languageTranslate){try{const result=await languageTranslate(text);if(result)return {...result,forUser:user}}catch(e){return {src:'',tr:{},error:String(e.message||e),forUser:user}}}const tr={};let src='';
  try{const e=await Promise.race([gtxT(text,'en'),new Promise((_,j)=>setTimeout(()=>j(Error('Translation timeout')),6000))]);if(meId()!==user)return {src:'',tr:{},forUser:user};src=e.src||(isZh(text)?'zh':'');if(src!=='en')tr.en=e.out;
    if(src!=='zh'){const z=await Promise.race([gtxT(text,'zh-CN'),new Promise((_,j)=>setTimeout(()=>j(Error('Translation timeout')),6000))]);tr.zh=z.out}}catch(e){return {src,tr,error:L('翻译暂未完成，请重试','Translation incomplete; retry'),forUser:user}}
  return {src,tr,forUser:user}}
function applyMessageTranslation(id,text,result){if(result.forUser&&result.forUser!==meId())return false;const m=DB.get('msg',id);if(!m||m.rc||m.voice||(m.text||S.localVoiceText?.[id]?.text)!==text)return false;if(!Object.keys(result.tr||{}).length)return false;
 if(m.by===meId())DB.put('msg',{...m,src:result.src,tr:result.tr});else{S.localVoiceText=S.localVoiceText||{};S.localVoiceText[id]={...(S.localVoiceText[id]||{}),src:result.src,tr:result.tr}}return true}
async function translateMessage(id,text){if(DB.get('msg',id)?.voice)return;const user=meId(),key=user+':'+id;if(messageTranslationJobs.has(key))return messageTranslationJobs.get(key);S.translationBusy=S.translationBusy||{};S.translationErrors=S.translationErrors||{};S.translationBusy[key]=true;delete S.translationErrors[key];
 const work=(async()=>{try{const result=await msgTr(text);if(meId()!==user)return;applyMessageTranslation(id,text,result);if(result.error)S.translationErrors[key]=result.error;return result}catch(e){if(meId()===user)S.translationErrors[key]=L('翻译未完成，请重试','Translation incomplete; retry')}finally{delete S.translationBusy[key];messageTranslationJobs.delete(key);if(meId()===user)chatPaint()}})();messageTranslationJobs.set(key,work);return work}
/* 某条消息在某种语言下的译文：先用消息里保存的，没有就在本机翻译（缓存） */
function trOf(m,lg){if(m.tr&&m.tr[lg])return m.tr[lg];const r=chTr(m.text,lg);return r}
function msgLangs(m){const src=m.src||(isZh(m.text)?'zh':'');const want=['zh','en'];if(S.lang&&!want.includes(S.lang))want.push(S.lang);return want.filter(l=>l!==src)}
function chTr(text,lang){if(!text)return null;const lg=lang||S.lang,key=meId()+'|'+lg+'|'+text;if(CTRC.has(key))return CTRC.get(key);CTRC.set(key,null);languageTranslate(text).then(r=>{if(!r){CTRC.delete(key);return}const value=r.tr?.[lg]||'';CTRC.set(key,value===text?'':value);chatPaint()}).catch(()=>CTRC.delete(key));return null}
V.chat=()=>{const l=chList().map(c=>({c,last:chMsgs(c.id).slice(-1)[0],n:chUnreadOf(c.id)})).sort((a,b)=>(b.c.id===CH_ALL)-(a.c.id===CH_ALL)||((b.last||{}).t||b.c.t||0)-((a.last||{}).t||a.c.t||0));
  const prev=m=>!m?L('还没有消息','No messages yet'):m.rc?L('撤回了一条消息','recalled a message'):(m.by===meId()?'':userName(m.by)+'：')+(m.voice?L('[语音]','[Voice]'):m.img?L('[图片]','[Photo]'):m.loc?L('[位置] ','[Location] ')+esc(m.loc.addr||''):m.file?L('[文件] ','[File] ')+esc(m.file.name):esc(m.text||''));
  const others=DB.all('users').filter(u=>u.id!==meId()&&u.active!==false);
  return `<div class="pad" style="padding-top:16px"><div class="row between"><div class="ptitle">${L('消息','Chat')}</div><div class="row gap6"><button class="pill w" onclick="grpSheet()">${ic('users',16)} ${L('发起群聊','New group')}</button></div></div>
   <div class="box" style="margin-top:12px;padding:4px 16px">${l.map(({c,last,n})=>`<div class="li" onclick="go('chat_room',{ch:'${c.id}'})">${c.type==='dm'?avatar((c.mem||[]).find(x=>x!==meId())||meId(),44):`<div class="av" style="width:44px;height:44px;flex:none;background:${c.type==='all'?'var(--green)':'var(--blue)'};color:#fff">${ic(c.type==='all'?'home':'users',20)}</div>`}
     <div style="flex:1;min-width:0"><div class="row between" style="gap:8px"><b class="sm one">${esc(chName(c))}</b><span class="xs muted" style="flex:none">${last?ftime(last.t):''}</span></div><div class="row between" style="gap:8px"><span class="xs muted one">${prev(last)}</span>${n?`<span class="badge b-red" style="flex:none">${n>99?'99+':n}</span>`:''}</div></div></div>`).join('')}</div>
   <div class="sec-h">${L('同事（点击私聊）','Colleagues (tap to message)')}</div>
   <div class="box" style="margin-top:0;padding:4px 16px">${DEPTS.map(d=>{const us=others.filter(u=>d.roles.includes(u.role));return us.length?`<div class="xs muted b" style="padding:10px 0 2px">${esc(deptName(d))}</div>`+us.map(u=>`<div class="li" onclick="openDm('${u.id}')">${avatar(u.id,36)}<div style="flex:1;min-width:0">${personLine(u)}</div>${ic('chat',18)}</div>`).join(''):''}).join('')||`<div class="sm muted" style="padding:12px 0">${L('还没有同事账号','No colleagues yet')}</div>`}</div></div>`};
const gmap=(lat,lng)=>`https://www.google.com/maps?q=${(+lat).toFixed(6)},${(+lng).toFixed(6)}`;const gmapQ=q=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
const ftime=t=>{const d=new Date(t),n=new Date();return d.toDateString()===n.toDateString()?pad2(d.getHours())+':'+pad2(d.getMinutes()):(d.getMonth()+1)+'/'+d.getDate()};
function openDm(uid){const id='D_'+[meId(),uid].sort().join('_');if(!DB.get('chat',id))DB.put('chat',{id,type:'dm',mem:[meId(),uid].sort(),t:Date.now()});go('chat_room',{ch:id})}
function grpSheet(id){const c=id?chGet(id):null;S.grp={id:id||null,n:c?{...(c.n||{zh:'',en:''})}:{zh:'',en:''},mem:c?[...c.mem]:[meId()]};const us=DB.all('users').filter(u=>u.active!==false);
  openSheet(`<div class="sh">${id?L('群设置','Group settings'):L('发起群聊','New group')}</div>
   <div class="row gap"><div class="fld" style="flex:1;min-width:0"><label>${L('群名称','Group name')}</label><input class="inp" style="background:var(--card)" value="${esc(S.grp.n.zh)}" data-zh2en="#grEn" placeholder="${L('如：销售部、库马西门店','e.g. Sales team')}" oninput="S.grp.n.zh=this.value"></div>
    <div class="fld" style="flex:1;min-width:0"><label>${L('英文名称','English name')}</label><input class="inp" id="grEn" data-auto="1" style="background:var(--card)" value="${esc(S.grp.n.en)}" placeholder="${L('自动生成，可修改','Auto-filled, editable')}" oninput="S.grp.n.en=this.value"></div></div>
   <div class="fld"><label>${L('成员','Members')} <span id="grN" class="muted">${S.grp.mem.length}</span></label><div class="chips wrap" style="margin-bottom:6px">${DEPTS.map(d=>`<span class="chip" onclick="us_dept('${d.id}')">+ ${esc(deptName(d))}</span>`).join('')}</div>
    <div class="box" style="padding:4px 14px;max-height:40vh;overflow:auto">${us.map(u=>`<label class="li" style="cursor:pointer">${avatar(u.id,32)}<span class="sm" style="flex:1">${esc(userDisplayName(u))} <span class="xs muted">${esc(userTitle(u))}</span></span><input type="checkbox" class="grc" value="${u.id}" ${S.grp.mem.includes(u.id)?'checked':''} ${u.id===meId()?'disabled':''} onchange="grpMem()" style="width:20px;height:20px;accent-color:#0B7A4B"></label>`).join('')}</div></div>
   <button class="bigbtn" style="width:100%;margin-top:14px" onclick="grpSave()">${id?L('保存','Save'):L('创建群聊','Create group')}</button>
   ${id?`<button class="bigbtn dark" style="width:100%;margin-top:10px" onclick="grpLeave('${id}')">${L('退出群聊','Leave group')}</button>`:''}`)}
function us_dept(d){const dd=DEPTS.find(x=>x.id===d);$$('.grc').forEach(c=>{const u=DB.get('users',c.value);if(u&&dd.roles.includes(u.role))c.checked=true});grpMem()}
function grpMem(){S.grp.mem=[meId(),...$$('.grc').filter(c=>c.checked&&c.value!==meId()).map(c=>c.value)];$('#grN').textContent=S.grp.mem.length}
async function grpSave(){const g=S.grp;if(g.mem.length<2)return toast(L('至少选择 1 位同事','Choose at least one colleague'));if(!g.n.zh.trim()&&!g.n.en.trim())g.n={zh:g.mem.slice(0,3).map(u=>userName(u)).join('、'),en:''};await fillEn(g.n);
  const old=g.id&&chGet(g.id);const d=DB.put('chat',{...(old||{}),id:g.id||undefined,type:'grp',n:g.n,mem:g.mem,owner:(old&&old.owner)||meId(),t:(old&&old.t)||Date.now()});closeSheet(true);if(g.id)render(false);else go('chat_room',{ch:d.id})}
function grpLeave(id){const c=chGet(id);confirmSheet(L('退出群聊？','Leave this group?'),esc(chName(c)),L('退出','Leave'),()=>{DB.put('chat',{...c,mem:c.mem.filter(x=>x!==meId())});closeSheet(true);tab('chat')})}
/* 聊天窗口 */
const EMO='😀 😂 🤣 😊 😍 😘 😎 🤔 😅 😭 😡 👍 👎 👏 🙏 💪 🤝 👌 ✌️ 🎉 🔥 ❤️ 💯 ✅ ❌ ⚠️ 📦 🚚 💰 📈 📉 ⏰ ☎️ 📍 🛵 📱 🔧 🏠 ☕ 🌙'.split(' ');
V.chat_room=()=>{const c=chGet(S.params.ch);if(!c)return hdr(L('消息','Chat'))+emptyBox('chat',L('会话不存在','Chat not found'));chMarkRead(c.id);S.chId=c.id;warmMessageSpeech();
  const info=`<button class="icbtn chat-more-button" onclick="chatRoomActions('${esc(c.id)}')" aria-label="${L('聊天设置','Chat options')}">${ic('ellipsis',24)}</button>`;
  return hdr(`${esc(chName(c))}${c.mem&&c.type==='grp'?` <span class="xs muted">(${c.mem.length})</span>`:''}`,info)+`<div class="pad chat-messages-pad"><div id="msgs">${chatMsgsHTML(c)}</div></div>
   <div class="bbar chatbar" style="flex-direction:column;align-items:stretch;gap:8px;padding-top:8px">
    <div id="cReply" style="display:${S.cReply?'flex':'none'}" class="row between xs muted"><span class="one">${S.cReply?L('回复 ','Reply to ')+esc(userName(S.cReply.by))+'：'+esc(S.cReply.text||L('[图片]','[Photo]')):''}</span><a onclick="S.cReply=null;$('#cReply').style.display='none'">✕</a></div>
    <div id="cEmo" style="display:none;flex-wrap:wrap;gap:4px;max-height:150px;overflow:auto">${EMO.map(e=>`<span style="font-size:24px;padding:4px;cursor:pointer" onclick="chIns('${e}')">${e}</span>`).join('')}</div>
    <div class="row" style="gap:6px;align-items:flex-end">
     <button class="icbtn" id="cMic" style="flex:none;width:42px;height:42px" onclick="vMode(!S.cVoice)" aria-label="${S.cVoice?L('键盘','Keyboard'):L('语音','Voice')}">${ic(S.cVoice?'keyboard':'volume-2',26)}</button>
     <div id="cTxtRow" style="display:${S.cVoice?'none':'flex'};flex:1;min-width:0"><input id="cIn" type="text" class="inp" autocomplete="off" style="flex:1;min-width:0;height:40px;padding:0 8px;font-size:16px;line-height:40px;text-align:center;box-sizing:border-box;background:var(--card)" placeholder="${L('输入消息','Message')}" value="${esc(S.cDraft||'')}" oninput="S.cDraft=this.value;chAt(this);chBtns()"></div>
     <button id="cVoiceBtn" class="inp" style="display:${S.cVoice?'flex':'none'};flex:1;min-width:0;height:42px;padding:0 12px;align-items:center;justify-content:center;text-align:center;line-height:normal;font-weight:800;background:var(--card);touch-action:none;user-select:none;-webkit-user-select:none" onpointerdown="vStart(event)" onpointermove="vMove(event)" onpointerup="vStop(false)" onpointercancel="vStop(true)" onlostpointercapture="if(VREC)vStop(true)" oncontextmenu="return false">${L('按住说话','Hold to talk')}</button>
     <button class="icbtn" aria-label="${L('表情','Emoji')}" style="flex:none;width:42px;height:42px" onclick="const e=$('#cEmo');e.style.display=e.style.display==='none'?'flex':'none'">${ic('smile',26)}</button>
     <button class="icbtn" id="cPlus" aria-label="${L('附件','Attachments')}" style="flex:none;width:42px;height:42px;display:${(S.cDraft||'').trim()&&!S.cVoice?'none':'flex'}" onclick="chMore()">${ic('circle-plus',26)}</button>
     <button class="icbtn" id="cSend" style="flex:none;width:42px;height:42px;background:var(--green);color:#fff;display:${(S.cDraft||'').trim()&&!S.cVoice?'flex':'none'}" onclick="chSend()">${L('发送','Send')}</button></div></div>`};
let chatMessagePress=null;
function chatMessageHold(id,event){if(event.button&&event.button!==0)return;chatMessageEnd();chatMessagePress={x:event.clientX,y:event.clientY,timer:setTimeout(()=>{chatMessagePress=null;msgMenu(id)},550)}}
function chatMessageMove(event){if(chatMessagePress&&Math.hypot(event.clientX-chatMessagePress.x,event.clientY-chatMessagePress.y)>10)chatMessageEnd()}
function chatMessageEnd(){if(chatMessagePress)clearTimeout(chatMessagePress.timer);chatMessagePress=null}
function chatRoomActions(id){const c=chGet(id);if(!c)return;openSheet(`<div class="sh">${esc(chName(c))}</div><div class="action-stack">${c.type==='grp'?`<button class="bigbtn ghost" onclick="closeSheet(true);grpSheet('${esc(c.id)}')">${L('群聊设置','Group settings')}</button>`:''}<button class="bigbtn ghost" onclick="languageSettings()">${L('文字翻译设置','Text translation')}</button>${id===CH_ALL?'':`<button class="bigbtn ghost" onclick="closeSheet(true);tab('chat');chatHide('${esc(id)}')">${L('隐藏此聊天','Hide this chat')}</button>`}</div>`)}
function chatVoiceWidth(duration){const seconds=Math.max(1,Math.min(60,Number(duration)||1));return Math.round(88+(seconds-1)*2.4)}
function chatMsgsHTML(c){const ms=chMsgs(c.id).slice(-300);let last=0;
  return ms.map(m=>{if(S.localVoiceText&&S.localVoiceText[m.id])m={...m,...S.localVoiceText[m.id]};if(m.voice)m={...m,text:'',tr:{},vt:false};const mine=m.by===meId();let h='';if(m.t-last>5*60e3)h+=`<div class="xs muted" style="text-align:center;margin:14px 0 6px">${fdate(m.t)}</div>`;last=m.t;
    if(m.rc)return h+`<div class="xs muted" style="text-align:center;margin:8px 0">${mine?L('你','You'):esc(userName(m.by))} ${L('撤回了一条消息','recalled a message')}</div>`;
    const trs=m.text?msgLangs(m).map(l=>[l,trOf(m,l)]).filter(x=>x[1]&&x[1]!==m.text):[];const body=(m.reply?`<div class="xs" style="opacity:.7;border-left:3px solid currentColor;padding-left:6px;margin-bottom:4px">${esc(userName(m.reply.by))}：${esc((m.reply.text||L('[图片]','[Photo]')).slice(0,40))}</div>`:'')+
      (m.img?`<img src="${esc(m.thumb||m.img)}" style="max-width:180px;max-height:220px;border-radius:12px;display:block" loading="lazy" onclick="event.stopPropagation();viewImg('${esc(m.img)}')">`:'')+
      (m.voice?`<button type="button" class="chat-audio-button ${mine?'outgoing':'incoming'} ${VPLAY===m.id?'playing':''}" aria-label="${L('播放或暂停原声','Play or pause recording')}" onclick="event.stopPropagation();vPlay('${m.id}')" ><b data-notr>${m.dur||1}″</b>${ic(VPLAY===m.id?'pause':'volume-2',20)}</button>`:'')+
      (m.file?`<button class="chat-file" onclick="event.stopPropagation();chatFileOpen('${esc(m.id)}')">${ic('doc',30)}<span><b>${esc(m.file.name)}</b><small>${fileSizeText(m.file.size)} · ${L('选择应用打开','Open with an app')}</small></span></button>`:'')+
      (m.loc?(()=>{const u=m.loc.url||(m.loc.lat!=null?gmap(m.loc.lat,m.loc.lng):gmapQ(m.loc.addr||''));return `<div onclick="event.stopPropagation();openExt('${esc(u)}')" style="cursor:pointer;min-width:200px"><b>${ic('pin',14)} ${L('位置','Location')}</b><div class="xs" style="margin-top:2px">${esc(m.loc.addr||(m.loc.lat.toFixed(5)+', '+m.loc.lng.toFixed(5)))}</div>${m.loc.acc?`<div class="xs muted">${L('定位精度约','Accuracy about')} ±${Math.round(m.loc.acc)}m</div>`:''}
       <div class="xs" style="margin-top:6px;text-decoration:underline;word-break:break-all;opacity:.9">${esc(u)}</div><div class="xs b" style="margin-top:4px">${L('点击用谷歌地图打开','Tap to open in Google Maps')}</div></div>`})():'')+
      (m.text?`<div style="white-space:pre-wrap;word-break:break-word">${esc(m.text).replace(/@(\S+)/g,'<b>@$1</b>')}</div>`:'')+
      trs.map(([l,t])=>`<div style="margin-top:6px;padding-top:6px;border-top:1px dashed ${mine?'rgba(255,255,255,.45)':'var(--line)'};font-size:14px;opacity:.92;white-space:pre-wrap;word-break:break-word"><span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:5px;margin-right:5px;background:${mine?'rgba(255,255,255,.22)':'var(--soft)'}" data-notr>${l==='zh'?'中':l==='en'?'EN':esc(l.toUpperCase())}</span>${esc(t)} <button class="pill speech-read" data-read-id="${esc(m.id)}" data-read-lang="${esc(l)}" aria-pressed="${speechReading(m.id,l)}" style="padding:2px 8px" onclick="event.stopPropagation();msgSpeak('${m.id}','${l}')">${speechButtonContent(m.id,l)}</button></div>`).join('')+(m.text&&S.translationBusy?.[meId()+':'+m.id]?`<div class="voice-status">${L('正在翻译…','Translating…')}</div>`:m.text&&S.translationErrors?.[meId()+':'+m.id]?`<div class="voice-status">${L('翻译未完成，原文已保留','Translation incomplete; original retained')}</div><div class="voice-actions"><button class="pill" onclick="event.stopPropagation();msgRetranslate('${m.id}')">${L('重试翻译','Retry translation')}</button></div>`:'');
    return h+`<div class="row chat-message ${mine?'is-mine':''}">${avatar(m.by,40)}<div class="chat-message-content">${mine||c.type==='dm'?'':`<div class="xs muted" style="margin:0 0 2px 4px">${esc(userIdentity(DB.get('users',m.by)||{name:userName(m.by)}))}</div>`}
      <div class="chat-bubble${m.voice?' chat-voice-bubble':''}" ${m.voice?`style="width:${chatVoiceWidth(m.dur)}px"`:''} role="button" tabindex="0" aria-label="${L('长按打开消息菜单','Hold for message options')}" onpointerdown="chatMessageHold('${m.id}',event)" onpointermove="chatMessageMove(event)" onpointerup="chatMessageEnd()" onpointercancel="chatMessageEnd()" oncontextmenu="event.preventDefault();chatMessageEnd();msgMenu('${m.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();msgMenu('${m.id}')}">${body}</div>${readReceiptHTML(m,c)}</div></div>`}).join('')||`<div class="sm muted" style="text-align:center;margin-top:40px">${L('说点什么吧','Say hello')}</div>`}
/* Follow the latest messages on entry, but preserve deliberate history reading. */
let chatViewportBinding=null;
function chatBindViewport(opening=false){const previous=chatViewportBinding;previous?.dispose();chatViewportBinding=null;if(S.view!=='chat_room'||!S.me)return;const sc=$('#screen'),box=$('#msgs');if(!sc||!box)return;const key=meId()+'|'+S.chId,state={key,sc,box,followTail:!!opening||!previous||previous.key!==key||previous.followTail};
 const active=()=>chatViewportBinding===state&&S.view==='chat_room'&&meId()+'|'+S.chId===key;
 const align=()=>{if(active()&&state.followTail)sc.scrollTop=sc.scrollHeight};
 const resize=()=>{align();requestAnimationFrame(align)};
 const scroll=()=>{if(active())state.followTail=sc.scrollHeight-sc.scrollTop-sc.clientHeight<80};
 sc.addEventListener('scroll',scroll,{passive:true});box.addEventListener('load',resize,true);
 const observer=window.ResizeObserver?new ResizeObserver(resize):null;observer?.observe(box);observer?.observe(sc);
 state.dispose=()=>{observer?.disconnect();sc.removeEventListener('scroll',scroll);box.removeEventListener('load',resize,true)};
 state.align=resize;chatViewportBinding=state;if(state.followTail)resize();
}
function chatScrollLatest(){const state=chatViewportBinding;if(state&&state.key===meId()+'|'+S.chId){state.followTail=true;state.align()}else if(S.view==='chat_room'){const sc=$('#screen');if(sc)sc.scrollTop=sc.scrollHeight}}
function chatPaint(){if(S.view!=='chat_room')return;const box=$('#msgs'),sc=$('#screen');if(!box)return;const c=chGet(S.chId);if(!c)return;
  const atBottom=chatViewportBinding?.key===meId()+'|'+c.id?chatViewportBinding.followTail:sc.scrollHeight-sc.scrollTop-sc.clientHeight<120;const html=chatMsgsHTML(c);if(box._chatHTML!==html){box.innerHTML=html;box._chatHTML=html;decorateActions()}chMarkRead(c.id);updateUnreadBadge();if(atBottom)chatScrollLatest()}
function chBtns(){const has=!!(($('#cIn')||{}).value||'').trim();const p=$('#cPlus'),s=$('#cSend');if(p)p.style.display=has?'none':'flex';if(s)s.style.display=has?'flex':'none'}
function chIns(t){const i=$('#cIn');const p=i.selectionStart||i.value.length;i.value=i.value.slice(0,p)+t+i.value.slice(p);S.cDraft=i.value;chBtns();i.focus()}
function chAt(i){const c=chGet(S.chId);if(!c||c.type==='dm'||!i.value.endsWith('@'))return;const us=(c.mem||DB.all('users').map(u=>u.id)).filter(u=>u!==meId());
  openSheet(`<div class="sh">${L('选择要提醒的人','Mention someone')}</div><div class="box" style="padding:4px 14px">${(c.mem?'':`<div class="li" onclick="chAtPick('all')"><div class="av" style="width:32px;height:32px;background:var(--green);color:#fff">@</div><span class="b sm">${L('所有人','Everyone')}</span></div>`)+us.map(u=>`<div class="li" onclick="chAtPick('${u}')">${avatar(u,32)}<span class="sm">${esc(userName(u))}</span></div>`).join('')}</div>`)}
function chAtPick(u){closeSheet(true);const i=$('#cIn');i.value=i.value+(u==='all'?L('所有人','all'):userName(u))+' ';S.cDraft=i.value;S.cAt=[...(S.cAt||[]),u];i.focus()}
function chPost(o,ch=S.chId){const c=chGet(ch);if(!c)return;if(c.id===CH_ALL&&!DB.get('chat',CH_ALL))DB.put('chat',{id:CH_ALL,type:'all',mem:null,t:Date.now()});
  DB.put('msg',{ch:c.id,mem:c.mem||null,t:Date.now(),lg:S.lang,...o});DB.put('chat',{...(DB.get('chat',c.id)||c),lt:Date.now()},{quiet:true});
  S.cReply=null;const r=$('#cReply');if(r)r.style.display='none';chatPaint();if(S.view==='chat_room'&&S.chId===c.id)chatScrollLatest()}
function chSend(){const i=$('#cIn');const t=(i.value||'').trim();if(!t)return;const rp=S.cReply?{id:S.cReply.id,by:S.cReply.by,text:(S.cReply.text||'').slice(0,80)}:null;
  const id=uid('ms');chPost({id,text:t,reply:rp,at:S.cAt||[]});i.value='';S.cDraft='';S.cAt=[];i.style.height='42px';chBtns();i.focus();
  translateMessage(id,t)}
function chMore(){openSheet(`<div class="sh">${L('发送','Send')}</div><div class="wtiles" style="margin-top:12px">
   <div class="wtile" style="background:var(--blue)" onclick="closeSheet(true);pickImage2(1280,(u,t)=>chPost({img:u,thumb:t}),false)"><div class="wti">${ic('image')}</div><div class="b">${L('相册图片','Photo')}</div></div>
   <div class="wtile" style="background:var(--green)" onclick="closeSheet(true);pickImage2(1280,(u,t)=>chPost({img:u,thumb:t}),true)"><div class="wti">${ic('camera')}</div><div class="b">${L('拍照','Camera')}</div></div>
   <div class="wtile" style="background:var(--orange)" onclick="closeSheet(true);chLoc()"><div class="wti">${ic('pin')}</div><div class="b">${L('发送位置','Location')}</div></div><div class="wtile" style="background:var(--purple)" onclick="closeSheet(true);chatFilePick()"><div class="wti">${ic('doc')}</div><div class="b">${L('发送文件','File')}</div></div></div>`)}
async function chLoc(){if(S.sendingLocation)return;S.sendingLocation=true;const user=meId(),ch=S.chId;toast(L('正在获取位置…','Getting location…'),false);try{const p=await getPos({exact:true,quick:true});if(meId()!==user)return;const addr=p.lat.toFixed(5)+', '+p.lng.toFixed(5);chPost({loc:{lat:p.lat,lng:p.lng,acc:p.acc,addr,url:gmap(p.lat,p.lng)}},ch);toast(L('位置已发送','Location sent'),false)}catch(e){locHelp(e,true)}finally{S.sendingLocation=false}}
/* 定位不可用时：说明怎么打开定位，也可以手动输入地址（同样发送谷歌地图链接） */
function locHelp(err,manual){const e=typeof err==='string'?locErr('fail'):err||locErr('fail');const k=e.kind||'fail';const n=NX();
  const tips=n?(k==='off'?L('点下面“打开 GPS 开关”，在系统页面里打开“使用位置信息”，然后返回 App。','Tap “Turn on GPS” below, switch on “Use location”, then come back.')
      :k==='denied'?L('点下面“打开定位权限”，进入“权限 → 位置信息”，选“仅在使用中允许”，然后返回 App。','Tap “Allow location” below → Permissions → Location → “Allow only while using the app”, then come back.')
      :L('请到窗边或室外再试；或者先打开 GPS 开关。','Move near a window or outdoors and try again, or turn GPS on.'))
    :isNative()?L('您的安装包是旧版，请卸载后安装最新版（新版会自动申请定位、相机、麦克风权限）。','This is an old app build — please install the latest APK (it asks for location, camera and microphone automatically).')
    :k==='wechat'?L('请点右上角“…”，选“在浏览器打开”，用 Chrome 打开本网址再打卡。','Tap “…” at the top right → “Open in browser”, then use Chrome.')
    :k==='denied'?L('Chrome：点地址栏左边的图标 → 权限 → 位置 → 允许，然后刷新页面。<br>如果没有这个选项：Chrome 右上角“⋮ → 设置 → 网站设置 → 位置”，把本网站改为“允许”。','Chrome: tap the icon left of the address → Permissions → Location → Allow, then reload.<br>Or Chrome ⋮ → Settings → Site settings → Location → allow this site.')
    :L('请打开手机顶部的“位置信息 / GPS”开关，到窗边或室外再试。','Switch on Location / GPS in the quick settings and try again near a window or outdoors.');
  openSheet(`<div class="sh">${L('定位没有成功','Location unavailable')}</div><div class="note-r" style="margin-top:8px">${esc(e.message)}</div>
  <div class="sm" style="margin-top:10px;line-height:1.8">${tips}</div>
  ${n?`<div class="row gap" style="margin-top:12px"><button class="bigbtn ghost" style="flex:1;height:48px" onclick="NX().openLocationSettings()">${ic('pin',16)} ${L('打开 GPS 开关','Turn on GPS')}</button><button class="bigbtn ghost" style="flex:1;height:48px" onclick="NX().openAppSettings()">${ic('cog',16)} ${L('打开定位权限','Allow location')}</button></div>`:''}
  <button class="bigbtn" style="width:100%;margin-top:14px" onclick="closeSheet(true);${manual?'chLoc()':'attRetry()'}">${ic('pin',18)} ${L('已打开，重新定位','Try again')}</button>
  ${manual?'':`<button class="bigbtn ghost" style="width:100%;margin-top:10px;height:48px" onclick="closeSheet(true);attGo(S.attLast||'in',true)">${L('暂时用网络大致位置打卡（会标记）','Use approximate network location (flagged)')}</button>`}
  ${manual?`<div class="fld"><label>${L('或手动输入地址（发送谷歌地图链接）','Or type an address (sends a Google Maps link)')}</label><input class="inp" id="locA" style="background:var(--card)" placeholder="${L('如：Adum, Kumasi','e.g. Adum, Kumasi')}"></div><button class="bigbtn ghost" style="width:100%;margin-top:10px" onclick="const a=$('#locA').value.trim();if(a.length<2)return toast(L('请输入地址','Enter an address'));closeSheet(true);chPost({loc:{addr:a,url:gmapQ(a)}})">${L('发送这个地址','Send this address')}</button>`:''}`)}
function msgMenu(id){const m=DB.get('msg',id);if(!m||m.rc)return;const mine=m.by===meId();const canRc=mine&&Date.now()-m.t<120e3;
  openSheet(`<div class="box" style="padding:4px 16px;margin-top:6px">
   <div class="li" onclick="S.cReply=DB.get('msg','${id}');closeSheet(true);render(false);setTimeout(()=>$('#cIn')&&$('#cIn').focus(),50)">${ic('reply',18)} <span class="sm b">${L('回复','Reply')}</span></div>
   ${m.voice?`<div class="box"><div class="xs muted">${L('系统播放器（兼容苹果网页）','System player (iPhone web compatible)')}</div><audio controls playsinline preload="metadata" src="${esc(m.voice)}" style="width:100%"></audio></div>`:''}
   ${m.text&&!m.voice?`<div class="li" onclick="msgRetranslate('${id}')">${ic('translate',18)} ${L('重新翻译','Retry translation')}</div><div class="li" onclick="msgSpeak('${id}','original')">${ic('play',18)} ${L('朗读原文','Read original')}</div>${msgLangs(m).filter(l=>trOf(m,l)&&trOf(m,l)!==m.text).map(l=>`<div class="li" onclick="msgSpeak('${id}','${l}')">${ic('play',18)} ${L('朗读译文','Read translation')} · ${esc(l.toUpperCase())}</div>`).join('')}`:''}
   ${m.text&&!m.voice?`<div class="li" onclick="copyText(DB.get('msg','${id}').text);closeSheet(true)">${ic('copy',18)} <span class="sm b">${L('复制','Copy')}</span></div>`:''}
   ${m.loc?`<div class="li" onclick="const l=DB.get('msg','${id}').loc;copyText(l.url||(l.lat!=null?gmap(l.lat,l.lng):gmapQ(l.addr||'')));closeSheet(true)">${ic('link',18)} <span class="sm b">${L('复制谷歌地图链接','Copy Google Maps link')}</span></div>`:''}
   ${canRc?`<div class="li" onclick="DB.put('msg',{...DB.get('msg','${id}'),rc:true,text:'',img:'',thumb:'',loc:null,voice:'',tr:null});closeSheet(true);chatPaint()">${ic('ret',18)} <span class="sm b red">${L('撤回（2 分钟内）','Recall (within 2 min)')}</span></div>`:''}</div>`)}
function viewImg(u){openSheet(`<img src="${esc(u)}" style="width:100%;border-radius:14px;margin-top:8px">`)}
/* 定位：浏览器定位 + 反查地址（OpenStreetMap） */
function locErr(kind){const m={denied:L('定位权限没有打开','Location permission is off'),off:L('手机的“位置信息 / GPS”开关是关着的','Phone Location / GPS is switched off'),wechat:L('微信 / 应用内浏览器不支持定位','In-app browsers (WeChat etc.) cannot use location'),fail:L('暂时没有定到位置（室内信号弱）','Could not get a GPS fix (weak signal indoors)')};const e=new Error(m[kind]||m.fail);e.kind=kind;return e}
async function ipPos(){const tryJ=async(u,f)=>{const r=await Promise.race([fetch(u),new Promise((_,j)=>setTimeout(()=>j(0),6000))]);const j=await r.json();return f(j)};
  for(const [u,f] of [['https://ipwho.is/',j=>j&&j.success!==false&&j.latitude?{lat:+j.latitude,lng:+j.longitude,city:j.city}:null],['https://ipapi.co/json/',j=>j&&j.latitude?{lat:+j.latitude,lng:+j.longitude,city:j.city}:null]]){try{const p=await tryJ(u,f);if(p)return {lat:p.lat,lng:p.lng,acc:5000,approx:true}}catch(e){}}return null}
async function getPos(opt={}){const n=NX();let kind='fail';S.locKind='';
  if(n){try{await nativePerms(['location'])}catch(e){}
    try{const r=await n.getLocation({timeout:opt.quick?6000:20000,quick:!!opt.quick});if(r&&r.lat!=null)return {lat:r.lat,lng:r.lng,acc:Math.round(r.acc||0)}}catch(e){const c=String(e&&(e.code||e.message)||'');kind=/OFF/i.test(c)?'off':/DENIED|PERM/i.test(c)?'denied':'fail'}}
  else if(/MicroMessenger|FBAN|FBAV|Instagram/i.test(navigator.userAgent))kind='wechat';
  if(navigator.geolocation&&(!n||kind==='fail')){const g=o=>new Promise((res,rej)=>navigator.geolocation.getCurrentPosition(p=>res({lat:p.coords.latitude,lng:p.coords.longitude,acc:Math.round(p.coords.accuracy||0)}),rej,o));
    try{return await g({enableHighAccuracy:!opt.quick,timeout:opt.quick?6000:12000,maximumAge:opt.quick?30000:0})}catch(e){if(e&&e.code===1&&kind!=='wechat')kind='denied'}
    if(!opt.quick&&kind!=='denied')try{return await g({enableHighAccuracy:false,timeout:15000,maximumAge:600000})}catch(e){}}
  S.locKind=kind;if(opt.exact)throw locErr(kind);
  const ip=await ipPos();if(ip){ip.kind=kind;return ip}
  throw locErr(kind)}
async function revGeo(lat,lng){try{const r=await Promise.race([fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=17&accept-language=${S.lang==='zh'?'zh-CN,en':S.lang}&lat=${lat}&lon=${lng}`),new Promise((_,j)=>setTimeout(()=>j(0),6000))]);const j=await r.json();return j.display_name||''}catch(e){return ''}}

/* ===== 语音消息：按住说话、上滑取消（最长 60 秒）。仅发送和播放原声，不转写或翻译 ===== */
let VREC=null,VAUD=null,VPLAY=null;
const vMime=()=>{if(!window.MediaRecorder)return '';for(const m of ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus','audio/ogg'])if(MediaRecorder.isTypeSupported(m))return m;return ''};
const srLang=()=>LS.get('speechInputLanguage','')||({zh:'zh-CN',en:'en-GH',fr:'fr-FR',ar:'ar-EG',pt:'pt-PT',sw:'sw-KE',am:'am-ET',ha:'ha-NG',yo:'yo-NG',ig:'ig-NG',zu:'zu-ZA',af:'af-ZA'})[S.lang]||S.lang||'zh-CN';
async function voiceCaps(){if(!isNative()||!NX())return {};try{return await NX().voiceCapabilities()}catch(e){return {}}}
function voiceRecordingUI(r){const composer=$('#voiceComposeRecord');if(composer)composer.textContent=r?L('结束并核对','Finish & review'):L('开始录音','Start recording');const b=$('#cVoiceTap');if(b)b.textContent=r?.tap?L('结束发送','Stop & send'):L('点击录音','Tap to record');const h=$('#cVoiceBtn');if(h)h.textContent=r?L('正在录音…','Recording…'):L('按住说话','Hold to talk')}
function vTap(ev){if(VREC)return vStop(false);return vStart(ev,{tap:true})}
async function vStart(ev,opt={}){ev.preventDefault();if(VREC)return;if(!opt.tap)try{(ev.currentTarget||ev.target).setPointerCapture(ev.pointerId)}catch(e){}
 const R={starting:true,t0:Date.now(),y0:ev.clientY||0,cancel:false,text:'',ch:S.chId,compose:!!opt.compose,tap:!!opt.tap,user:meId()};VREC=R;
 try{await nativePerms(['microphone']);const caps=await voiceCaps();R.native=!!caps.record;
  if(R.released||meId()!==R.user){if(VREC===R)VREC=null;toast(L('麦克风已准备，请再次按住说话','Microphone ready; hold to talk again'),false);return}
  // Recording owns the microphone. A failing system recognizer must never silence or block the original audio.
  if(R.native){R.live=false;await NX().startVoice({lang:srLang(),transcribe:false})}
  else{const mime=vMime();if(!mime||!navigator.mediaDevices?.getUserMedia)throw Error(L('当前浏览器不支持录音，请使用新版APP或Chrome','Recording unavailable; use the app or Chrome'));
   R.st=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});R.mime=mime;R.chunks=[];R.mr=new MediaRecorder(R.st,{mimeType:mime,audioBitsPerSecond:64000});R.mr.ondataavailable=e=>{if(e.data?.size)R.chunks.push(e.data)};R.mr.start(250)}
  R.t0=Date.now();R.starting=false;if(R.released||meId()!==R.user){await vStop(true);return}
  const ov=document.createElement('div');ov.id='vOv';ov.style.cssText='position:fixed;left:50%;top:35%;transform:translate(-50%,-50%);z-index:90;pointer-events:none;background:rgba(0,0,0,.78);color:#fff;border-radius:22px;padding:20px;text-align:center';ov.innerHTML=`🎙️<div id="vT">0″</div><div id="vH">${R.tap?L('点击“结束发送”完成录音','Tap Stop & send to finish'):L('松开发送，上滑取消','Release to send · slide up to cancel')}</div>`;document.body.appendChild(ov);voiceRecordingUI(R);
  R.tm=setInterval(()=>{const t=$('#vT');if(t)t.textContent=Math.floor((Date.now()-R.t0)/1000)+'″';if(Date.now()-R.t0>=60000)vStop(false)},250);
 }catch(e){R.st?.getTracks().forEach(t=>t.stop());if(R.native)try{await NX().stopVoice({cancel:true})}catch(_){}if(VREC===R)VREC=null;voiceRecordingUI(null);toast(L('录音未启动：','Recording did not start: ')+String(e.message||e));if(/permission|denied|权限/i.test(String(e)))micHelp()}}
function vMove(ev){if(!VREC)return;const up=(VREC.y0-(ev.clientY||0))>70;VREC.cancel=up;const o=$('#vOv'),h=$('#vH');if(o)o.style.background=up?'rgba(200,40,40,.85)':'rgba(0,0,0,.78)';if(h)h.textContent=up?L('松开取消','Release to cancel'):L('松开发送，上滑取消','Release to send · slide up to cancel')}
async function vStop(cancel){const R=VREC;if(!R)return;if(R.starting){R.released=true;R.cancel=true;return}R.released=true;VREC=null;clearInterval(R.tm);$('#vOv')?.remove();voiceRecordingUI(null);cancel=cancel||R.cancel;const dur=(Date.now()-R.t0)/1000;
  try{let blob;if(R.native){const result=await NX().stopVoice({cancel:!!cancel||dur<1});if(cancel||dur<1){if(!cancel)toast(L('录音太短，请说话至少1秒','Recording too short; speak for at least 1 second'));return;}blob=await (await fetch(result.data)).blob();R.text=result.text||R.text}
    else{await new Promise((resolve,reject)=>{R.mr.onstop=resolve;R.mr.onerror=reject;R.mr.stop()});R.st.getTracks().forEach(t=>t.stop());if(R.sr)R.sr.stop();if(cancel||dur<1){if(!cancel)toast(L('录音太短，请说话至少1秒','Recording too short; speak for at least 1 second'));return;}if(R.srDone)await Promise.race([R.srDone,new Promise(r=>setTimeout(r,1500))]);blob=new Blob(R.chunks,{type:R.mr.mimeType||R.mime})}
    if(!blob.size)throw new Error(L('录音为空，请重试','Empty recording; try again'));if(meId()!==R.user)return;const id=uid('ms');toast(L('正在发送语音…','Sending voice…'),false);const url=await upVoice(blob);if(meId()!==R.user)return;chPost({id,voice:url,dur:Math.min(60,Math.round(dur))},R.ch);
  }catch(e){toast(L('语音发送失败：','Voice send failed: ')+String(e.message||e))}finally{R.st?.getTracks().forEach(t=>t.stop());try{R.sr?.stop()}catch(e){}}}
// Decode browser recordings into PCM WAV before sharing. Native recordings are standard AAC/M4A.
async function portableVoice(blob){if(!/webm|ogg/.test(blob.type))return blob;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return blob;let ctx;try{ctx=new AC();const decoded=await ctx.decodeAudioData(await blob.arrayBuffer()),offline=new OfflineAudioContext(1,Math.ceil(decoded.duration*16000),16000),source=offline.createBufferSource();source.buffer=decoded;source.connect(offline.destination);source.start();const a=await offline.startRendering(),n=a.length,c=a.numberOfChannels,b=new ArrayBuffer(44+n*c*2),v=new DataView(b);const txt=(o,t)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i))};txt(0,'RIFF');v.setUint32(4,b.byteLength-8,true);txt(8,'WAVE');txt(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,c,true);v.setUint32(24,a.sampleRate,true);v.setUint32(28,a.sampleRate*c*2,true);v.setUint16(32,c*2,true);v.setUint16(34,16,true);txt(36,'data');v.setUint32(40,n*c*2,true);for(let i=0;i<n;i++)for(let j=0;j<c;j++){const x=Math.max(-1,Math.min(1,a.getChannelData(j)[i]));v.setInt16(44+(i*c+j)*2,x<0?x*32768:x*32767,true)}return new Blob([b],{type:'audio/wav'})}catch(e){return blob}finally{if(ctx)await ctx.close()}}
function speechTextReview(text,ch,user=meId()){if(meId()!==user)return;S.speechDraft={text:cleanVoiceTranscript(text),ch,user};openSheet(`<div class="sh">${L('核对文字后翻译','Review text before translation')}</div><div class="note-g">${L('先核对识别文字，再生成译文；确认后仅发送文字。','Review the transcript, generate the translation, then confirm to send text only.')}</div><textarea class="inp" id="spText" rows="4">${esc(S.speechDraft.text)}</textarea><button class="bigbtn" id="spTranslate" onclick="sendSpeechText()">${L('生成译文并核对','Translate & review')}</button>`)}
async function speechTranslate(){const ch=S.chId,user=meId();if(!ch)return toast(L('请先打开聊天，再使用语音输入','Open a chat before using dictation'));if(S.dictating)return;S.dictating=true;try{const caps=await voiceCaps();if(!isNative())return browserSpeechTranslate(ch);if(!caps.recognize)throw Error('UNAVAILABLE');await nativePerms(['microphone']);const r=await NX().recognizeSpeech({lang:srLang()});if(r.cancelled||meId()!==user)return;const text=cleanVoiceTranscript(r.text);if(!text)throw Error('NO_SPEECH');speechTextReview(text,ch,user)}catch(e){if(meId()!==user)return;speechTextReview('',ch,user);toast(L('系统语音输入不可用，请授权系统语音引擎，或用输入法麦克风填写文字后翻译。','System dictation unavailable. Authorize the system speech engine, or use keyboard dictation and translate.'))}finally{S.dictating=false}}
async function sendSpeechText(){const d=S.speechDraft,text=cleanVoiceTranscript($('#spText')?.value);if(!d||!text||d.user!==meId()||d.busy)return;d.busy=true;const button=$('#spTranslate');if(button)button.disabled=true;try{const result=await languageTranslate(text);if(S.speechDraft!==d||d.user!==meId())return;if(!result||result.error)throw Error(result?.error||'Translation unavailable');d.text=text;d.translation=result;openSheet(`<div class="sh">${L('核对原文与译文','Review original & translation')}</div><div class="note-g" style="white-space:pre-wrap">${esc(text)}</div>${Object.entries(result.tr||{}).map(([lang,t])=>`<div class="fld"><label>${esc(lang)}</label><div style="white-space:pre-wrap">${esc(t)}</div></div>`).join('')}<button class="bigbtn" onclick="confirmSpeechText()">${L('确认发送文字','Confirm & send text')}</button><button class="bigbtn ghost" onclick="speechTextReview(S.speechDraft.text,S.speechDraft.ch)">${L('返回修改','Edit text')}</button>`)}catch(e){if(S.speechDraft===d)toast(L('翻译未完成，未发送。请核对网络后重试。','Translation incomplete; nothing sent. Check the network and retry.'))}finally{d.busy=false;if(button)button.disabled=false}}
function confirmSpeechText(){const d=S.speechDraft;if(!d||d.user!==meId()||!d.text||!d.translation||d.busy)return;d.busy=true;chPost({id:uid('ms'),text:d.text,src:d.translation.src,tr:d.translation.tr,vt:true},d.ch);S.speechDraft=null;closeSheet(true)}
async function msgRetranslate(id){const m=DB.get('msg',id);const text=m?.text||S.localVoiceText?.[id]?.text;if(!text||m.rc||m.voice)return;toast(L('正在翻译…','Translating…'),false);const r=await translateMessage(id,text);if(r&&Object.keys(r.tr||{}).length)toast(L('翻译完成','Translation ready'),false);else toast(L('翻译未完成，原文已保留，可稍后重试','Translation incomplete; original retained for retry'))}
let MESSAGE_SPEECH=null,SPEECH_WARM=null,SPEECH_LISTENER=null;
function speechReading(id,lang){return !!(MESSAGE_SPEECH&&MESSAGE_SPEECH.id===id&&MESSAGE_SPEECH.lang===lang&&['loading','playing'].includes(MESSAGE_SPEECH.phase))}
function speechButtonContent(id,lang){const job=MESSAGE_SPEECH,same=job&&job.id===id&&job.lang===lang,active=speechReading(id,lang);return `${ic(active?'pause':'play',12)} ${active?L(job.phase==='loading'?'准备中':'暂停',job.phase==='loading'?'Preparing':'Pause'):same&&job.phase==='paused'?L('继续','Resume'):L('朗读','Listen')}`}
function speechPaint(){for(const b of $$('[data-read-id]')){const id=b.dataset.readId,lang=b.dataset.readLang;b.innerHTML=speechButtonContent(id,lang);b.setAttribute('aria-pressed',String(speechReading(id,lang)));b.classList.toggle('is-speaking',speechReading(id,lang))}}
function speechFeedback(){try{if(isNative()&&NX())NX().speechFeedback().catch(()=>{});else navigator.vibrate?.(12)}catch{}}
function speechClear(job){if(MESSAGE_SPEECH!==job)return;MESSAGE_SPEECH=null;speechPaint()}
async function warmMessageSpeech(){if(SPEECH_WARM)return SPEECH_WARM;SPEECH_WARM=(async()=>{const caps=await voiceCaps();if(caps.speechControls){if(!SPEECH_LISTENER)SPEECH_LISTENER=await NX().addListener('speechState',e=>{const job=MESSAGE_SPEECH;if(!job||job.key!==e.id)return;if(e.state==='playing'){job.phase='playing';speechPaint()}else if(e.state==='done'||e.state==='error'){speechClear(job);if(e.state==='error')toast(L('朗读失败，请重试','Speech failed; try again'))}});await NX().prepareSpeech({lang:'en-US'}).catch(()=>{})}else window.speechSynthesis?.getVoices();return caps})().catch(()=>{SPEECH_WARM=null;return {}});return SPEECH_WARM}
function stopMessageSpeech(){const job=MESSAGE_SPEECH;MESSAGE_SPEECH=null;if(job?.native)NX()?.stopSpeak({}).catch(()=>{});if(window.speechSynthesis)speechSynthesis.cancel();speechPaint()}
async function msgSpeak(id,lang){const m=DB.get('msg',id);if(!m||m.rc||m.voice)return;const text=lang==='original'?m.text:trOf(m,lang);if(!text)return toast(L('译文尚未生成，请稍后重试','Translation is not ready; try again'));speechFeedback();let job=MESSAGE_SPEECH;
 if(job?.id===id&&job.lang===lang&&['loading','playing'].includes(job.phase)){job.phase='paused';speechPaint();if(job.native){job.pausePending=NX().stopSpeak({}).then(result=>{if(MESSAGE_SPEECH===job)job.offset=result.offset||0}).catch(()=>{});await job.pausePending;job.pausePending=null}else if(job.utterance)speechSynthesis.pause();return}
 if(job?.id===id&&job.lang===lang&&job.phase==='paused'&&job.utterance){job.phase='playing';speechPaint();speechSynthesis.resume();return}
 if(job?.phase==='paused'&&job.pausePending){await job.pausePending;if(MESSAGE_SPEECH!==job)return}
 const offset=job?.id===id&&job.lang===lang&&job.phase==='paused'?job.offset||0:0;stopMessageSpeech();job={id,lang,key:uid('tts'),phase:'loading',offset,user:meId(),native:isNative()};MESSAGE_SPEECH=job;speechPaint();
 try{const caps=await warmMessageSpeech();if(MESSAGE_SPEECH!==job||job.phase==='paused'||meId()!==job.user)return;const tag={zh:'zh-CN',en:'en-US'}[lang==='original'?(m.src||m.lg||'zh'):lang]||(lang==='original'?m.src:lang);
 if(caps.speechControls){job.native=true;await NX().speak({text:text.slice(offset),lang:tag,rate:.8,natural:true,id:job.key,offset});return}
 if(isNative())throw Error(L('请覆盖安装新版APP，以启用朗读暂停和触感反馈','Install the updated app for speech controls and haptic feedback'));
 job.native=false;if(!window.speechSynthesis)throw Error(L('当前设备不支持朗读','Speech is unavailable on this device'));const u=new SpeechSynthesisUtterance(text);job.utterance=u;u.lang=tag;u.rate=.8;u.pitch=1;const voices=speechSynthesis.getVoices().filter(v=>v.lang.toLowerCase().split('-')[0]===tag.toLowerCase().split('-')[0]).sort((a,b)=>speechVoiceScore(b,tag)-speechVoiceScore(a,tag));if(voices.length)u.voice=voices[0];u.onstart=()=>{if(MESSAGE_SPEECH===job&&job.phase!=='paused'){job.phase='playing';speechPaint()}};u.onend=()=>speechClear(job);u.onerror=e=>{if(MESSAGE_SPEECH!==job)return;speechClear(job);if(!['canceled','interrupted'].includes(e.error))toast(L('朗读失败，请检查系统语音包','Speech failed; check system voice packs'))};speechSynthesis.speak(u)
 }catch(e){if(MESSAGE_SPEECH===job){speechClear(job);toast(String(e.message||e))}}}
function speechVoiceScore(v,tag){return (/natural|neural|premium|enhanced/i.test(v.name)?100:0)+(/google|microsoft/i.test(v.name)?20:0)+(v.lang.toLowerCase()===tag.toLowerCase()?10:0)+(v.localService?1:0)}

/* 上传语音：云端存到进销存自己的语音空间（bf-voice），同一段录音只存一份；本机模式直接存在消息里 */
async function upVoice(blob){blob=await portableVoice(blob);const toData=()=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(blob)});if(!DB.cloud)return toData();
  try{const u8=new Uint8Array(await blob.arrayBuffer());if(u8.length>2400000)return toData();const h=await sha1(u8);const type=blob.type||'audio/webm';const ext=type.includes('mp4')?'m4a':type.includes('ogg')?'ogg':type.includes('wav')?'wav':'webm';
    const name='a/'+h.slice(0,2)+'/'+h+'.'+ext;const BASE=CFG.supabaseUrl.replace(/\/$/,'');
    for(let a=0;a<3;a++){if(a)await new Promise(z=>setTimeout(z,[0,800,2000][a]));try{const r=await fetch(BASE+'/storage/v1/object/bf-voice/'+name,{method:'POST',headers:{apikey:CFG.supabaseAnonKey,Authorization:'Bearer '+CFG.supabaseAnonKey,'Content-Type':type==='audio/mp4'?'audio/mp4':type,'x-upsert':'false'},body:blob,signal:AbortSignal.timeout(15000)});
      const t=r.ok?'':await r.text().catch(()=>'');if(r.ok||/Duplicate|already exists/i.test(t))return BASE+'/storage/v1/object/public/bf-voice/'+name;if(r.status<500&&r.status!==429)break}catch(e){}}}catch(e){}
  return toData()}
async function vPlay(id){const m=DB.get('msg',id);if(!m?.voice)return;if(VAUD&&VPLAY===id){VAUD.pause();VAUD=null;VPLAY=null;chatPaint();return}if(VAUD)VAUD.pause();const a=new Audio();a.preload='auto';a.setAttribute('playsinline','');a.src=m.voice;VAUD=a;VPLAY=id;
  const reset=()=>{if(VAUD===a){VAUD=null;VPLAY=null;chatPaint()}};a.onended=reset;a.onerror=()=>{if(VAUD===a)toast(L('语音无法解码或下载，请检查网络；旧录音可让发送人用新版重发','Cannot decode/download audio; check network or resend old recordings with the updated app'));reset()};try{if(navigator.audioSession)navigator.audioSession.type='playback';noticeCtx?.resume()}catch(e){}const playing=a.play();chatPaint();try{await playing}catch(e){if(VAUD!==a)return;toast(L('播放失败：','Playback failed: ')+String(e.message||e));reset()}}
function vMode(on){S.cVoice=on;const t=$('#cTxtRow'),v=$('#cVoiceBtn'),mb=$('#cMic');if(t)t.style.display=on?'none':'flex';if(v)v.style.display=on?'flex':'none';if(mb){mb.innerHTML=ic(on?'keyboard':'volume-2',26);mb.setAttribute?.('aria-label',on?L('键盘','Keyboard'):L('语音','Voice'))}if(!on){const i=$('#cIn');i&&i.focus()}}

const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate())};
function camFallback(cb){const i=document.createElement('input');i.type='file';i.accept='image/*';i.capture='environment';i.onchange=()=>{const f=i.files[0];if(f)cb(f)};i.click()}
async function camShot(cb,back){const caps=await voiceCaps();if(caps.camera&&isNative()){try{await nativePerms(['camera']);const photo=await NX().capturePhoto();if(photo.cancelled){back&&back();return}await cb(await (await fetch(photo.data)).blob());return}catch(e){toast(String(e.message||e));back&&back();return}}if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return camFallback(cb);
  let st;try{await nativePerms(['camera']);st=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false})}catch(e){return camFallback(cb)}
  const ov=document.createElement('div');ov.id='camOv';ov.style.cssText='position:fixed;inset:0;z-index:95;background:#000;display:flex;flex-direction:column';
  ov.innerHTML=`<video id="camV" autoplay playsinline muted style="flex:1;width:100%;object-fit:cover;min-height:0"></video>
   <div style="display:flex;align-items:center;justify-content:space-around;padding:18px 0 calc(22px + env(safe-area-inset-bottom));background:#000">
    <button id="camX" style="color:#fff;font-size:15px;font-weight:700;width:80px">${L('取消','Cancel')}</button>
    <button id="camS" aria-label="shutter" style="width:74px;height:74px;border-radius:50%;background:#fff;border:5px solid #9a9a9a"></button>
    <button id="camF" style="color:#fff;font-size:15px;font-weight:700;width:80px">${L('翻转','Flip')}</button></div>`;
  document.body.appendChild(ov);const v=$('#camV');v.srcObject=st;let face='environment';
  const stop=()=>{st.getTracks().forEach(t=>t.stop());ov.remove()};
  $('#camX').onclick=()=>{stop();back&&back()};
  $('#camF').onclick=async()=>{face=face==='environment'?'user':'environment';st.getTracks().forEach(t=>t.stop());try{st=await navigator.mediaDevices.getUserMedia({video:{facingMode:face},audio:false});v.srcObject=st}catch(e){}};
  $('#camS').onclick=()=>{const w=v.videoWidth,h=v.videoHeight;if(!w)return;const cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d').drawImage(v,0,0,w,h);
    cv.toBlob(b=>{stop();if(b)cb(b)},'image/jpeg',.9)}}
function wmImg(f,max,lines){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);
  const x=c.getContext('2d');x.drawImage(im,0,0,c.width,c.height);if(lines.length){const fs=Math.max(14,Math.round(c.width/34)),lh=fs*1.35;const wrap=[];x.font=`600 ${fs}px sans-serif`;
    lines.forEach(t=>{let cur='';for(const ch of t){if(x.measureText(cur+ch).width>c.width-fs*2){wrap.push(cur);cur=ch}else cur+=ch}wrap.push(cur)});
    const h=wrap.length*lh+fs*1.2;x.fillStyle='rgba(0,0,0,.55)';x.fillRect(0,c.height-h,c.width,h);x.fillStyle='#fff';x.textBaseline='top';wrap.forEach((t,i)=>x.fillText(t,fs,c.height-h+fs*.6+i*lh));
    x.fillStyle='#F2B705';x.fillRect(0,c.height-h,Math.max(6,fs/3),h)}
  res(c.toDataURL('image/jpeg',.82))};im.onerror=()=>rej(new Error('Photo decode failed'));im.src=r.result};r.onerror=()=>rej(new Error('Photo read failed'));r.readAsDataURL(f)})}
function pvPrint(){const n=NX();if(n&&n.printHtml){n.printHtml({html:window._pvH,name:((window._pvH.match(/<title>(.*?)<\/title>/)||[])[1]||'document')}).catch(e=>toast(String(e&&e.message||e)));return}
  if(isNative())return toast(L('旧版安装包不支持打印，请安装最新版','This app build cannot print — install the latest APK'));
  const f=$('#pvF');try{if(f&&f.contentWindow&&f.contentWindow.print){f.contentWindow.focus();f.contentWindow.print();return}}catch(e){}
  const w=window.open('','_blank');if(w){w.document.write(window._pvH);w.document.close();setTimeout(()=>w.print(),400)}else downloadFile('document.html',window._pvH,'text/html;charset=utf-8')}

let _scan=null;
function _scanStop(){if(_scan){clearInterval(_scan.t);try{_scan.st&&_scan.st.getTracks().forEach(t=>t.stop())}catch(e){}_scan=null}}
async function openScan(title,onCode,cont){_scanStop();
  const demo=!DB.cloud?`<div class="xs muted" style="margin-top:12px">${L('没有实物条码？点下面的示例条码试试：','No barcode at hand? Try a sample:')}</div><div class="chips wrap" style="margin-top:6px">${DB.all('products').slice(0,6).map(p=>`<span class="chip sm" data-notr onclick="_scanHit('${p.bar}')">${p.bar}</span>`).join('')}</div>`:'';
  openSheet(`<div class="row between"><div class="sh">${title}</div><button class="icbtn" onclick="closeSheet()">${ic('x')}</button></div>
   <div class="scanv"><video id="scv" playsinline muted></video><div class="frame"></div><div class="laser"></div></div><div id="scMsg" class="sm muted" style="margin-top:8px;text-align:center">${L('正在打开相机…','Opening camera…')}</div>
   <div class="row gap" style="margin-top:10px"><input class="inp" id="scIn" inputmode="numeric" placeholder="${L('或手动输入条码 / 编码','Or type barcode / code')}" onkeydown="if(event.key==='Enter')_scanHit(this.value)"><button class="pill g" onclick="_scanHit($('#scIn').value)">${L('确定','OK')}</button></div><div id="scLog"></div>${demo}`);
  window._scanHit=c=>{c=String(c||'').trim();if(!c)return;const now=Date.now();if(_scan&&_scan.last===c&&now-_scan.lt<1500)return;if(_scan){_scan.last=c;_scan.lt=now}
    try{navigator.vibrate&&navigator.vibrate(60)}catch(e){}const ok=onCode(c);if(!cont&&ok!==false){closeSheet()}else{const i=$('#scIn');if(i)i.value=''}};
  _scan={last:'',lt:0};const msg=t=>{const m=$('#scMsg');if(m)m.textContent=t};
  if(!('BarcodeDetector' in window)||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){msg(L('此设备不支持相机扫码，请手动输入条码','Camera scanning not supported here — type the barcode'));return}
  try{const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});if(!_scan){st.getTracks().forEach(t=>t.stop());return}_scan.st=st;const v=$('#scv');v.srcObject=st;await v.play();
    let fm=['ean_13','ean_8','code_128','code_39','upc_a','qr_code'];try{const sup=await BarcodeDetector.getSupportedFormats();fm=fm.filter(f=>sup.includes(f))}catch(e){}
    const det=new BarcodeDetector({formats:fm});msg(L('将条码放入框内','Point the barcode at the frame'));
    _scan.t=setInterval(async()=>{if(!_scan||v.readyState<2)return;try{const r=await det.detect(v);if(r&&r[0])_scanHit(r[0].rawValue)}catch(e){}},250)}
  catch(e){msg(L('无法打开相机：请允许相机权限，或手动输入','Cannot open camera — allow permission or type the code'))}}
function steps(flow,cur,M){const i=flow.indexOf(cur);return `<div class="steps">${flow.map((s,k)=>`<div class="st ${k<=i?'ok':''}"><b>${k<i?'✓':k+1}</b>${L(M[s][0],M[s][1])}</div>`).join('')}</div>`}
V.msgs=()=>{const a=Alerts.list();return hdr(L('消息','Messages'),a.some(n=>!n.read)?`<button class="pill w" onclick="markRead();render(false)">${L('全部已读','Read all')}</button>`:'')+`<div class="pad">
  <div class="xs muted" style="margin:4px 2px 10px">${L('新订单、库存不足、待出库、物流动态会在这里提醒，可在“我的 → 消息提醒”中开关。','New orders, low stock, shipping tasks and logistics updates appear here. Turn them on or off in Me → Notifications.')}</div>
  <div class="box" style="margin-top:0;padding:4px 16px">${a.map(n=>`<div class="li" onclick="markRead('${n.id}');${n.go?`go('${n.go[0]}',${JSON.stringify(n.go[1]).replace(/"/g,"'")})`:'render(false)'}"><div class="qi" style="background:${n.c};color:#fff">${ic(n.ic||'bell',18)}</div><div style="flex:1;min-width:0"><div class="sm ${n.read?'':'b'}">${esc(L(n.zh,n.en))}</div><div class="xs muted">${ago(n.t)}</div></div>${n.read?'':'<span style="width:8px;height:8px;border-radius:50%;background:var(--red);flex:none"></span>'}</div>`).join('')||emptyBox('bell',L('暂无消息','No messages'))}</div></div>`};

/* ================= 我的 / 设置 ================= */
const meRow=(icon,t,sub,fn,right)=>`<div class="li" onclick="${fn||''}"><div class="qi">${ic(icon,18)}</div><div style="flex:1;min-width:0"><div class="b sm">${t}</div>${sub?`<div class="xs muted one">${sub}</div>`:''}</div>${right==null?ic('chev',16):right}</div>`;
V.me=()=>{const me=S.me;const pf=Alerts.prefs();const row=meRow;const P=plan();
  const tg=k=>sw(pf[k],`const p=Alerts.prefs();p.${k}=!p.${k};LS.set('prefs_'+S.me.id,p);render(false)`);const sess=LS.get(SK,{});
  return `<div class="pad" style="padding-top:16px"><div class="row between"><div class="ptitle">${L('我的','Me')}</div><div class="row" style="gap:6px">${ctryBtn()}${langBtn()}</div></div>
   <div class="box" style="display:flex;gap:14px;align-items:center"><button class="avatar-edit" onclick="avatarSheet()" aria-label="${L('修改头像','Change avatar')}">${avatar(me.id,64)}</button><div style="min-width:0;flex:1">${personLine(me,true)}<div class="xs muted" style="margin-top:4px">${L('默认门店','Default store')}: ${esc(whName(me.wh))}</div></div></div>
${can('mgmt')?`<div class="sec-h">${L('后台管理','Management')}</div><div class="box" style="margin-top:0;padding:4px 16px">
    ${row('users',L('账号与密码','Accounts & passwords'),L('各部门密码、新增账号、停用登录','Department passwords, new accounts, disable sign-in'),"go('m_users')")}
    ${row('wh',L('门店与 VIP','Stores & VIP'),(P.vip?L(`VIP · ${P.limit} 个门店名额`,`VIP · ${P.limit} store slots`):L('1 个门店（新增门店需开通码）','1 store (new stores need an activation code)'))+L(` · 已用 ${Math.min(allWh().length,P.limit)}`,` · ${Math.min(allWh().length,P.limit)} in use`),"go('m_stores')")}
    ${row('shield',L('权限设置','Permissions'),L('按职位勾选功能权限','Tick functions per position'),"go('perm')")}
    ${row('gear',L('更多后台功能','More management'),L('系统参数、备份、导入、日志','Parameters, backup, import, log'),"go('mgmt')")}</div>`:''}
   <div class="sec-h">${L('账号','Account')}</div><div class="box" style="margin-top:0;padding:4px 16px">
    ${row('user',L('个人资料','Profile'),esc(nmP(me.name)),'profileSheet()')}${row('lock',L('修改我的密码','Change my password'),L('初始密码 666666，可改成自己的','Starting password 666666 — change it to your own'),'pwdSheet()')}${row('wh',L('默认门店','Default store'),esc(whName(me.wh)),'whSheet()')}
    ${row('shield',L('自动登录（信任此设备）','Stay signed in on this device'),L('关闭后每次打开都需输入密码','Off: password needed every time'),'',sw(!!sess.trust,"const s=LS.get(SK,{});s.trust=!s.trust;LS.set(SK,s);render(false)"))}</div>
   <div class="sec-h">${L('国家 · 语言 · 货币','Country · language · currency')}</div><div class="box" style="margin-top:0;padding:4px 16px">
    ${row('pin',L('国家','Country'),`<span data-notr>${flagE(S.country)} ${esc(S.lang==='zh'?C().zh:C().en)}</span> · ${L('非洲 54 国可选','54 African countries')}`,'countrySheet()')}
    ${row('globe',L('语言','Language'),`<span data-notr>${esc(LN[S.lang]||S.lang)}</span> · ${L('自动匹配手机语言','follows your phone')}`,'langSheet()')}
    ${row('calc',L('结算货币','Settlement currency'),`<span data-notr>${esc(CUR())} ${baseIso()}</span> · ${L('只用本国货币结算','local currency only')}`,'curSheet()')}</div>
   <div class="sec-h">${L('消息提醒','Notifications')}</div><div class="box" style="margin-top:0;padding:4px 16px">
    ${row('check',L('待审核 / 已审核提醒','Check reminders'),'','',tg('check'))}${row('doc',L('新订单','New orders'),'','',tg('order'))}${can('stock')?row('alert',L('库存不足','Low stock'),'','',tg('low')):''}
    ${row('bell',L('消息列表','Message list'),Alerts.unread()?L(`${Alerts.unread()} 条未读`,`${Alerts.unread()} unread`):'',"go('msgs')")}</div>
   ${can('report')?`<div class="sec-h">${L('报表','Reports')}</div><div class="box" style="margin-top:0;padding:4px 16px">${row('chart',L('简易报表','Reports'),'',"go('report')")}</div>`:''}
   <div class="sec-h">${L('应用','App')}</div><div class="box" style="margin-top:0;padding:4px 16px">
    ${!isNative()&&!isStandalone()&&!WEB?row('home',L('安装到手机桌面','Install on home screen'),L('像应用一样从桌面打开','Open from your home screen like an app'),'pwaInstall()'):''}
    ${row('print',L('打印机','Printers'),L('WiFi 网络打印机，自动搜索','WiFi network printers — auto discovery'),"go('printers')")}
    ${row('shield',L('手机权限','Phone permissions'),L('定位 · 相机 · 麦克风','Location · camera · microphone'),'permSheet()')}
    ${!isNative()?row('download',L('下载安卓安装包','Download Android app'),L('支持应用内一键更新','APK with in-app updates'),'doApk()'):''}
    ${row('bell',L('未读提醒与后台推送','Unread alerts & background push'),'',"pushSettings()")}
    ${row('refresh',L('检查更新','Check for updates'),`<span data-notr>v${APP_VER} · build ${APP_BUILD}</span>`,'checkUpdate(true)',hasUpd()?'<span style="width:9px;height:9px;border-radius:50%;background:var(--red)"></span>':null)}</div>
   <button class="bigbtn ghost" style="width:100%;margin-top:18px;color:var(--red)" onclick="doLogout()">${ic('logout',18)} ${L('退出登录','Sign out')}</button>
   <div class="xs muted" style="text-align:center;margin-top:14px" data-notr>v${APP_VER} · build ${APP_BUILD}</div></div>`};
function langSheet(){const ls=langsOf(S.country);openSheet(`<div class="sh">${L('语言','Language')}</div><div class="xs muted">${L('英语、中文和所在国家的官方语言','English, Chinese and the official languages of your country')}</div><div style="margin-top:8px">${ls.map(l=>`<div class="li" onclick="closeSheet();setLang('${l}')"><b data-notr style="flex:1">${langFlag(l)} ${esc(LN[l]||l)}</b>${S.lang===l?ic('check'):''}</div>`).join('')}</div>`)}
function profileSheet(){openSheet(`<div class="sh">${L('个人资料','Profile')}</div><button class="pill" onclick="avatarSheet()">${L('修改头像：照片 / 表情 / 图案','Avatar: photo / emoji / icon')}</button><div class="fld"><label>${L('姓名','Name')}</label><input class="inp" id="pfN" value="${esc(nmP(S.me.name))}"></div><div class="fld"><label>${L('账号代码','Account code')}</label><input class="inp" value="${esc(S.me.code||'')}" disabled data-notr></div>
  <div class="xs muted" style="margin-top:8px">${L('部门和账号代码由总经理在后台管理','Department and account code are managed by the general manager')}</div><button class="bigbtn" style="width:100%;margin-top:16px" onclick="saveProfile({name:$('#pfN').value.trim()})">${L('保存','Save')}</button>`)}
function saveProfile(ch){if(ch.name==='')return toast(L('请填写姓名','Enter your name'));Object.assign(S.me,ch);const s=LS.get(SK,{});s.me=S.me;LS.set(SK,s);
  if(DB.cloud)rpc('bf_update_me',{p_token:S.token,p_name:nmP(S.me.name),p_wh:S.me.wh}).catch(e=>toast(e.message));else{const u=DB.get('users',S.me.id);if(u)DB.put('users',{...u,...ch})}
  closeSheet();toast(L('已保存','Saved'),false);render(false)}
function whSheet(){openSheet(`<div class="sh">${L('默认门店','Default store')}</div><div style="margin-top:8px">${activeWh().map(w=>`<div class="li" onclick="saveProfile({wh:'${w.id}'})"><div class="qi">${ic('wh',18)}</div><div class="b sm" style="flex:1">${esc(nm(w.n))}</div>${w.id===S.me.wh?ic('check'):''}</div>`).join('')}</div>`)}
function pwdSheet(){openSheet(`<div class="sh">${L('修改我的密码','Change my password')}</div><div class="fld"><label>${L('原密码','Current password')}</label><input class="inp" id="pw0" type="password"></div><div class="fld"><label>${L('新密码（至少 6 位，不能与其他账号相同）','New password (min 6, not used by any other account)')}</label><input class="inp" id="pw1" type="password"></div><div class="fld"><label>${L('再输一次','Repeat new password')}</label><input class="inp" id="pw2" type="password"></div>
  <div id="pwE" class="sm red" style="margin-top:8px"></div><button class="bigbtn" style="width:100%;margin-top:12px" onclick="doPw()">${L('确认修改','Change')}</button>`)}
async function doPw(){const a=$('#pw0').value,b=$('#pw1').value,c=$('#pw2').value,e=$('#pwE');if(b.length<6)return e.textContent=L('新密码至少 6 位','At least 6 characters');if(b!==c)return e.textContent=L('两次输入不一致','Passwords do not match');
  try{await changePw(a,b);closeSheet();toast(L('密码已修改，下次用新密码登录','Password changed — use it next time'),false)}catch(x){e.textContent=x.message}}
function aboutSheet(){openSheet(`<div class="row gap"><img src="${LOGO}" class="logo" style="width:56px;height:56px;border-radius:16px"><div><div class="sh">${BRAND()}</div><div class="sm muted" data-notr>v${APP_VER} · build ${APP_BUILD}</div></div></div>

`)}

/* ================= 后台管理（总经理） ================= */
V.mgmt=()=>hdr(L('后台管理','Management'))+`<div class="pad"><div class="box" style="margin-top:6px;padding:4px 16px">
  ${meRow('users',L('账号与密码','Accounts & passwords'),L('各部门密码、新增账号、停用登录','Department passwords, new accounts, disable sign-in'),"go('m_users')")}
  ${meRow('shield',L('权限设置','Permissions'),L('按职位勾选查询 / 新增 / 修改 / 删除 / 审核 / 打印 / 导出','Per-position view, add, edit, delete, check, print, export'),"go('perm')")}
  ${meRow('wh',L('门店与 VIP','Stores & VIP'),L('仓库 / 门店名额与开通码','Warehouse/store slots and activation codes'),"go('m_stores')")}
  ${meRow('gear',L('系统参数','System parameters'),L('公司、启用时间、小数位、负库存、税金、打印','Company, start date, decimals, stock check, tax, printing'),"go('sys_param')")}
  ${meRow('upload',L('Excel 导入','Excel import'),L('商品、客户、供应商','Items, customers, suppliers'),"go('importer')")}
  ${meRow('download',L('数据备份','Backup'),L('下载 / 上传恢复','Download / restore'),"go('m_backup')")}
  ${meRow('doc',L('操作日志','Operation log'),'',"go('oplog')")}</div></div>`;
V.m_users=()=>{const us=DB.all('users');const ps=positions().filter(p=>!p.del);
  return hdr(L('账号与密码','Accounts & passwords'),`<button class="icbtn" onclick="acctSheet()">${ic('plus')}</button>`)+`<div class="pad">
   <div class="note-g" style="margin-top:4px">${L('账号按部门管理：总经办、采购部、销售部、仓储部、财务部。新增账号先选部门、再选职位，账号代码自动生成；所有账号初始密码都是 666666，登录时同一职位有多人会让本人选择姓名。总经理可在这里为任何人重设密码，也可用下面的按钮把所有人的密码统一重设。','Accounts by department. New accounts: department, then position; the code is generated. Every account starts with password 666666; when a position has several people, each picks their name at sign-in. The GM can reset anyone’s password here, or reset everyone’s below.')}</div>
   ${S.me.role==='chair'?`<button class="bigbtn ghost" style="width:100%;margin-top:10px;height:46px;font-size:14px" onclick="pwAllSheet()">${ic('lock',16)} ${L('所有人密码统一重设','Reset everyone’s password')}</button>`:''}
   ${DEPTS.map(d=>{const l=us.filter(u=>d.roles.includes(u.role)).sort((a,b)=>String(a.code).localeCompare(String(b.code)));const dp=ps.filter(p=>p.dept===d.id);
    return `<div class="sec-h" style="margin-top:18px"><span class="row gap6"><span class="badge ${ROLES[d.roles[0]].c}">${deptName(d)}</span><span class="xs muted">${l.length} ${L('人','')}</span></span><a onclick="acctSheet(null,'${d.id}')">+ ${L('新增账号','Add account')}</a></div>
    <div class="chips wrap" style="margin:0 0 8px">${d.roles.map(r=>`<span class="chip" style="cursor:default;font-size:12px;padding:5px 10px">${roleName(r)}</span>`).join('')}${dp.map(p=>`<span class="chip" style="font-size:12px;padding:5px 10px" onclick="S.eu=null;posSheet('${d.id}','${p.id}')">${esc(nm(p.n))} ${ic('edit',12)}</span>`).join('')}${d.roles.includes('chair')&&S.me.role!=='chair'?'':`<span class="chip" style="font-size:12px;padding:5px 10px;border:1.5px dashed var(--muted);background:transparent" onclick="S.eu=null;posSheet('${d.id}')">+ ${L('新增职位','New position')}</span>`}</div>
    <div class="box" style="margin-top:0;padding:4px 16px">${l.map(u=>`<div class="li" onclick="acctSheet('${u.id}')"><div class="av" style="width:36px;height:36px;font-size:14px;${u.active===false?'background:#D6D3CC':''}">${esc(nmP(u.name).slice(0,1))}</div><div style="flex:1;min-width:0"><div class="b sm one">${esc(nmP(u.name))} <span class="xs muted" style="font-weight:600">${esc(userTitle(u))}</span>${u.admin&&u.role!=='gm'?` <span class="badge b-dark" style="padding:1px 7px">${L('后台','Backend')}</span>`:''}</div><div class="xs muted"><span data-notr>${esc(u.code)}</span> · ${esc(whName(u.wh))}${u.active===false?` · <b class="red">${L('已停用登录','Sign-in disabled')}</b>`:''}</div></div><button class="pill w" style="box-shadow:0 1px 3px rgba(0,0,0,.08)" onclick="event.stopPropagation();acctSheet('${u.id}')">${ic('edit',14)} ${L('重新编辑','Edit')}</button></div>`).join('')||`<div class="sm muted" style="padding:10px 0">${L('暂无账号','No accounts')}</div>`}</div>`}).join('')}</div>`};
/* 总经理：把所有账号（含自己）的密码统一重设，默认 666666 */
function pwAllSheet(){openSheet(`<div class="sh">${L('所有人密码统一重设','Reset everyone’s password')}</div><div class="sm" style="margin-top:8px;line-height:1.7">${L(`全部 ${DB.all('users').length} 个账号（包括您自己）的密码都会改成下面的密码，方便大家登录。之后每个人可以在“我的 → 修改密码”自己改，您也可以随时在这里为某个人单独重设。`,`All ${DB.all('users').length} accounts (including yours) get the password below. Each person can change it later under Me → Change password.`)}</div>
  <input class="inp" id="paP" style="background:var(--card);margin-top:12px;letter-spacing:3px;font-size:18px" value="666666"><div class="sm red" id="paE" style="margin-top:8px"></div>
  <button class="bigbtn" style="width:100%;margin-top:12px" onclick="pwAllDo()">${L('确认重设','Reset now')}</button>`)}
async function pwAllDo(){const pw=$('#paP').value.trim();if(pw.length<6)return $('#paE').textContent=L('密码至少 6 位','At least 6 characters');
  try{if(DB.cloud){const r=await rpc('bf_reset_all_pw',{p_token:S.token,p_pw:pw});if(r&&r.users)DB.d.users=r.users}
    else{for(const u of DB.all('users'))DB.put('users',{...u,pw:await pwHash(u.id,pw)},{quiet:true})}
    DB.ver++;closeSheet(true);toast(L(`已把所有人的密码设为 ${pw}`,`Everyone’s password is now ${pw}`),false);render(false)}catch(e){$('#paE').textContent=e.message}}
/* 新增 / 重新编辑账号：先选部门，再选职位（基本职位或本部门新增的职位），账号代码自动生成 */
function acctSheet(id,dept){const u=id?{...DB.get('users',id)}:{code:'',name:'',wh:activeWh()[0].id,active:true,role:'',pos:null};
  if(S.me.role!=='chair'&&u.role==='chair')return toast(L('董事长账号只能由董事长修改','Only the chairman can edit chairman accounts'));
  S.eu=u;S.euDept=id?deptOf(u.role).id:(dept||'');S.euCodeTouched=false;S.euSelf=id===S.me.id;acctDraw()}
function acctPick(role,pos){if(S.euSelf)return;S.eu.role=role;S.eu.pos=pos||null;if(!S.eu.id&&!S.euCodeTouched)S.eu.code=nextCode(role);acctDraw()}
function acctDraw(){const u=S.eu,id=u.id,self=S.euSelf;const depts=DEPTS;const d=DEPTS.find(x=>x.id===S.euDept);
  const chip=(on,txt,fn,extra='')=>`<span class="chip ${on?'on':''}" ${self?'style="opacity:.5;pointer-events:none"':`onclick="${fn}"`}${extra}>${txt}</span>`;
  const pos=d?[...d.roles.filter(r=>r!=='chair'||S.me.role==='chair').map(r=>({role:r,pos:null,n:roleName(r)})),...positions().filter(p=>!p.del&&p.dept===d.id&&d.roles.includes(p.role)&&(p.role!=='chair'||S.me.role==='chair')).map(p=>({role:p.role,pos:p.id,n:nm(p.n)}))]:[];
  openSheet(`<div class="sh">${id?L('重新编辑','Edit account'):L('新增岗位账号','New post account')}</div>
   <div class="fld"><label>${L('① 部门','① Department')}${self?` <span class="xs muted">${L('（不能修改自己的部门和职位）','(you cannot change your own)')}</span>`:''}</label><div class="chips wrap">${depts.map(x=>chip(S.euDept===x.id,deptName(x),`S.euDept='${x.id}';acctDraw()`)).join('')}</div></div>
   ${d?`<div class="fld"><label>${L('② 职位','② Position')}</label><div class="chips wrap" id="euRoles">${pos.map(p=>chip(u.role===p.role&&(u.pos||null)===p.pos,esc(p.n),`acctPick('${p.role}',${p.pos?`'${p.pos}'`:'null'})`,` data-r="${p.role}"`)).join('')}${self?'':`<span class="chip" style="border:1.5px dashed var(--muted);background:transparent" onclick="posSheet('${d.id}')">+ ${L('新增职位','New position')}</span>`}</div></div>`:''}
   <div class="fld"><label>${L('账号代码（自动生成，可修改）','Account code (automatic, can be changed)')}</label><input class="inp" style="background:var(--card);letter-spacing:2px" value="${esc(u.code)}" data-notr ${id?'disabled':''} oninput="S.eu.code=this.value.trim();S.euCodeTouched=true" placeholder="${L('先选部门和职位','Choose a department and position first')}"></div>
   <div class="fld"><label>${L('姓名','Name')}</label><input class="inp" style="background:var(--card)" value="${esc(nmP(u.name))}" oninput="S.eu.name=this.value"></div>
   <div class="fld"><label>${L('门店','Store')}</label><select class="inp" style="background:var(--card)" onchange="S.eu.wh=this.value">${activeWh().map(w=>`<option value="${w.id}" ${w.id===u.wh?'selected':''}>${esc(nm(w.n))}</option>`).join('')}</select></div>
   <div class="fld"><label>${id?L('重设密码（留空不改）','Reset password (leave empty to keep)'):L('初始密码（留空 = 666666）','Starting password (empty = 666666)')}</label><input class="inp" style="background:var(--card)" id="euPw" type="text" autocomplete="new-password"></div>
   ${self?'':`<div class="row between" style="margin-top:14px"><span class="sm b">${L('允许登录','Allow sign-in')}</span>${sw(u.active!==false,"S.eu.active=!(S.eu.active!==false);this.classList.toggle('on')")}</div>`}
   ${S.me.role==='chair'&&!self?`<div class="row between" style="margin-top:14px"><div><div class="sm b">${L('授权使用后台','Allow backend access')}</div><div class="xs muted">${L('可管理账号密码、门店、商品资料等（不能授权他人、不能改董事长账号）','Can manage accounts, stores, products… (cannot grant access or edit chairman accounts)')}</div></div>${sw(!!u.admin,"S.eu.admin=!S.eu.admin;this.classList.toggle('on')")}</div>`:''}
   <div class="sm red" id="euE" style="margin-top:8px"></div><button class="bigbtn" style="width:100%;margin-top:12px" onclick="acctSave()">${L('保存','Save')}</button>`)}
/* 在部门里新增职位：起个名字，选择权限参照本部门的哪个基本职位 */
function posSheet(dept,pid){const d=DEPTS.find(x=>x.id===dept);const p=pid?JSON.parse(JSON.stringify(posById(pid))):{id:'P'+Date.now().toString(36),dept,role:d.roles[0],n:{zh:'',en:''}};S.ep2=p;const back=!!S.eu;
  openSheet(`<div class="sh">${pid?L('修改职位','Edit position'):L('新增职位','New position')} · ${deptName(d)}</div>
   <div class="row gap"><div class="fld" style="flex:1;min-width:0"><label>${L('职位名称（中文）','Name (Chinese)')}</label><input class="inp" style="background:var(--card)" value="${esc(p.n.zh)}" data-zh2en="#ep2En" placeholder="${L('如：采购员','e.g. Buyer')}" oninput="S.ep2.n.zh=this.value"></div><div class="fld" style="flex:1;min-width:0"><label>${L('英文名称','Name (English)')}</label><input class="inp" id="ep2En" data-auto="1" style="background:var(--card)" value="${esc(p.n.en)}" placeholder="${L('自动生成，可修改','Auto-filled, editable')}" oninput="S.ep2.n.en=this.value"></div></div>
   ${d.roles.length>1?`<div class="fld"><label>${L('权限与哪个职位相同','Same permissions as')}</label><div class="chips wrap" id="ep2R">${d.roles.map(r=>`<span class="chip ${p.role===r?'on':''}" onclick="S.ep2.role='${r}';$$('#ep2R .chip').forEach(c=>c.classList.remove('on'));this.classList.add('on')">${roleName(r)}</span>`).join('')}</div></div>`:`<div class="xs muted" style="margin-top:10px">${L('权限与“','Same permissions as “')}${roleName(d.roles[0])}${L('”相同','”')}</div>`}
   <div class="sm red" id="ep2E" style="margin-top:8px"></div>
   <button class="bigbtn" style="width:100%;margin-top:12px" onclick="posSave(${back})">${L('保存职位','Save position')}</button>
   ${pid?`<button class="bigbtn dark" style="width:100%;margin-top:10px" onclick="posDel('${pid}')">${ic('trash',18)} ${L('删除职位','Delete position')}</button>`:''}`)}
async function posSave(back){const p=S.ep2;if(!p.n.zh.trim()&&!p.n.en.trim())return $('#ep2E').textContent=L('请填写职位名称','Enter a name');await fillEn(p.n);
  if(DEPTS.find(x=>x.id===p.dept).roles.includes('chair')&&S.me.role!=='chair')return $('#ep2E').textContent=L('总经办的职位只能由总经理设置','Only the GM can set positions in the GM office');
  const s=DB.get('settings','app')||{id:'app'};const l=(s.positions||[]).filter(x=>x.id!==p.id);l.push(p);DB.put('settings',{...s,positions:l});toast(L('职位已保存','Position saved'),false);
  if(back&&S.eu&&!S.euSelf){S.euDept=p.dept;acctPick(p.role,p.id)}else{closeSheet(true);render(false)}}
function posDel(pid){const n=DB.all('users').filter(u=>u.pos===pid).length;if(n)return toast(L(`还有 ${n} 个账号使用这个职位，请先改成其他职位`,`${n} account(s) still use this position — change them first`));
  const s=DB.get('settings','app')||{id:'app'};DB.put('settings',{...s,positions:(s.positions||[]).filter(x=>x.id!==pid)});closeSheet(true);toast(L('已删除','Deleted'),false);render(false)}
async function acctSave(){const u=S.eu,e=$('#euE');if(!nmP(u.name))return e.textContent=L('请填写姓名','Enter a name');if(!u.role)return e.textContent=L('请选择部门和职位','Choose a department and position');if(!u.id&&!roleOfCode(u.code))return e.textContent=L('账号代码格式：6 位数字，或“6 位数字-序号”，如 444444-1','Code: 6 digits, or 6 digits-number such as 444444-1');
  try{await saveAccount(u,$('#euPw').value.trim());closeSheet();toast(L('已保存','Saved'),false);render(false)}catch(x){e.textContent=x.message}}
V.m_stores=()=>{const P=plan(),all=allWh(),act=activeWh();const free=P.limit-Math.min(all.length,P.limit);
  return hdr(L('门店与 VIP','Stores & VIP'))+`<div class="pad">
   <div class="box" style="margin-top:6px;background:${P.vip?'var(--gold)':'var(--card)'}"><div class="row between"><div><div class="b" style="font-size:20px">${P.vip?L('VIP 会员','VIP member'):L('基础版','Basic')}</div>
     <div class="sm">${L(`门店名额 ${P.limit} 个 · 已用 ${Math.min(all.length,P.limit)} 个`,`${P.limit} store slot(s) · ${Math.min(all.length,P.limit)} in use`)}</div></div>${ic('star',28)}</div>
    <div class="sm" style="margin-top:10px;line-height:1.7">${L('初始可关联 1 个门店。每新增 1 个门店需要 1 个开通码：付款开通 VIP 后由平台提供开通码，在“新增门店”里输入即可。','You start with 1 store. Each additional store needs 1 activation code, provided by the platform after you pay for VIP. Enter it under “Add store”.')}</div></div>
   <div class="sec-h">${L('门店','Stores')}<a onclick="storeEdit()">+ ${L('新增门店','Add store')}</a></div>
   <div class="box" style="margin-top:0;padding:4px 16px">${all.map(w=>{const on=act.some(x=>x.id===w.id);return `<div class="li" onclick="storeEdit('${w.id}')"><div class="qi" style="${on?'':'opacity:.5'}">${ic('wh',18)}</div><div style="flex:1;min-width:0"><div class="b sm one">${esc(nm(w.n))}</div><div class="xs muted">${esc(nm(w.city))}</div></div>${on?`<span class="badge b-green">${L('使用中','In use')}</span>`:`<span class="badge b-grey">${L('需开通码','Needs code')}</span>`}</div>`}).join('')}</div>
   ${free>0?`<div class="note-g" style="margin-top:12px">${L(`还有 ${free} 个门店名额可用`,`${free} store slot(s) available`)}</div>`:''}
   <div style="text-align:center;margin-top:26px"><a class="xs muted" style="cursor:pointer;text-decoration:underline" onclick="platformSheet()">${L('平台运营方：生成开通码 / 调整名额','Platform operator: make codes / adjust slots')}</a></div></div>`};
/* 新增门店：名额用完时先输入开通码 */
function storeEdit(id){const P=plan();if(!id&&allWh().length>=P.limit)return redeemSheet();
  const w=id?JSON.parse(JSON.stringify(DB.get('wh',id))):{id:'W'+(Math.max(0,...allWh().map(x=>+String(x.id).replace(/\D/g,'')||0))+1),n:{zh:'',en:''},city:{zh:'',en:''}};if(typeof w.n!=='object')w.n={zh:w.n,en:w.n};if(typeof w.city!=='object')w.city={zh:w.city||'',en:w.city||''};S.ew=w;
  openSheet(`<div class="sh">${id?L('修改门店','Edit store'):L('新增门店','New store')}</div>
   <div class="row gap"><div class="fld" style="flex:1;min-width:0"><label>${L('中文名称','Name (Chinese)')}</label><input class="inp" style="background:var(--card)" value="${esc(w.n.zh)}" data-zh2en="#ewEn" oninput="S.ew.n.zh=this.value"></div><div class="fld" style="flex:1;min-width:0"><label>${L('英文名称','Name (English)')}</label><input class="inp" id="ewEn" data-auto="1" style="background:var(--card)" value="${esc(w.n.en)}" placeholder="${L('自动生成，可修改','Auto-filled, editable')}" oninput="S.ew.n.en=this.value"></div></div>
   <div class="fld"><label>${L('城市','City')}</label><input class="inp" style="background:var(--card)" value="${esc(w.city.zh||w.city.en)}" oninput="S.ew.city={zh:this.value,en:''}"></div>
   <button class="bigbtn" style="width:100%;margin-top:16px" onclick="storeSave()">${L('保存','Save')}</button>`)}
async function storeSave(){const w=S.ew;if(!(w.n.zh||'').trim()&&!(w.n.en||'').trim())return toast(L('请填写名称','Enter a name'));await fillEn(w.n);await fillEn(w.city);DB.put('wh',w);closeSheet();toast(L('已保存','Saved'),false);render(false)}
function redeemSheet(){openSheet(`<div class="sh">${L('新增门店需要开通码','A new store needs an activation code')}</div>
   <div class="sm" style="margin-top:8px;line-height:1.7">${L('门店名额已用完。付款开通 VIP 后，平台会给您一个开通码；每个开通码可新增 1 个门店。','All store slots are in use. After you pay for VIP the platform gives you an activation code; each code adds 1 store.')}</div>
   <div class="fld"><label>${L('开通码','Activation code')}</label><input class="inp" id="rdC" style="background:var(--card);letter-spacing:3px;text-transform:uppercase;font-weight:800" data-notr placeholder="MD········" onkeydown="if(event.key==='Enter')doRedeem()"></div>
   <div class="sm red" id="rdE" style="margin-top:8px"></div><button class="bigbtn" style="width:100%;margin-top:12px" onclick="doRedeem()">${L('开通，继续新增门店','Activate and add the store')}</button>`)}
async function doRedeem(){const e=$('#rdE');try{const p=await redeemCode($('#rdC').value);toast(L(`已开通，门店名额 ${p.limit} 个`,`Activated — ${p.limit} store slots`),false);closeSheet(true);render(false);setTimeout(()=>storeEdit(),350)}catch(x){e.textContent=x.message}}
/* 平台运营方：用平台密码生成开通码（付款后发给客户），或调整名额 */
function platformSheet(){const P=plan();S.pl={limit:P.limit};
  openSheet(`<div class="sh">${L('平台运营方','Platform operator')}</div><div class="xs muted">${L('仅软件运营方使用','For the software operator only')}</div>
   <div class="fld"><label>${L('平台密码','Platform password')}</label><input class="inp" id="plPw" type="password" style="background:var(--card)"></div>
   <div class="box" style="padding:12px 14px"><h4>${L('生成门店开通码','Make store activation codes')}</h4><div class="row gap"><span class="sm">${L('数量','How many')}</span><input class="inp" id="plN" type="number" value="1" min="1" max="50" style="width:90px;background:var(--soft)"><button class="pill g" onclick="doGen()">${L('生成','Make')}</button></div><div id="plCodes" style="margin-top:8px"></div></div>
   <div class="box" style="padding:12px 14px"><h4>${L('直接调整门店名额','Set store slots directly')}</h4><div class="row between"><span class="sm">${L('名额','Slots')}</span><div class="qty"><button onclick="S.pl.limit=Math.max(1,S.pl.limit-1);$('#plL').textContent=S.pl.limit">−</button><b id="plL" style="width:44px;text-align:center">${S.pl.limit}</b><button onclick="S.pl.limit=Math.min(99,S.pl.limit+1);$('#plL').textContent=S.pl.limit">+</button></div></div><button class="bigbtn dark" style="width:100%;margin-top:10px;height:46px;font-size:14px" onclick="planSave()">${L('保存名额','Save slots')}</button></div>
   <div class="sm red" id="plE" style="margin-top:8px"></div>`)}
async function doGen(){const e=$('#plE');e.textContent='';try{const cs=await genCodes($('#plPw').value,$('#plN').value);$('#plCodes').innerHTML=(cs||[]).map(c=>`<div class="li" style="cursor:default"><b data-notr style="flex:1;letter-spacing:2px">${esc(c)}</b><button class="pill w" onclick="copyText('${esc(c)}')">${ic('copy',14)}</button></div>`).join('')}catch(x){e.textContent=x.message}}
async function planSave(){const pw=$('#plPw').value,e=$('#plE');const p={limit:Math.max(1,S.pl.limit)};
  try{if(DB.cloud){await rpc('bf_set_plan',{p_token:S.token,p_platform_pw:pw,p_plan:p});await Sync.run(true)}
    else{if(await pwHash('platform',pw)!==PLATFORM_HASH)throw new Error(L('平台密码不正确','Wrong platform password'));const s=DB.get('settings','app')||{id:'app'};DB.put('settings',{...s,plan:p})}
    closeSheet(true);toast(L(`门店名额已改为 ${p.limit} 个`,`Store slots set to ${p.limit}`),false);render(false)}catch(x){e.textContent=x.message}}
const PLATFORM_HASH='157178e1e887f00e4da8fddb9940426bcba316c81c26a1d2b902b1b35955fca6';/* = 演示平台密码 888888；正式使用请改为你自己的密码摘要 */
function confirmSheet(title,msg,okText,fn,danger=true){S._cf=fn;openSheet(`<div class="sh">${title}</div><div class="sm" style="margin-top:8px;line-height:1.7">${msg}</div>
  <div class="row gap" style="margin-top:18px"><button class="bigbtn dark" style="flex:1" onclick="closeSheet()">${L('取消','Cancel')}</button><button class="bigbtn" style="flex:1;${danger?'background:var(--red);color:#fff':''}" onclick="const f=S._cf;S._cf=null;f&&f()">${okText}</button></div>`)}
function resetSheet(){openSheet(`<div class="sh red">${L('清空业务数据','Clear business data')}</div><div class="sm" style="margin-top:8px;line-height:1.7">${L('所有商品、分类、客户、供应商、单据、库存、财务和物流记录都会被删除，不能恢复。其他部门的手机也会同步清空。请输入 <b>清空</b> 两个字确认。','All items, categories, customers, suppliers, documents, stock, finance and logistics records are deleted and cannot be restored. Other phones are cleared too. Type <b>CLEAR</b> to confirm.')}</div>
  <input class="inp" id="rsT" style="background:var(--card);margin-top:12px" autocomplete="off"><div class="sm red" id="rsE" style="margin-top:8px"></div>
  <button class="bigbtn" style="width:100%;margin-top:12px;background:var(--red);color:#fff" onclick="doReset()">${L('确认清空','Clear now')}</button>`)}
async function doReset(){const v=$('#rsT').value.trim();if(v!=='清空'&&v.toUpperCase()!=='CLEAR')return $('#rsE').textContent=L('请输入“清空”','Type CLEAR');
  try{await resetData();closeSheet(true);S.stC='all';LS.del('setupDone');toast(L('已清空，可以开始正式使用了','Cleared — you can start for real'),false);tab('home')}catch(e){$('#rsE').textContent=e.message}}
V.m_backup=()=>hdr(L('数据备份','Backup'))+`<div class="pad">
  <div class="box" style="margin-top:6px"><h4>${ic('download')} ${L('下载备份','Download backup')}</h4><div class="sm muted" style="line-height:1.7">${L('导出全部单据、商品、往来单位、账户和设置为一个文件（不含密码）。','Exports all documents, items, partners, accounts and settings as one file (no passwords).')}</div><button class="bigbtn" style="margin-top:14px;width:100%" onclick="bkDown()">${L('下载备份文件','Download backup file')}</button></div>
  <div class="box"><h4>${ic('upload')} ${L('上传恢复','Restore from file')}</h4><div class="sm muted" style="line-height:1.7">${L('上传之前下载的备份文件，按“较新者优先”合并，不会删除现有数据。','Upload a backup file. Records merge (newer wins); nothing is deleted.')}</div><button class="bigbtn dark" style="margin-top:14px;width:100%" onclick="bkUp()">${L('选择备份文件','Choose backup file')}</button></div>
  <div class="box"><h4>${ic('star')} ${L('演示数据','Sample data')}</h4><div class="sm muted" style="line-height:1.7">${DB.cloud?L('把演示商品、单据和往来单位写入云端（不会改账号）。','Push sample items, documents and partners to the cloud (accounts untouched).'):L('恢复为初始演示数据（本机）。','Restore the initial sample data (this device).')}</div><button class="bigbtn ghost" style="margin-top:14px;width:100%" onclick="bkDemo()">${DB.cloud?L('导入演示数据','Import sample data'):L('重置演示数据','Reset sample data')}</button></div></div>`;
function bkDown(){const o={app:'boafo',ver:APP_VER,at:new Date().toISOString(),data:{}};KINDS.forEach(k=>o.data[k]=(DB.d[k]||[]).map(d=>{const x={...d};delete x.pw;delete x._q;return x}));downloadFile(`bf_backup_${fday(Date.now())}.json`,JSON.stringify(o),'application/json')}
function bkUp(){const i=document.createElement('input');i.type='file';i.accept='.json,application/json';i.onchange=async()=>{try{const o=JSON.parse(await i.files[0].text());if(o.app!=='boafo')throw new Error('format');let n=0;
  KINDS.filter(k=>k!=='users').forEach(k=>(o.data[k]||[]).forEach(d=>{const ex=DB.get(k,d.id);if(!ex||(ex.u||0)<(d.u||0)){DB.put(k,{...d},{quiet:true});n++}}));DB.save();bc('reset');Sync.run();toast(L(`已恢复 ${n} 条记录`,`${n} records restored`),false);render(false)}catch(e){toast(L('文件格式不正确','Invalid backup file'))}};i.click()}
async function bkDemo(){if(!confirm(L('确定？','Are you sure?')))return;if(!DB.cloud){await seedDemo();Object.keys(localStorage).filter(k=>k.startsWith('bf_notes')).forEach(k=>localStorage.removeItem(k));bc('reset');
    const u=DB.get('users',S.me.id)||DB.all('users').find(x=>x.role==='gm');if(u){S.me={...u};delete S.me.pw;const s=LS.get(SK,{});s.me=S.me;LS.set(SK,s)}toast(L('已恢复演示数据','Sample data restored'),false);tab('home');return}
  const keep={...DB.d};await seedDemo();const add=[];['wh','products','partners','cat','unit','staff','account','paymode','bill'].forEach(k=>DB.d[k].forEach(d=>add.push({k,d})));
  KINDS.forEach(k=>DB.d[k]=keep[k]);add.forEach(r=>DB.put(r.k,r.d,{quiet:true}));Sync.run(true)}

let deferredPrompt=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e});
const isStandalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function pwaInstall(){if(deferredPrompt){deferredPrompt.prompt();deferredPrompt.userChoice.finally(()=>deferredPrompt=null);return}
  const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent);
  openSheet(`<div class="row gap"><img src="icon-192.png" style="width:40px;height:40px;border-radius:11px"><div class="sh">${L('安装到手机桌面','Install on home screen')}</div></div>
   <div class="box">${ios?`<div class="sm" style="line-height:1.9">1. ${L('用 Safari 打开本页','Open this page in Safari')}<br>2. ${L('点底部“分享”按钮','Tap the Share button')}<br>3. ${L('选择“添加到主屏幕” → “添加”','Choose “Add to Home Screen” → “Add”')}</div>`
    :`<div class="sm" style="line-height:1.9">1. ${L('用 Chrome 打开本页','Open this page in Chrome')}<br>2. ${L('点右上角 ⋮ 菜单','Tap the ⋮ menu')}<br>3. ${L('选择“安装应用”或“添加到主屏幕”','Choose “Install app” or “Add to Home screen”')}</div>`}</div>
   <div class="note-g" style="margin-top:12px">${L('安装后有新版本会自动更新，不需要重新安装。','Once installed, new versions update automatically.')}</div>
   ${!ios?`<button class="bigbtn dark" style="width:100%;margin-top:14px" onclick="closeSheet();doApk()">${ic('download',18)} ${L('或者下载安卓安装包','Or download the Android APK')}</button>`:''}`)}
function pwaBar(){const sc=$('#screen');let el=$('#pwaBar');const show=S.view==='login'&&!isNative()&&!isStandalone()&&/Android|iPhone|iPad/i.test(navigator.userAgent)&&!LS.get('pwaHide',false);
  if(!show){if(el)el.remove();return}if(!el){el=document.createElement('div');el.id='pwaBar';sc.appendChild(el)}el.style.bottom='calc(16px + env(safe-area-inset-bottom))';
  el.innerHTML=`<button onclick="pwaInstall()">${ic('download',16)} ${L('安装到手机桌面','Install on home screen')}</button>`}

/* ---------- 下拉刷新（兜底） ---------- */
(function(){let y0=null,dy=0;const sc=()=>$('#screen');
  document.addEventListener('touchstart',e=>{const s=sc();if(!s||!S.me||sheetOn())return;if(s.scrollTop<=0&&s.contains(e.target))y0=e.touches[0].clientY;else y0=null},{passive:true});
  document.addEventListener('touchmove',e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;const p=$('#ptr');if(dy>10&&p){p.style.height=Math.min(56,dy/2)+'px';p.textContent=dy>110?L('松开刷新','Release to refresh'):L('下拉刷新','Pull to refresh')}},{passive:true});
  document.addEventListener('touchend',()=>{const p=$('#ptr');if(y0!=null&&dy>110){if(p)p.textContent=L('正在刷新…','Refreshing…');Sync.run(true).then(()=>{if(p)p.style.height='0'})}else if(p)p.style.height='0';y0=null;dy=0})})();

/* ================= 启动 ================= */
async function boot(){
  await cloudProbe();DB.load();
  /* v1.1：账号改为按部门密码登录，本机演示数据需要重建一次 */
  if(!DB.cloud&&/[?&]demo=1/.test(location.search)&&!LS.get('demo1',0)){await seedDemo();LS.set('demo1',1);LS.set('start4',1);LS.del(SK);}
  if(!DB.cloud&&!LS.get('start4',0)){await seedBlank();LS.set('start4',1);LS.del('setupDone');LS.del('setupUsers');LS.del(SK);Object.keys(localStorage).filter(k=>k.startsWith('bf_notes')).forEach(k=>localStorage.removeItem(k))}
  /* 国家：手动选过就用手动的，否则按时区 / 手机语言自动识别；语言：手动选过的优先，否则匹配手机语言 */
  const cs=LS.get('country',null);S.country=cs&&cs.manual&&AF[cs.code]?cs.code:detectCountry();
  const lm=LS.get('lang',null),ls=langsOf(S.country);S.lang=lm&&ls.includes(lm)?lm:pickLang(S.country);
  await setLang(S.lang,true);
  /* 首次使用某种语言：先把界面文字翻好再显示（最多等 4 秒），不会先出英文再变外文 */
  if(!['zh','en'].includes(S.lang))await Promise.race([ensureLang(S.lang),new Promise(r=>setTimeout(r,4000))]);
  S.online=navigator.onLine;
  if(restoreSession()){S.view=/mgmt/.test(location.hash)&&can('mgmt')?'mgmt':'home';Alerts.first()}else S.view='login';
  render(true);Sync.start();if(S.me){Sync.run('boot');bindPushRegistration()}
  /* 更新完成后，告诉用户更新了什么（只显示一次） */
  const from=LS.get('updFrom',null);if(from&&from!==APP_VER){LS.set('updFrom',null);setTimeout(async()=>{let v=null;try{v=await (await fetch('version.json?t='+Date.now(),{cache:'no-store'})).json()}catch(e){}
    openSheet(`<div class="sh">✓ ${L('已更新到','Updated to')} v${APP_VER}</div>${v&&v.version===APP_VER?updNotes(v):''}<button class="bigbtn" style="width:100%;margin-top:18px" onclick="closeSheet()">${L('好的','OK')}</button>`)},600)}
  /* 何时检查更新：启动后、回到前台、每 30 分钟 */
  if(location.protocol==='https:'){setTimeout(()=>checkUpdate(false),2500);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkUpdate(false)});setInterval(()=>checkUpdate(false),30*60e3)}
}
/* 屏幕顶部插入下拉刷新提示 */
const _r0=render;render=function(top,soft){_r0(top,soft);const f=$('#screen .fade');if(f&&S.me&&!$('#ptr')){const p=document.createElement('div');p.id='ptr';p.className='ptr';f.prepend(p)}};
/* Android 返回键（App 内） */
(function(){const C=window.Capacitor;if(!C||!C.isNativePlatform||!C.isNativePlatform())return;const A=C.Plugins&&C.Plugins.App;if(!A)return;
  A.addListener('backButton',()=>{if(sheetOn())return closeSheet();if(S.hist.length)return back();if(S.view!=='home'&&S.me)return tab('home');A.exitApp()});
  A.addListener('resume',()=>{Sync.run();checkUpdate(false)})})();
if(!isNative()&&'serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
/* Files live outside the message sync payload; only participants may retrieve bytes. */
const CHAT_FILE_MAX=10*1024*1024;
function fileSizeText(n){return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.ceil(n/1024))+' KB'}
function chatFilePick(){const user=meId(),ch=S.chId,input=document.createElement('input');input.type='file';input.onchange=()=>{const file=input.files?.[0];if(file)chatFileSend(file,ch,user)};input.click()}
async function chatFileSend(file,ch=S.chId,user=meId()){if(S.sendingFile)return;const session=S.token;if(!file.size||file.size>CHAT_FILE_MAX)return toast(L('请选择不超过10MB的非空文件','Choose a non-empty file up to 10MB'));if(!DB.cloud||!session)return toast(L('请联网登录后发送文件','Sign in online to send files'));S.sendingFile=true;toast(L('正在上传文件…','Uploading file…'),false);try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error(L('无法读取文件','Cannot read file')));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file)});if(meId()!==user||S.token!==session)return;const meta=await rpc('bf_file_upload',{p_token:session,p_ch:ch,p_name:file.name,p_type:file.type||'application/octet-stream',p_data:data});if(meId()!==user||S.token!==session)return;chPost({file:meta},ch);toast(L('文件已发送','File sent'),false)}catch(e){toast(L('文件发送失败，请重试：','File failed; retry: ')+String(e.message||e))}finally{S.sendingFile=false}}
const chatFileCache=new Map();
async function chatFileOpen(id){const m=DB.get('msg',id);if(!m?.file||m.rc)return;const user=meId(),session=S.token,key=user+':'+id;let file=chatFileCache.get(key);try{if(!file){toast(L('正在下载文件…','Downloading file…'),false);file=await rpc('bf_file_get',{p_token:session,p_id:m.file.id});if(meId()!==user||S.token!==session)return;chatFileCache.set(key,file);if(chatFileCache.size>3)chatFileCache.delete(chatFileCache.keys().next().value)}if(NX()&&(await voiceCaps()).openFile){await NX().openFile({name:file.name,type:file.type,data:file.data});return}openSheet(`<div class="sh">${esc(file.name)}</div><div class="sm muted">${L('文件已下载，点击下面选择本机应用或保存。','File downloaded. Choose an app or save below.')}</div><div class="action-stack"><button class="bigbtn" onclick="chatFileExport('${esc(id)}',true)">${L('选择应用打开','Open with an app')}</button><button class="bigbtn ghost" onclick="chatFileExport('${esc(id)}',false)">${L('保存文件','Save file')}</button></div>`)}catch(e){toast(L('文件打开失败：','Could not open file: ')+String(e.message||e))}}
async function chatFileExport(id,share){const f=chatFileCache.get(meId()+':'+id);if(!f)return chatFileOpen(id);try{const bytes=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0)),file=new File([bytes],f.name,{type:f.type});if(share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:f.name});return}const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=f.name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},60000);toast(L('已保存，请从下载列表选择应用打开','Saved; choose an app from your downloads'),false)}catch(e){if(e.name!=='AbortError')toast(String(e.message||e))}}

boot().catch(e=>{console.error('Application startup failed',e);const screen=$('#screen');if(screen)screen.innerHTML=`<div class="pad"><div class="box"><h3>${L('暂时无法启动','Unable to start')}</h3><p>${L('请检查网络后重试；已保存的数据保留在设备上。','Check the connection and retry. Saved device data is retained.')}</p><button class="bigbtn" onclick="location.reload()">${L('重新打开','Retry')}</button></div></div>`});





