/* ================= Boafo ERP 核心：参照 jerryhanjj/ERP（精斗云式进销存）的单据、审核、成本、往来和资金逻辑 =================
   单据保存即生效（影响库存、往来、资金）；“审核”后单据锁定，不能修改或删除；“反审核”后才能修改。
   权限：每个职位按功能勾选（查询 / 新增 / 修改 / 删除 / 审核 / 反审核 / 打印 / 导出），总经理在后台设置。 */

/* ---------- 系统参数 ---------- */
const APPS=()=>DB.get('settings','app')||{id:'app'};
const SYS=()=>Object.assign({qtyPlaces:2,pricePlaces:2,amountPlaces:2,valMethod:'mavg',checkStock:true,enableTax:false,taxRate:0,startDate:'',addr:'',phone:'',fax:'',postcode:''},APPS().sys||{});
const fq=n=>fmtN(n,Math.min(4,Math.max(0,+SYS().qtyPlaces||0)));
const fp=n=>fmtN(n,Math.min(4,Math.max(0,+SYS().pricePlaces||0)));
const fa=n=>fmtN(n,Math.min(4,Math.max(0,+SYS().amountPlaces||0)));
const rnd=(n,d)=>{const f=10**(d==null?Math.min(4,+SYS().amountPlaces||2):d);return Math.round((+n||0)*f)/f};
const today=()=>fday(Date.now());

/* ---------- 单据类型 ---------- */
const BT={
 PO:{zh:'购货订单',en:'Purchase order',pre:'CGDD',mod:'po',side:'sup',order:true,ic:'doc'},
 PUR:{zh:'购货单',en:'Purchase',pre:'CG',mod:'pur',side:'sup',inv:1,ap:1,ic:'in'},
 PURR:{zh:'购货退货单',en:'Purchase return',pre:'CGTH',mod:'pur',side:'sup',inv:-1,ap:-1,ic:'ret'},
 SO:{zh:'销货订单',en:'Sales order',pre:'XSDD',mod:'so',side:'cus',order:true,ic:'doc'},
 SAL:{zh:'销货单',en:'Sale',pre:'XS',mod:'sal',side:'cus',inv:-1,ar:1,ic:'cart'},
 SALR:{zh:'销货退货单',en:'Sales return',pre:'XSTH',mod:'sal',side:'cus',inv:1,ar:-1,ic:'ret'},
 TF:{zh:'调拨单',en:'Transfer',pre:'DB',mod:'tf',ic:'truck'},
 OI:{zh:'其他入库单',en:'Other receipt',pre:'QTRK',mod:'oi',inv:1,ic:'in'},
 OO:{zh:'其他出库单',en:'Other issue',pre:'QTCK',mod:'oo',inv:-1,ic:'out'},
 CA:{zh:'成本调整单',en:'Cost adjustment',pre:'CBTZ',mod:'ca',ic:'calc'},
 REC:{zh:'收款单',en:'Receipt',pre:'SKD',mod:'rec',side:'cus',ic:'download'},
 PAY:{zh:'付款单',en:'Payment',pre:'FKD',mod:'pay',side:'sup',ic:'upload'},
 INC:{zh:'其他收入单',en:'Other income',pre:'QTSR',mod:'inc',ic:'plus'},
 EXP:{zh:'其他支出单',en:'Other expense',pre:'QTZC',mod:'exp',ic:'minus'}
};
const btName=t=>L(BT[t].zh,BT[t].en);
/* 其他入库 / 出库的业务类别（盘盈、盘亏由盘点自动生成） */
const OI_T={other:['其他入库','Other receipt'],gain:['盘盈','Stock gain']};
const OO_T={other:['其他出库','Other issue'],loss:['盘亏','Stock loss']};
const bizName=b=>b.type==='OI'?L(...(OI_T[b.biz]||OI_T.other)):b.type==='OO'?L(...(OO_T[b.biz]||OO_T.other)):btName(b.type);
const bills=(...types)=>DB.all('bill').filter(b=>!types.length||types.includes(b.type));
const billNo=type=>{const d=new Date(),pre=BT[type].pre+String(d.getFullYear())+pad2(d.getMonth()+1)+pad2(d.getDate());let n=1;const used=new Set(DB.d.bill.map(b=>b.no));while(used.has(pre+String(n).padStart(3,'0')))n++;return pre+String(n).padStart(3,'0')};

