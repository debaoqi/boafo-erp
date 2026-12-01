# Boafo ERP 引擎与单据流程测试（本机模式）
import asyncio,json
from playwright.async_api import async_playwright
JS=r"""
async()=>{const out={};const as=(k,v)=>out[k]=v;
const login=r=>{S.me=(({pw,...u})=>u)(DB.all('users').find(u=>u.role===r));};
login('gm');
// 1) 采购：新商品，购货单 10 @100，付款 600 → 应付增加 400
const P=DB.put('products',{id:'TP',code:'T-1',n:{zh:'测试品',en:'Test item'},unit:{zh:'个',en:'pc'},ugroup:'UG1',retail:200,wholesale:180,vip:170,purchase:100});
const S1=DB.get('partners','S2');const ap0=arBal('S2');
let b=saveBill({type:'PUR',date:today(),partner:'S2',items:[{pid:'TP',unit:'个',rate:1,qty:10,price:100,wh:'W1'}],rp:[{acc:'A1',amt:600}]});
as('pur_saved',!!b);as('stock_after_pur',qtyAt('TP','W1'));as('ap_delta',arBal('S2')-ap0);as('avg1',avgCostOf('TP'));
// 2) 第二次采购 1 箱(=12 个) @1440 （单价按箱）→ 平均成本 (1000+1440)/22
b=saveBill({type:'PUR',date:today(),partner:'S2',items:[{pid:'TP',unit:'箱',rate:12,qty:1,price:1440,wh:'W1'}],rp:[]});
as('stock_after_box',qtyAt('TP'));as('avg2',+avgCostOf('TP').toFixed(4));
// 3) 销售 5 个 → 库存 17，成本 = 5×avg2
const ar0=arBal('C1');b=saveBill({type:'SAL',date:today(),partner:'C1',items:[{pid:'TP',unit:'个',rate:1,qty:5,price:200,wh:'W1'}],fee:20,rp:[{acc:'A1',amt:500}]});
as('sale_no',b.no);as('stock_after_sale',qtyAt('TP'));as('ar_delta',arBal('C1')-ar0);const line=engine().line[b.id+':0'];as('sale_cost',+line.cost.toFixed(2));
// 4) 负库存检查
const neg=saveBill({type:'SAL',date:today(),partner:'C1',items:[{pid:'TP',unit:'个',rate:1,qty:999,price:200,wh:'W1'}]});as('neg_blocked',neg===null);
// 5) 审核后不能修改、删除；反审核后可以
checkBill(b.id,true);as('edit_checked_blocked',saveBill({...DB.get('bill',b.id),note:'x'})===null);as('del_checked_blocked',!delBill(b.id));checkBill(b.id,false);as('edit_after_uncheck',!!saveBill({...DB.get('bill',b.id),note:'changed'}));
// 6) 收款单核销该销货单剩余 520
const left=settleOf(bc_(b.id)).left;as('left_before',left);const r=saveBill({type:'REC',date:today(),partner:'C1',accs:[{acc:'A2',amt:left+100,mode:'PM_bank',ref:'X1'}],hx:[{bill:b.id,amt:left}]});
as('rec_saved',!!r);as('settle_after',settleOf(bc_(b.id)).st);as('rec_advance',bc_(r.id).advance);as('ar_after_rec',arBal('C1')-ar0);
const over=saveBill({type:'REC',date:today(),partner:'C1',accs:[{acc:'A2',amt:50}],hx:[{bill:b.id,amt:50}]});as('over_settle_blocked',over===null);
as('del_settled_blocked',!delBill(b.id));
// 7) 订单：销货订单 3 个 → 生成销货单 2 个 → 部分出库
const so=saveBill({type:'SO',date:today(),partner:'C2',items:[{pid:'TP',unit:'个',rate:1,qty:3,price:180}]});as('so_status0',orderStatus(bc_(so.id)));
const s2=saveBill({type:'SAL',date:today(),partner:'C2',src:so.id,items:[{pid:'TP',unit:'个',rate:1,qty:2,price:180,wh:'W1',srcLine:0}]});as('so_status1',orderStatus(bc_(so.id)));as('so_left',orderLeft(bc_(so.id),0));
// 8) 调拨 4 个到 W2
saveBill({type:'TF',date:today(),items:[{pid:'TP',unit:'个',rate:1,qty:4,wh:'W1',whTo:'W2'}]});as('tf_w1',qtyAt('TP','W1'));as('tf_w2',qtyAt('TP','W2'));as('tf_total',qtyAt('TP'));
const tfbad=saveBill({type:'TF',date:today(),items:[{pid:'TP',unit:'个',rate:1,qty:1,wh:'W1',whTo:'W1'}]});as('tf_same_blocked',tfbad===null);
// 9) 盘点：W2 实盘 3（系统 4）→ 盘亏 1
S.pd={wh:'W2',cat:'all',real:{TP:3},hideZero:true};S.view='pd';pdGenerate();as('pd_loss_bill',bills('OO').some(x=>x.biz==='loss'&&x.items[0].pid==='TP'&&+x.items[0].qty===1));as('after_pd_w2',qtyAt('TP','W2'));
// 10) 成本调整 +110
const v0=stockValue('TP');saveBill({type:'CA',date:today(),items:[{pid:'TP',wh:'W1',amount:110}]});as('ca_delta',+(stockValue('TP')-v0).toFixed(2));
// 11) 其他支出 → 账户余额
const a0=accBal('A1');saveBill({type:'EXP',date:today(),acc:'A1',items:[{cat:'E01',amt:300,note:'rent'}]});as('exp_acc_delta',accBal('A1')-a0);
// 12) 删除未审核单据后库存恢复
const t0=qtyAt('TP');const d=saveBill({type:'OI',biz:'other',date:today(),items:[{pid:'TP',unit:'个',rate:1,qty:7,price:90,wh:'W1'}]});const t1=qtyAt('TP');delBill(d.id);as('oi_add_then_del',[t1-t0,qtyAt('TP')-t0]);
// 13) 权限：外勤不能审核；采购不能开销货单
login('field');as('field_can_check_sal',canBill('SAL','check'));as('field_can_add_sal',canBill('SAL','add'));
login('buyer');as('buyer_can_add_sal',canBill('SAL','add'));as('buyer_can_add_pur',canBill('PUR','add'));
login('cashier');as('cashier_rec',canBill('REC','add'));as('cashier_cost',can('cost'));
login('gm');
// 14) 全部报表可运行，统计行数
const rr={};for(const [k,R] of Object.entries(RPT)){S.rf={r:'all',from:'',to:'',partner:k.includes('stmt')?(k==='cus_stmt'?'C1':'S2'):'',pid:'',wh:'',acc:'',staff:'',cat:'',ptype:'',detail:true};try{const x=R.run(S.rf,'0000-00-00','9999-12-31');rr[k]=x.rows.length}catch(e){rr[k]='ERR '+e.message}}as('reports',rr);
// 15) 往来欠款表 C1 = arBal
S.rf={r:'all',ptype:''};const deb=RPT.debt.run(S.rf,'0000-00-00',today());const c1=deb.rows.find(x=>x.c[1]===nmP(DB.get('partners','C1').n));as('debt_c1_match',c1&&Math.abs(c1.c[3]-arBal('C1'))<0.01);
// 16) 库存余额表合计 = 引擎库存
const ib=RPT.inv_bal.run({},'0000-00-00',today());const tp=ib.rows.find(x=>x.c[0]==='T-1');as('invbal_tp',tp?tp.c[tp.c.length-2]:null);as('engine_tp',+qtyAt('TP').toFixed(4));
// 17) 现金银行报表期末 = 账户余额
const cr=RPT.cash.run({acc:'A1'},'0000-00-00','9999-12-31');as('cash_end',cr.rows[cr.rows.length-1].c[8]);as('acc_A1',accBal('A1'));
return out}
"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await (await b.new_context(viewport={'width':390,'height':844},locale='zh-CN')).new_page()
        errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.route("**/translate.googleapis.com/**",lambda r:r.abort())
        await pg.goto('http://localhost:8785/?demo=1');await pg.wait_for_timeout(2500)
        r=await pg.evaluate(JS)
        print(json.dumps(r,ensure_ascii=False,indent=1));print('ERRORS',errs[:5])
        await b.close()
asyncio.run(main())
