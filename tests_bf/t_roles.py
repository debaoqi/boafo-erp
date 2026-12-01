# 每个职位 × 每个页面 × 中英文 × 两种手机宽度：检查报错、横向溢出、按钮文字被截断
import asyncio,json,sys
from playwright.async_api import async_playwright
ROLES=['chair','gm','ops','buyer','clerk','sales','field','keeper','acct','cashier']
CHECK=r"""(()=>{const W=innerWidth,bad=[];document.querySelectorAll('#screen *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width>0&&(r.right>W+1||r.left<-1)&&getComputedStyle(e).position!=='fixed'&&!e.closest('.hscroll,.chips,.seg,.tbl-wrap,.rtbl-wrap,[style*="overflow"]'))bad.push((e.className||e.tagName)+':'+Math.round(r.right))});
 const cut=[...document.querySelectorAll('#screen button,#screen .btn')].filter(b=>b.scrollWidth>b.clientWidth+2&&getComputedStyle(b).textOverflow!=='ellipsis').map(b=>b.innerText.slice(0,20));
 return {bad:bad.slice(0,4),cut:cut.slice(0,4),sw:document.documentElement.scrollWidth>W+1}})()"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        problems={};count=0
        for w in [360,412]:
            pg=await (await b.new_context(viewport={'width':w,'height':800},locale='zh-CN')).new_page()
            errs=[];pg.on('pageerror',lambda e:errs.append(str(e)[:150]))
            await pg.route("**/translate.googleapis.com/**",lambda r:r.abort())
            await pg.goto('http://localhost:8785/?demo=1');await pg.wait_for_timeout(2500)
            for lang in ['zh','en']:
                for role in ROLES:
                    views=await pg.evaluate(f"""(()=>{{S.lang='{lang}';S.me=(({{pw,...u}})=>u)(DB.all('users').find(u=>u.role==='{role}'));S.view='home';render(true);
                      const v=new Set(['home','work','msgs','me','bills','rpts','inv','docs','goods','partners','base','pd','setup','mgmt','perm','sys_param','oplog','importer','leave','vehicle_list']);
                      return [...v].filter(x=>V[x])}})()""")
                    for v in views:
                        errs.clear()
                        r=await pg.evaluate(f"""(()=>{{try{{S.params={{mod:'sal',type:'cus',k:'acc'}};S.view='{v}';render(true);return 'ok'}}catch(e){{return 'ERR '+e.message}}}})()""")
                        await pg.wait_for_timeout(60)
                        c=await pg.evaluate(CHECK);count+=1
                        if r!='ok' or errs or c['bad'] or c['cut'] or c['sw']:problems[f'{w}/{lang}/{role}/{v}']={'r':r,'errs':errs[:2],**c}
            # bill forms and reports for gm
            await pg.evaluate("S.me=(({pw,...u})=>u)(DB.all('users').find(u=>u.role==='gm'))")
            for lang in ['zh','en']:
                for t in ['PO','PUR','PURR','SO','SAL','SALR','TF','OI','OO','CA','REC','PAY','INC','EXP']:
                    errs.clear()
                    r=await pg.evaluate(f"(()=>{{try{{S.lang='{lang}';billNew('{t}');return 'ok'}}catch(e){{return 'ERR '+e.message}}}})()");await pg.wait_for_timeout(80)
                    c=await pg.evaluate(CHECK);count+=1
                    if r!='ok' or errs or c['bad'] or c['cut'] or c['sw']:problems[f'{w}/{lang}/bill/{t}']={'r':r,'errs':errs[:2],**c}
                for k in await pg.evaluate("Object.keys(RPT)"):
                    errs.clear()
                    r=await pg.evaluate(f"(()=>{{try{{S.lang='{lang}';go('rpt',{{id:'{k}'}});return 'ok'}}catch(e){{return 'ERR '+e.message}}}})()");await pg.wait_for_timeout(80)
                    c=await pg.evaluate(CHECK);count+=1
                    if r!='ok' or errs or c['bad'] or c['cut'] or c['sw']:problems[f'{w}/{lang}/rpt/{k}']={'r':r,'errs':errs[:2],**c}
        print('checked',count,'problems',len(problems))
        print(json.dumps(problems,ensure_ascii=False,indent=0)[:6000])
        await b.close()
asyncio.run(main())