/* ---------- 基础资料取值 ---------- */
const pr=id=>DB.get('products',id)||{id,n:{zh:L('已删除商品','Deleted item'),en:'Deleted item'},unit:{zh:'',en:''}};
const prName=id=>nm(pr(id).n);
const prUnit=id=>nm(pr(id).unit)||'';
const partnersOf=type=>DB.all('partners').filter(p=>p.type===type);
const ptN=id=>nmP((DB.get('partners',id)||{}).n)||'—';
const accN=id=>nmP((DB.get('account',id)||{}).n)||'—';
const staffN=id=>nmP((DB.get('staff',id)||{}).n)||'';
const catsOf=type=>DB.all('cat').filter(c=>c.type===type).sort((a,b)=>(a.sort||0)-(b.sort||0)||nm(a.n).localeCompare(nm(b.n)));
const catN=id=>nm((DB.get('cat',id)||{}).n)||'';
const whN=id=>nm((DB.get('wh',id)||{}).n)||'';
const paymodeN=id=>nm((DB.get('paymode',id)||{}).n)||'';
const enabled=x=>x&&!x.disabled;
/* 多单位：商品的基本单位 + 单位组中的辅助单位（1 辅助单位 = rate 个基本单位） */
function unitsOf(pid){const p=pr(pid),base=[{u:nm(p.unit)||'',rate:1}];const g=p.ugroup&&DB.get('unit',p.ugroup);return g&&Array.isArray(g.units)?[...base,...g.units.filter(x=>x.rate>0&&x.u!==base[0].u).map(x=>({u:x.u,rate:+x.rate}))]:base}
/* 客户等级 → 销售价格：零售价 / 批发价 / VIP价 / 折扣率一 / 折扣率二 */
const LEVELS={retail:['零售价','Retail price'],wholesale:['批发价','Wholesale price'],vip:['VIP价','VIP price'],d1:['折扣率一','Discount rate 1'],d2:['折扣率二','Discount rate 2']};
function salePrice(pid,cus){const p=pr(pid),c=DB.get('partners',cus)||{},lv=c.level||'retail';const retail=+p.retail||+p.price||0;
  if(lv==='wholesale')return +p.wholesale||retail;if(lv==='vip')return +p.vip||retail;if(lv==='d1')return rnd(retail*(1-(+p.dis1||0)/100),+SYS().pricePlaces);if(lv==='d2')return rnd(retail*(1-(+p.dis2||0)/100),+SYS().pricePlaces);return retail}

/* ---------- 金额计算（与参照 ERP 相同：单价 × 数量 − 折扣额 = 金额；金额 × 税率 = 税额；价税合计） ---------- */
function lineCalc(it){const q=+it.qty||0,p=+it.price||0,gross=q*p;let dis=it.disRate!==''&&it.disRate!=null&&+it.disRate?gross*(+it.disRate)/100:(+it.disAmt||0);
  dis=rnd(dis);const amount=rnd(gross-dis),tax=SYS().enableTax?rnd(amount*(+it.taxRate||0)/100):0;return {...it,disAmt:dis,amount,tax,total:rnd(amount+tax)}}
const qb=it=>(+it.qty||0)*(+it.rate||1);
function billCalc(b){const items=(b.items||[]).map(it=>BT[b.type]&&['INC','EXP'].includes(b.type)?{...it,amt:rnd(+it.amt||0)}:lineCalc(it));
  if(['INC','EXP'].includes(b.type)){const total=rnd(items.reduce((a,i)=>a+i.amt,0));return {...b,items,total}}
  if(['REC','PAY'].includes(b.type)){const accs=(b.accs||[]).map(a=>({...a,amt:rnd(+a.amt||0)}));const paid=rnd(accs.reduce((a,x)=>a+x.amt,0));const hx=(b.hx||[]).filter(h=>+h.amt).map(h=>({...h,amt:rnd(+h.amt)}));const used=rnd(hx.reduce((a,h)=>a+h.amt,0));
    return {...b,accs,hx,paid,disc:rnd(+b.disc||0),used,advance:rnd(paid+rnd(+b.disc||0)-used)}}
  if(b.type==='CA')return {...b,items:(b.items||[]).map(it=>({...it,amount:rnd(+it.amount||0)})),total:rnd((b.items||[]).reduce((a,i)=>a+(+i.amount||0),0))};
  const goods=rnd(items.reduce((a,i)=>a+i.total,0));const disRate=+b.disRate||0;const disAmt=disRate?rnd(goods*disRate/100):rnd(+b.disAmt||0);const net=rnd(goods-disAmt);
  const fee=b.type==='SAL'?rnd(+b.fee||0):0;const rp=(b.rp||[]).filter(r=>r.acc&&+r.amt).map(r=>({...r,amt:rnd(+r.amt)}));const paid=rnd(rp.reduce((a,r)=>a+r.amt,0));
  return {...b,items,goods,disRate,disAmt,net,fee,due:rnd(net+fee),rp,paid,arrears:rnd(net+fee-paid),qty:items.reduce((a,i)=>a+(+i.qty||0),0)}}

