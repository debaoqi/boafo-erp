# 两台设备通过本地模拟云端（shim）协作：库管开单 → 董事长审核 → 库管看到已审核且被锁定；销售看不到库存单
import asyncio,sys
from playwright.async_api import async_playwright
URL='http://localhost:8786/'
async def dev(b,role):
    pg=await (await b.new_context(viewport={'width':390,'height':844},locale='zh-CN')).new_page()
    errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.route("**/translate.googleapis.com/**",lambda r:r.abort())
    await pg.goto(URL);await pg.wait_for_timeout(2500)
    await pg.evaluate(f"(async()=>{{await login('pw1234',true,'{role}');afterLogin()}})()");await pg.wait_for_timeout(2500)
    return pg,errs
async def sync(pg):
    await pg.evaluate("Sync.run()");await pg.wait_for_timeout(1500)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        k,ke=await dev(b,'keeper');c,ce=await dev(b,'chair');s,se=await dev(b,'sales')
        print('cloud',await k.evaluate("DB.cloud"),'me',await k.evaluate("S.me.role"),'products',await k.evaluate("DB.all('products').length"),'stockP1',await k.evaluate("qtyAt('P1','W1')"))
        r=await k.evaluate("(()=>{const b=saveBill({type:'OI',biz:'gain',date:today(),items:[{pid:'P1',unit:'袋',rate:1,qty:5,price:80,wh:'W1'}]});return b&&b.id})()")
        print('keeper OI',r);await sync(k);print('outbox',await k.evaluate("DB.outbox.length"),'err',await k.evaluate("S.syncErr"))
        await sync(c);print('chair sees',await c.evaluate(f"!!DB.get('bill','{r}')"),'todo',await c.evaluate("erpTodo().n"))
        await c.evaluate(f"checkBill('{r}',true)");await sync(c);print('chair err',await c.evaluate("S.syncErr"))
        await sync(k);print('keeper sees checked',await k.evaluate(f"DB.get('bill','{r}').checked"),'stock',await k.evaluate("qtyAt('P1','W1')"))
        # keeper forging an edit of a checked bill directly -> server rejects
        await k.evaluate(f"DB.put('bill',{{...DB.get('bill','{r}'),note:'hack'}})");await sync(k);print('forged edit err:',(await k.evaluate("S.syncErr") or '')[:60])
        await sync(s);print('sales sees OI',await s.evaluate(f"!!DB.get('bill','{r}')"),'sales bills',await s.evaluate("DB.all('bill').length"))
        # sales SO -> notifies
        so=await s.evaluate("(()=>{const b=saveBill({type:'SO',date:today(),partner:'C1',items:[{pid:'P1',unit:'袋',rate:1,qty:2,price:110,wh:'W1'}]});return b&&b.id})()");await sync(s)
        print('sales SO',so,await s.evaluate("S.syncErr"))
        await c.evaluate("go('home')");await sync(c);await c.wait_for_timeout(500);await c.screenshot(path='/tmp/bfc_home.png')
        print('errors',ke[:3],ce[:3],se[:3])
        await b.close()
asyncio.run(main())