/* ---------- 引擎：按日期顺序重算全部单据（库存数量、移动加权平均成本、往来、资金），结果按数据版本缓存 ---------- */
let _E=null,_EV=-1;
const billOrder=(a,b)=>(a.date||'').localeCompare(b.date||'')||((a.t||0)-(b.t||0))||String(a.id).localeCompare(String(b.id));
function engine(){if(_E&&_EV===DB.ver)return _E;
  const E={stock:{},cost:{},flows:[],line:{},ar:{},acc:{},hx:{},exec:{},cash:[],calc:{}};
  const ps=E.cost;const pState=pid=>ps[pid]||(ps[pid]={q:0,v:0});
  const whQ=(pid,wh)=>{const s=E.stock[pid]||(E.stock[pid]={q:0,w:{}});return s};
  const addQ=(pid,wh,q)=>{const s=whQ(pid);s.q+=q;s.w[wh]=(s.w[wh]||0)+q};
  const avg=pid=>{const s=pState(pid);return s.q>1e-9?s.v/s.q:(+pr(pid).cost||+pr(pid).purchase||0)};
  const sd=SYS().startDate||'0000-00-00';
  /* 期初库存：商品资料里按仓库录入的期初数量和单位成本 */
  DB.all('products').forEach(p=>(p.opening||[]).forEach(o=>{const q=+o.qty||0;if(!q||!o.wh)return;const s=pState(p.id);s.q+=q;s.v+=q*(+o.uc||0);addQ(p.id,o.wh,q);E.flows.push({pid:p.id,wh:o.wh,date:sd,t:0,bill:null,type:'INI',q,uc:+o.uc||0,amt:q*(+o.uc||0)})}));
  /* 往来期初 */
  DB.all('partners').forEach(c=>{E.ar[c.id]={open:rnd((+c.openBal||0)-(+c.openPre||0)),bal:rnd((+c.openBal||0)-(+c.openPre||0)),rows:[]}});
  DB.all('account').forEach(a=>{E.acc[a.id]={open:rnd(+a.openBal||0),bal:rnd(+a.openBal||0)}});
  const arRow=(cid,b,inc,dec,txt)=>{const r=E.ar[cid]||(E.ar[cid]={open:0,bal:0,rows:[]});r.bal=rnd(r.bal+inc-dec);r.rows.push({bill:b.id,date:b.date,no:b.no,type:b.type,inc,dec,bal:r.bal,txt})};
  const cash=(acc,b,inA,outA,partner)=>{if(!acc||!(inA||outA))return;const a=E.acc[acc]||(E.acc[acc]={open:0,bal:0});a.bal=rnd(a.bal+inA-outA);E.cash.push({acc,bill:b.id,date:b.date,no:b.no,type:b.type,in:inA,out:outA,partner,bal:a.bal})};
  const list=DB.all('bill').map(billCalc).sort(billOrder);
  list.forEach(b=>{E.calc[b.id]=b;const T=BT[b.type];if(!T)return;
    if(T.order){(b.items||[]).forEach((it,i)=>{E.exec[b.id+':'+i]=0});return}
    if(b.type==='CA'){(b.items||[]).forEach((it,i)=>{const s=pState(it.pid);s.v+=+it.amount||0;E.line[b.id+':'+i]={uc:0,cost:+it.amount||0};E.flows.push({pid:it.pid,wh:it.wh,date:b.date,t:b.t,bill:b.id,type:'CA',q:0,uc:0,amt:+it.amount||0})});return}
    if(['PUR','PURR','SAL','SALR','TF','OI','OO'].includes(b.type)){
      const share=b.goods?b.net/b.goods:1;/* 整单折扣按金额比例分摊到每行（采购成本不含税） */
      (b.items||[]).forEach((it,i)=>{if(!it.pid)return;const q=qb(it);if(!q)return;const s=pState(it.pid);let uc,amt;
        if(b.type==='TF'){uc=avg(it.pid);addQ(it.pid,it.wh,-q);addQ(it.pid,it.whTo,q);E.flows.push({pid:it.pid,wh:it.wh,date:b.date,t:b.t,bill:b.id,type:'TF_OUT',q:-q,uc,amt:-q*uc},{pid:it.pid,wh:it.whTo,date:b.date,t:b.t,bill:b.id,type:'TF_IN',q,uc,amt:q*uc});E.line[b.id+':'+i]={uc,cost:q*uc};return}
        if(b.type==='PUR'){amt=(+it.amount||0)*share;uc=amt/q;s.q+=q;s.v+=amt}
        else if(b.type==='PURR'){amt=(+it.amount||0)*share;uc=amt/q;s.q-=q;s.v-=amt;if(s.q<=1e-9){s.v=s.q>0?s.v:0}}
        else if(b.type==='OI'){uc=b.biz==='gain'&&!(+it.price)?avg(it.pid):(+it.price||0);amt=uc*q;s.q+=q;s.v+=amt}
        else if(b.type==='SALR'){const src=it.srcCost;uc=src!=null?+src:avg(it.pid);amt=uc*q;s.q+=q;s.v+=amt}
        else{uc=avg(it.pid);amt=uc*q;s.q-=q;s.v-=amt;if(Math.abs(s.q)<1e-9)s.v=0}
        const sign=T.inv;addQ(it.pid,it.wh,sign*q);E.line[b.id+':'+i]={uc,cost:amt};E.flows.push({pid:it.pid,wh:it.wh,date:b.date,t:b.t,bill:b.id,type:b.type+(b.biz?'_'+b.biz:''),q:sign*q,uc,amt:sign*amt,partner:b.partner});
        if(b.src&&(b.type==='PUR'||b.type==='SAL')&&it.srcLine!=null)E.exec[b.src+':'+it.srcLine]=(E.exec[b.src+':'+it.srcLine]||0)+(+it.qty||0)});
      if(b.type==='SAL'){arRow(b.partner,b,b.due,b.paid,'');b.rp.forEach(r=>cash(r.acc,b,r.amt,0,b.partner))}
      if(b.type==='SALR'){arRow(b.partner,b,b.paid,b.due,'');b.rp.forEach(r=>cash(r.acc,b,0,r.amt,b.partner))}
      if(b.type==='PUR'){arRow(b.partner,b,b.due,b.paid,'');b.rp.forEach(r=>cash(r.acc,b,0,r.amt,b.partner))}
      if(b.type==='PURR'){arRow(b.partner,b,b.paid,b.due,'');b.rp.forEach(r=>cash(r.acc,b,r.amt,0,b.partner))}
      return}
    if(b.type==='REC'||b.type==='PAY'){arRow(b.partner,b,0,rnd(b.paid+b.disc),'');b.accs.forEach(a=>cash(a.acc,b,b.type==='REC'?a.amt:0,b.type==='PAY'?a.amt:0,b.partner));b.hx.forEach(h=>{E.hx[h.bill]=rnd((E.hx[h.bill]||0)+h.amt)});return}
    if(b.type==='INC'||b.type==='EXP'){cash(b.acc,b,b.type==='INC'?b.total:0,b.type==='EXP'?b.total:0,b.partner)}
  });
  E.list=list;_E=E;_EV=DB.ver;return E}
const bc_=id=>engine().calc[id]||billCalc(DB.get('bill',id)||{});
const qtyAt=(pid,wh)=>{const s=engine().stock[pid];return s?(wh?(s.w[wh]||0):s.q):0};
const avgCostOf=pid=>{const s=engine().cost[pid];return s&&s.q>1e-9?s.v/s.q:(+pr(pid).cost||+pr(pid).purchase||0)};
const stockValue=pid=>{const s=engine().cost[pid];return s?s.v:0};
const arBal=id=>(engine().ar[id]||{bal:0}).bal;
const accBal=id=>(engine().acc[id]||{bal:0}).bal;
/* 单据的收 / 付款状态：本单已收付 + 收付款单核销 */
function settleOf(b){b=b.goods==null?bc_(b.id):b;const hx=engine().hx[b.id]||0,done=rnd(b.paid+hx),due=b.due;const st=Math.abs(due)<0.005?2:done<=0.004?0:done>=due-0.004?2:1;return {done,left:rnd(due-done),st}}
const SETTLE=[[ '未收款','Unpaid','b-red'],['部分收款','Partly paid','b-gold'],['全部收款','Paid','b-green']];
const SETTLE_P=[[ '未付款','Unpaid','b-red'],['部分付款','Partly paid','b-gold'],['全部付款','Paid','b-green']];
/* 订单执行情况：未入库 / 部分入库 / 全部入库（销货订单：出库） */
function orderStatus(o){if(o.closed)return 3;const E=engine();let all=0,done=0;(o.items||[]).forEach((it,i)=>{all+=+it.qty||0;done+=Math.min(+it.qty||0,E.exec[o.id+':'+i]||0)});return done<=0?0:done>=all-1e-9?2:1}
const ORD_ST={PO:[['未入库','Not received','b-red'],['部分入库','Partly received','b-gold'],['全部入库','Received','b-green'],['已关闭','Closed','b-grey']],SO:[['未出库','Not shipped','b-red'],['部分出库','Partly shipped','b-gold'],['全部出库','Shipped','b-green'],['已关闭','Closed','b-grey']]};
const orderLeft=(o,i)=>Math.max(0,(+o.items[i].qty||0)-(engine().exec[o.id+':'+i]||0));

/* ---------- 权限矩阵 ---------- */
const ACT={q:['查询','View'],add:['新增','Add'],edit:['修改','Edit'],del:['删除','Delete'],check:['审核','Check'],uncheck:['反审核','Uncheck'],print:['打印','Print'],export:['导出','Export']};
const BILL_ACTS=['q','add','edit','del','check','uncheck','print','export'];
const MODS=[
 ['buy','采购','Purchasing',[['po','购货订单','Purchase orders',BILL_ACTS],['pur','购货单 / 退货','Purchases & returns',BILL_ACTS]]],
 ['sell','销售','Sales',[['so','销货订单','Sales orders',BILL_ACTS],['sal','销货单 / 退货','Sales & returns',BILL_ACTS]]],
 ['store','仓库','Warehouse',[['tf','调拨单','Transfers',BILL_ACTS],['oi','其他入库单','Other receipts',BILL_ACTS],['oo','其他出库单','Other issues',BILL_ACTS],['ca','成本调整单','Cost adjustments',BILL_ACTS],['pd','盘点','Stock count',['q','add','export']],['stock','库存查询 / 预警','Stock & alerts',['q','export']]]],
 ['money','资金','Cash & bank',[['rec','收款单','Receipts',BILL_ACTS],['pay','付款单','Payments',BILL_ACTS],['inc','其他收入单','Other income',BILL_ACTS],['exp','其他支出单','Other expenses',BILL_ACTS]]],
 ['base','基础资料','Master data',[['cus','客户','Customers',['q','add','edit','del','export']],['sup','供应商','Suppliers',['q','add','edit','del','export']],['goods','商品','Items',['q','add','edit','del','export']],['wh','仓库','Warehouses',['q','add','edit','del']],['staff','职员','Staff',['q','add','edit','del']],['acc','结算账户','Accounts',['q','add','edit','del']],['setup','类别 / 单位 / 结算方式','Categories, units & payment methods',['q','add','edit','del']]]],
 ['rpt','报表','Reports',[['rpt_pu','采购报表','Purchase reports',['q','print','export']],['rpt_sa','销售报表','Sales reports',['q','print','export']],['rpt_inv','仓存报表','Inventory reports',['q','print','export']],['rpt_fund','资金报表','Cash & AR/AP reports',['q','print','export']],['cost','查看成本与毛利','See cost & margin',['q']]]],
 ['sys','系统','System',[['param','系统参数 / 期初','Parameters & opening balances',['q','edit']],['log','操作日志','Operation log',['q']],['backup','数据备份 / 导入','Backup & import',['q']],['vehicle','商品条码识别','Product barcode recognition',['q','add']]]]
];
const MOD_LIST=MODS.flatMap(g=>g[3]);
const ALL=a=>a.join(',');
const DEF_PERM={
 ops:Object.fromEntries(MOD_LIST.map(m=>[m[0],ALL(m[3].filter(a=>!['add','edit','del'].includes(a)))])),
 buyer:{po:ALL(BILL_ACTS),pur:ALL(BILL_ACTS),sup:'q,add,edit,del,export',goods:'q,add,edit,export',stock:'q,export',rpt_pu:'q,print,export',rpt_inv:'q',cost:'q',oi:'q',vehicle:'q,add',pay:'q'},
 clerk:{po:'q,add,edit,print',pur:'q,add,edit,print',so:'q,add,edit,print',sal:'q,add,edit,print',goods:'q',stock:'q',cus:'q',sup:'q',vehicle:'q,add'},
 sales:{so:ALL(BILL_ACTS),sal:ALL(BILL_ACTS),cus:'q,add,edit,del,export',goods:'q',stock:'q',rpt_sa:'q,print,export',rec:'q,add,print',staff:'q'},
 field:{so:'q,add,edit,del,print',sal:'q,add,edit,print',cus:'q,add,edit',goods:'q',stock:'q',rpt_sa:'q'},
 keeper:{tf:ALL(BILL_ACTS),oi:ALL(BILL_ACTS),oo:ALL(BILL_ACTS),pd:'q,add,export',stock:'q,export',goods:'q,add,edit',wh:'q,add,edit',pur:'q,print',sal:'q,print',po:'q',so:'q',rpt_inv:'q,print,export',vehicle:'q,add'},
 acct:Object.assign(Object.fromEntries(MOD_LIST.map(m=>[m[0],ALL(m[3].filter(a=>a==='q'||a==='print'||a==='export'||a==='check'||a==='uncheck'))])),{rec:ALL(BILL_ACTS),pay:ALL(BILL_ACTS),inc:ALL(BILL_ACTS),exp:ALL(BILL_ACTS),ca:ALL(BILL_ACTS),acc:'q,add,edit,del',setup:'q,add,edit,del',param:'q,edit',cost:'q',log:'q',backup:'q'}),
 cashier:{rec:'q,add,edit,print,export',pay:'q,add,edit,print,export',inc:'q,add,edit,print',exp:'q,add,edit,print',acc:'q',rpt_fund:'q,print,export',cus:'q',sup:'q'}
};
function permKey(u){const p=u&&u.pos&&posById(u.pos);return p&&p.role===u.role?p.id:u&&u.role}
function permOf(u){if(!u)return {};const s=APPS().perm||{};const k=permKey(u);const raw=s[k]||(k!==u.role?s[u.role]:null)||DEF_PERM[u.role]||{};const out={};Object.entries(raw).forEach(([m,v])=>{out[m]=new Set(String(v||'').split(',').filter(Boolean))});return out}
function erpCan(p,u){u=u||S.me;if(!u)return false;const all=['chair','gm'].includes(u.role);
  if(p==='mgmt')return all||u.admin===true;if(p==='att'||p==='leave')return u.role!=='chair';if(all)return true;
  const [m,a='q']=String(p).split('.');const P=permOf(u);
  if(m==='report')return ['rpt_pu','rpt_sa','rpt_inv','rpt_fund'].some(x=>P[x]&&P[x].has('q'));
  if(m==='perm'||m==='users')return u.admin===true;
  return !!(P[m]&&P[m].has(a))}
const modOf=type=>BT[type].mod;
const canBill=(type,a)=>can(modOf(type)+'.'+(a||'q'));

/* ---------- 操作日志 ---------- */
function opLog(action,what,detail){try{DB.put('log',{id:uid('lg'),t:Date.now(),date:today(),user:meIdSafe(),action,what,detail:String(detail||'').slice(0,200)})}catch(e){}}
const meIdSafe=()=>S.me?S.me.id:'';
const LOG_A={add:['新增','Add'],edit:['修改','Edit'],del:['删除','Delete'],check:['审核','Check'],uncheck:['反审核','Uncheck'],login:['登录','Sign in'],param:['系统参数','Parameters'],perm:['权限设置','Permissions'],init:['重新初始化','Reinitialise'],import:['导入','Import'],backup:['备份','Backup'],close:['关闭订单','Close order'],open:['打开订单','Reopen order']};

/* ---------- 单据保存校验（与参照 ERP 相同：审核后不可修改、不可删除） ---------- */
function billErrors(b,old){const T=BT[b.type],e=[];if(!T)return [L('未知单据类型','Unknown document type')];
  if(old&&old.checked)e.push(L('单据已审核，请先反审核再修改','Checked documents cannot be edited; uncheck first'));
  if(!b.date)e.push(L('请选择单据日期','Choose the document date'));
  if(SYS().startDate&&b.date<SYS().startDate)e.push(L('单据日期不能早于系统启用日期 ','Date cannot be before the start date ')+SYS().startDate);
  if(T.side&&!b.partner)e.push(T.side==='cus'?L('请选择客户','Choose a customer'):L('请选择供应商','Choose a supplier'));
  if(['REC','PAY'].includes(b.type)){if(!(b.accs||[]).some(a=>a.acc&&+a.amt))e.push(L('请填写结算账户和金额','Enter account and amount'));
    const x=billCalc(b);x.hx.forEach(h=>{const src=bc_(h.bill),left=settleOf(src).left+(old?((old.hx||[]).find(o=>o.bill===h.bill)||{}).amt||0:0);if(h.amt>left+0.005)e.push(L('本次核销金额超过单据未核销金额：','Settled amount exceeds the open amount: ')+(src.no||''))});return e}
  if(['INC','EXP'].includes(b.type)){if(!b.acc)e.push(L('请选择结算账户','Choose an account'));if(!(b.items||[]).some(i=>i.cat&&+i.amt))e.push(L('请至少填写一行类别和金额','Enter at least one category and amount'));return e}
  const items=(b.items||[]).filter(i=>i.pid);if(!items.length)e.push(L('请至少添加一个商品','Add at least one item'));
  items.forEach((it,i)=>{if(b.type==='CA'){if(!(+it.amount))e.push(L('第 ','Line ')+(i+1)+L(' 行请填写调整金额',' needs an adjustment amount'));return}
    if(!(+it.qty>0))e.push(L('第 ','Line ')+(i+1)+L(' 行数量必须大于 0',': quantity must be above 0'));
    if(!it.wh&&!T.order)e.push(L('第 ','Line ')+(i+1)+L(' 行请选择仓库',': choose a warehouse'));
    if(b.type==='TF'&&(!it.whTo||it.whTo===it.wh))e.push(L('第 ','Line ')+(i+1)+L(' 行调入仓库不能与调出仓库相同',': target warehouse must differ'));
    if(+it.price<0)e.push(L('单价不能为负数','Price cannot be negative'))});
  if(!T.order&&b.type!=='CA'){const x=billCalc(b);if(x.paid>Math.max(0,x.due)+0.005&&['PUR','SAL'].includes(b.type))e.push(L('本次收 / 付款不能超过单据金额（多余的请用收款单 / 付款单登记预收预付）','Payment cannot exceed the document total (use a receipt/payment for advances)'))}
  /* 负库存检查：出库数量不能超过仓库可用库存 */
  if(SYS().checkStock&&['SAL','PURR','OO','TF'].includes(b.type)){const need={};items.forEach(it=>{const k=it.pid+'|'+it.wh;need[k]=(need[k]||0)+qb(it)});
    if(old&&old.type===b.type)(old.items||[]).forEach(it=>{const k=it.pid+'|'+it.wh;if(need[k]!=null)need[k]-=qb(it)});
    Object.entries(need).forEach(([k,q])=>{const [pid,wh]=k.split('|');const have=qtyAt(pid,wh);if(q>have+1e-9)e.push(prName(pid)+' · '+whN(wh)+L(' 库存不足：可用 ',' insufficient stock: available ')+fq(have))})}
  return e}
/* 保存单据：本机立即生效 → 自动同步云端（服务器再按权限和审核状态校验一次） */
function saveBill(b){const old=b.id?DB.get('bill',b.id):null;if(!canBill(b.type,old?'edit':'add'))return toast(L('没有权限','No permission')),null;
  b={...b,items:(b.items||[]).filter(i=>i.pid||i.cat||(b.type==='CA'&&i.pid))};const errs=billErrors(b,old);if(errs.length){toast(errs[0]);return null}
  const x=billCalc(b);const doc={...b,items:x.items,no:b.no||billNo(b.type),t:b.t||Date.now(),checked:false};if(!old)doc.by=meIdSafe();if(old)doc.by=old.by;
  ['goods','net','due','paid','arrears','qty','used','advance','total'].forEach(k=>{if(x[k]!=null)doc['_'+k]=x[k]});
  const r=DB.put('bill',doc);opLog(old?'edit':'add',btName(b.type),r.no);return r}
function delBill(id){const b=DB.get('bill',id);if(!b)return;if(b.checked)return toast(L('已审核的单据不能删除','Checked documents cannot be deleted'));if(!canBill(b.type,'del'))return toast(L('没有权限','No permission'));
  if(BT[b.type].order&&bills('PUR','SAL').some(x=>x.src===b.id))return toast(L('订单已生成购货 / 销货单，不能删除','This order has linked documents; it cannot be deleted'));
  if(bills('REC','PAY').some(x=>(x.hx||[]).some(h=>h.bill===id)))return toast(L('单据已被收 / 付款单核销，请先删除相关收付款单','This document is settled by a receipt/payment; delete that first'));
  DB.put('bill',{...b,del:true});opLog('del',btName(b.type),b.no);return true}
function checkBill(id,on){const b=DB.get('bill',id);if(!b)return;if(!canBill(b.type,on?'check':'uncheck'))return toast(L('没有权限','No permission'));if(!!b.checked===!!on)return;
  DB.put('bill',{...b,checked:!!on,checkBy:on?meIdSafe():'',checkAt:on?Date.now():0});opLog(on?'check':'uncheck',btName(b.type),b.no);toast(on?L('已审核，单据已锁定','Checked — the document is locked'):L('已反审核，可以修改','Unchecked — editable again'),false);return true}
function closeOrder(id,on){const b=DB.get('bill',id);if(!b||!canBill(b.type,'edit'))return;DB.put('bill',{...b,closed:!!on});opLog(on?'close':'open',btName(b.type),b.no)}

/* ---------- 演示数据（加纳贸易场景）与空白账套 ---------- */
function erpBaseSettings(cc){return {id:'app',base:cc.iso||'GHS',country:S.country||'GH',co:{zh:'',en:''},plan:{limit:1},positions:[],sys:{qtyPlaces:2,pricePlaces:2,amountPlaces:2,valMethod:'mavg',checkStock:true,enableTax:false,taxRate:0,startDate:today()},perm:{}}}
function erpSeedBase(d){const P=[['cash','现金','Cash','cash'],['bank','银行转账','Bank transfer','bank'],['momo','手机钱包 MoMo','Mobile money (MoMo)','momo'],['cheque','支票','Cheque','bank']];
  d.paymode=P.map(([id,zh,en])=>({id:'PM_'+id,n:{zh,en}}));
  d.account=[{id:'A1',code:'1001',n:{zh:'现金',en:'Cash'},kind:'cash',openBal:0},{id:'A2',code:'1002',n:{zh:'银行存款',en:'Bank'},kind:'bank',openBal:0},{id:'A3',code:'1003',n:{zh:'手机钱包',en:'Mobile money'},kind:'momo',openBal:0}];
  d.cat=[...[['C01','零售客户','Retail customers'],['C02','批发客户','Wholesale customers']].map(([id,zh,en])=>({id,type:'cus',n:{zh,en}})),
    ...[['S01','本地供应商','Local suppliers'],['S02','国外供应商','Overseas suppliers']].map(([id,zh,en])=>({id,type:'sup',n:{zh,en}})),
    ...[['I01','利息收入','Interest income'],['I02','其他收入','Other income']].map(([id,zh,en])=>({id,type:'inc',n:{zh,en}})),
    ...[['E01','房租水电','Rent & utilities'],['E02','工资','Salaries'],['E03','交通差旅','Travel & transport'],['E04','办公费','Office expenses'],['E05','通讯网络','Phone & internet'],['E06','运费清关','Freight & customs'],['E07','其他支出','Other expenses']].map(([id,zh,en])=>({id,type:'exp',n:{zh,en}}))];
  d.unit=[{id:'UG1',n:{zh:'箱 / 个',en:'Carton / piece'},units:[{u:'箱',rate:12}]}]}
async function seedBlank(){const d={};KINDS.forEach(k=>d[k]=[]);const cc=(typeof C==='function'&&C())||{};
  d.settings=[erpBaseSettings(cc),{id:'codes',list:[]}];d.wh=[{id:'W1',code:'01',n:{zh:'总仓',en:'Main warehouse'}}];erpSeedBase(d);
  const U=[['U1','chair'],['U11','gm'],['U9','ops'],['U2','buyer'],['U10','clerk'],['U3','sales'],['U8','field'],['U4','keeper'],['U5','acct'],['U6','cashier']];
  for(const [id,r] of U){d.users.push({id,role:r,code:ROLES[r].code,name:{zh:ROLES[r].zh,en:ROLES[r].en},wh:'W1',active:true,pw:await pwHash(id,DEF_PW)})}
  d.staff=[{id:'ST1',code:'001',n:{zh:'销售员一',en:'Salesperson 1'}}];
  KINDS.forEach(k=>DB.d[k]=d[k]);DB.outbox=[];DB.ver++;DB.save(true)}
async function seedDemo(){await seedBlank();const R=rng(20261201),D=864e5,now=Date.now(),day=k=>fday(now-k*D);const s=APPS();
  DB.d.settings=DB.d.settings.map(x=>x.id==='app'?{...x,co:{zh:'华兴贸易（加纳）',en:'Huaxing Trading (Ghana)'},sys:{...x.sys,startDate:day(40),addr:'Spintex Road, Accra',phone:'030 000 1234'}}:x);
  DB.d.wh=[{id:'W1',code:'01',n:{zh:'特马总仓',en:'Tema main warehouse'}},{id:'W2',code:'02',n:{zh:'阿克拉门店仓',en:'Accra shop store'}}];
  DB.d.cat.push(...[['G01','电动车','E-bikes & motorbikes'],['G02','配件','Spare parts'],['G03','建材','Building materials']].map(([id,zh,en])=>({id,type:'goods',n:{zh,en}})));
  const P=[['电动摩托车 72V','Electric motorbike 72V','台','unit','G01',5200,6800,6500,6300,4,40,'EB-72V'],['电动三轮车 60V','Electric tricycle 60V','台','unit','G01',7400,9200,8900,8600,2,20,'ET-60V'],['锂电池 72V 40Ah','Lithium battery 72V 40Ah','块','pc','G02',1150,1580,1500,1450,10,80,'LB-7240'],['充电器 72V','Charger 72V','个','pc','G02',120,195,180,170,20,200,'CH-72'],['轮胎 3.00-10','Tyre 3.00-10','条','pc','G02',85,130,120,115,30,300,'TY-310'],['水泥 42.5R 50kg','Cement 42.5R 50kg','包','bag','G03',78,92,88,86,300,4000,'CE-425'],['螺纹钢 Φ12 12m','Rebar Φ12 12m','根','pc','G03',95,118,112,110,150,2500,'RB-12'],['镀锌铁皮 0.3mm','Roofing sheet 0.3mm','张','sheet','G03',62,85,80,78,150,1800,'RS-03']];
  DB.d.products=P.map((p,i)=>({id:'P'+(i+1),code:p[11],bar:ean('69'+String(2026120000+i*37).slice(0,10)),n:{zh:p[0],en:p[1]},unit:{zh:p[2],en:p[3]},cat:p[4],purchase:p[5],retail:p[6],wholesale:p[7],vip:p[8],dis1:5,dis2:10,min:p[9],max:p[10],spec:'',wh:'W1',ugroup:i===3?'UG1':'',opening:[{wh:'W1',qty:Math.round(p[9]*3),uc:p[5]},...(i%2?[{wh:'W2',qty:Math.round(p[9]),uc:p[5]}]:[])]}));
  DB.d.partners=[{id:'S1',type:'sup',code:'GYS001',cat:'S02',n:{zh:'台州电动车厂',en:'Taizhou E-bike Factory'},phone:'+86 576 8888 0001',addr:'Taizhou, China',openBal:12000,openPre:0},
    {id:'S2',type:'sup',code:'GYS002',cat:'S01',n:{zh:'西非水泥厂',en:'West Africa Cement Works'},phone:'0302 000 111',addr:'Tema',openBal:0,openPre:0},
    {id:'C1',type:'cus',code:'KH001',cat:'C01',level:'retail',n:{zh:'科菲车行',en:'Kofi Motors'},phone:'024 111 2233',addr:'Accra',openBal:3500,openPre:0},
    {id:'C2',type:'cus',code:'KH002',cat:'C02',level:'wholesale',n:{zh:'阿克拉建筑公司',en:'Accra Builders Ltd'},phone:'020 555 6677',addr:'Accra',openBal:0,openPre:0},
    {id:'C3',type:'cus',code:'KH003',cat:'C02',level:'vip',n:{zh:'库马西电动车城',en:'Kumasi E-bike Mall'},phone:'050 777 1212',addr:'Kumasi',openBal:0,openPre:2000}];
  DB.d.account=DB.d.account.map(a=>({...a,openBal:a.id==='A1'?40000:a.id==='A2'?120000:4000}));
  DB.d.staff=[{id:'ST1',code:'001',n:{zh:'阿玛',en:'Ama Mensah'}},{id:'ST2',code:'002',n:{zh:'科乔',en:'Kojo Asante'}}];
  const mk=(type,o)=>{const b=billCalc({id:uid('b'),type,no:'',t:now-(+o.k||0)*D,date:day(o.k||0),by:'U1',checked:!!o.checked,...o});b.no=BT[type].pre+b.date.replace(/-/g,'')+String(1+DB.d.bill.filter(x=>x.type===type&&x.date===b.date).length).padStart(3,'0');delete b.k;DB.d.bill.push(b);return b};
  const L1=(pid,qty,price,wh='W1',extra={})=>({pid,qty,price,unit:nm(DB.d.products.find(p=>p.id===pid).unit),rate:1,wh,disRate:0,taxRate:0,...extra});
  const po=mk('PO',{k:20,partner:'S1',items:[L1('P1',20,5200),L1('P3',30,1150)],deliver:day(5),checked:true});
  mk('PUR',{k:12,partner:'S1',src:po.id,items:[L1('P1',12,5200,'W1',{srcLine:0}),L1('P3',30,1150,'W1',{srcLine:1})],rp:[{acc:'A2',amt:50000}],checked:true});
  mk('PUR',{k:9,partner:'S2',items:[L1('P6',500,78),L1('P8',200,62)],rp:[{acc:'A1',amt:20000}]});
  const so=mk('SO',{k:6,partner:'C3',salesman:'ST1',items:[L1('P1',6,6300),L1('P4',10,170)]});
  mk('SAL',{k:5,partner:'C3',salesman:'ST1',src:so.id,items:[L1('P1',4,6300,'W1',{srcLine:0}),L1('P4',10,170,'W1',{srcLine:1})],fee:150,rp:[{acc:'A2',amt:20000}],checked:true});
  mk('SAL',{k:3,partner:'C2',salesman:'ST2',items:[L1('P6',120,88),L1('P7',40,112)],rp:[{acc:'A3',amt:6000}]});
  mk('SAL',{k:1,partner:'C1',salesman:'ST1',items:[L1('P2',1,9200),L1('P5',8,130)],disAmt:40,rp:[{acc:'A1',amt:5000}]});
  mk('SALR',{k:1,partner:'C2',items:[L1('P6',5,88)],rp:[{acc:'A3',amt:440}]});
  mk('TF',{k:4,items:[L1('P3',6,0,'W1',{whTo:'W2'}),L1('P5',20,0,'W1',{whTo:'W2'})]});
  mk('OO',{k:2,biz:'other',items:[L1('P5',2,0,'W2')],note:'样品 / samples'});
  mk('REC',{k:2,partner:'C1',accs:[{acc:'A2',amt:3500,mode:'PM_bank',ref:'GCB-88201'}],hx:[]});
  mk('PAY',{k:2,partner:'S1',accs:[{acc:'A2',amt:10000,mode:'PM_bank',ref:'TT-5521'}],hx:[]});
  mk('INC',{k:3,acc:'A2',items:[{cat:'I01',amt:120,note:'存款利息'}]});
  mk('EXP',{k:2,acc:'A1',items:[{cat:'E01',amt:3000,note:'门店房租'},{cat:'E05',amt:250,note:'网络'}]});
  mk('EXP',{k:0,acc:'A1',items:[{cat:'E03',amt:180,note:'送货油费'}]});
  DB.ver++;DB.save(true)}
const BIZ_KINDS=()=>['products','partners','cat','unit','staff','account','paymode','bill','log','vehicle'];
/* 重新初始化（参照 ERP）：清空单据与基础资料，保留账号、仓库、系统参数和聊天 */
async function resetData(){if(!['chair','gm'].includes(S.me.role))throw new Error(L('只有董事长 / 总经理可以重新初始化','Only the chairman or GM can reinitialise'));
  if(DB.cloud){await rpc('bf_reset',{p_token:S.token,p_confirm:'清空'});['bill','log','products','partners','vehicle'].forEach(k=>DB.d[k]=[]);DB.outbox=DB.outbox.filter(o=>!['bill','log','products','partners','vehicle'].includes(o.k));await Sync.run(true)}
  else{['bill','log','products','partners','vehicle'].forEach(k=>DB.d[k]=[]);DB.outbox=[]}
  DB.ver++;DB.save(true);opLog('init',L('重新初始化','Reinitialise'),'');Object.keys(localStorage).filter(k=>k.startsWith('bf_notes')||k.startsWith('bf_alert')).forEach(k=>localStorage.removeItem(k))}
