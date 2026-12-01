# Boafo 云端权限测试：以 anon 身份调用 RPC，检查权限矩阵、审核锁定、可见性、推送队列、导入
import json, psycopg2, sys
DB=sys.argv[1] if len(sys.argv)>1 else 'bf'
def rpc(fn,**a):
    c=psycopg2.connect(host='/tmp',port=5444,user='postgres',dbname=DB);c.autocommit=True;cur=c.cursor();cur.execute('set role anon')
    try:
        cur.execute(f"select {fn}({','.join(k+':=%s' for k in a)})",[json.dumps(v) if isinstance(v,(dict,list)) else v for v in a.values()]);return cur.fetchone()[0]
    finally:c.close()
def err(fn,**a):
    try:rpc(fn,**a);return None
    except Exception as e:return str(e).split('\n')[0]
def sql(q):
    c=psycopg2.connect(host='/tmp',port=5444,user='postgres',dbname=DB);c.autocommit=True;cur=c.cursor();cur.execute(q)
    r=cur.fetchall() if cur.description else None;c.close();return r
ok=0
def chk(c,m):
    global ok
    assert c,m;ok+=1
T={r:rpc('bf_login',p_pw='pw1234',p_role=r,p_device='t-'+r)['token'] for r in ['chair','keeper','sales','clerk']}
chk('error' in rpc('bf_login',p_pw='bad',p_role='keeper',p_device='x'),'wrong pw')
UID={r:sql(f"select id from bf_users where role='{r}' order by created_at limit 1")[0][0] for r in ['chair','keeper','sales','clerk']}
OWN={}
def bill(i,t,**k):
    by=OWN.setdefault(i,k.pop('_by',None))
    d={'id':i,'type':t,'no':i,'date':'2026-12-01','items':[{'pid':'P1','qty':1,'price':10,'wh':'W1'}],'u':k.pop('u',1),**k}
    if by:d['by']=by
    return {'k':'bill','id':i,'d':d}
# keeper: no PUR add, has OI add
chk(err('bf_push',p_token=T['keeper'],p_ops=[bill('B1','PUR')]) is not None,'keeper PUR denied')
chk(rpc('bf_push',p_token=T['keeper'],p_ops=[bill('B2','OI')])['ok']==1,'keeper OI ok')
chk(err('bf_push',p_token=T['keeper'],p_ops=[bill('B3','OI',checked=True)]) is not None,'cannot add checked')
# clerk: PUR add ok, but no check
chk(rpc('bf_push',p_token=T['clerk'],p_ops=[bill('B4','PUR',_by=UID['clerk'])])['ok']==1,'clerk PUR add')
chk(err('bf_push',p_token=T['clerk'],p_ops=[bill('B4','PUR',checked=True,checkBy='x',u=2)]) is not None,'clerk cannot check')
# check by chair, then edit locked
chk(rpc('bf_push',p_token=T['chair'],p_ops=[bill('B4','PUR',checked=True,checkBy='U1',u=3)])['ok']==1,'chair check')
chk(err('bf_push',p_token=T['chair'],p_ops=[bill('B4','PUR',checked=True,checkBy='U1',u=4,note='x')]) is not None,'checked locked')
chk(err('bf_push',p_token=T['chair'],p_ops=[bill('B4','PUR',checked=True,checkBy='U1',u=5,**{'del':True})]) is not None,'checked cannot delete')
chk(rpc('bf_push',p_token=T['chair'],p_ops=[bill('B4','PUR',checked=False,u=6)])['ok']==1,'uncheck')
# retry idempotent
chk(rpc('bf_push',p_token=T['chair'],p_ops=[bill('B4','PUR',checked=False,u=6)])['ok']==1,'retry ok')
# type change denied
chk(err('bf_push',p_token=T['chair'],p_ops=[bill('B4','SAL',u=7)]) is not None,'type change denied')
# visibility: sales cannot see PUR/OI, can see own SO
chk(rpc('bf_push',p_token=T['sales'],p_ops=[bill('B5','SO')])['ok']==1,'sales SO')
rows=rpc('bf_pull',p_token=T['sales'],p_since=0)['rows']
ids={r['d']['id'] for r in rows if r['k']=='bill'}
chk(ids=={'B5'},'sales sees only SO: %s'%ids)
rows=rpc('bf_pull',p_token=T['keeper'],p_since=0)
chk({r['d']['id'] for r in rows['rows'] if r['k']=='bill'}>={'B2','B4'},'keeper sees PUR(q)+OI')
chk(len(rows['users'])>=4,'users list')
# by forced to sender
chk(sql("select d->>'by' from bf_docs where k='bill' and id='B5'")[0][0]==sql("select id from bf_users where role='sales'")[0][0],'by forced')
# settings: keeper cannot change; plan preserved for chair
chk(err('bf_push',p_token=T['keeper'],p_ops=[{'k':'settings','id':'app','d':{'id':'app','u':10**14}}]) is not None,'keeper settings denied')
rpc('bf_push',p_token=T['chair'],p_ops=[{'k':'settings','id':'app','d':{**sql("select d from bf_docs where k='settings'")[0][0],'plan':{'limit':99},'perm':{'keeper':{'pur':'q,add'}},'u':10**14}}])
chk(sql("select d->'plan'->>'limit' from bf_docs where k='settings'")[0][0]=='3','plan preserved')
# custom perm now lets keeper add PUR (keeper has position? user U2 has no pos -> role key)
chk(rpc('bf_push',p_token=T['keeper'],p_ops=[bill('B6','PUR')])['ok']==1,'custom perm applied')
chk(err('bf_push',p_token=T['keeper'],p_ops=[bill('B7','OI')]) is not None,'custom perm removes OI')
# push queue: new bill notifies checkers; check notifies maker
n=sql("select recipients from bf_push_events where event_key like 'bill:B6:%'")
chk(n and sql("select id from bf_users where role='chair'")[0][0] in n[0][0],'checker notified')
# product perms
chk(err('bf_push',p_token=T['sales'],p_ops=[{'k':'products','id':'PX','d':{'id':'PX','n':{'zh':'x'},'u':1}}]) is not None,'sales no product add')
chk(rpc('bf_push',p_token=T['chair'],p_ops=[{'k':'products','id':'PX','d':{'id':'PX','n':{'zh':'x'},'u':1}}])['ok']==1,'chair product')
# users kind never writable
chk(err('bf_push',p_token=T['chair'],p_ops=[{'k':'users','id':'U9','d':{'id':'U9'}}]) is not None,'users rejected')
# chat privacy
rpc('bf_push',p_token=T['chair'],p_ops=[{'k':'chat','id':'CH1','d':{'id':'CH1','mem':[sql("select id from bf_users where role='chair'")[0][0]],'u':1}},{'k':'msg','id':'M1','d':{'id':'M1','ch':'CH1','text':'hi','u':1}}])
chk(not any(r['k'] in('chat','msg') and r['d']['id'] in('CH1','M1') for r in rpc('bf_pull',p_token=T['sales'],p_since=0)['rows']),'chat private')
# head, positions, reset
chk(rpc('bf_head',p_token=T['sales'])>0 and rpc('bf_head',p_token='nope')==-1,'head')
chk(rpc('bf_positions')[0]['id']=='POS1','positions')
chk(err('bf_reset',p_token=T['keeper'],p_confirm='清空') is not None,'keeper no reset')
# imported user keeps old password, change pw works
chk(err('bf_change_pw',p_token=T['clerk'],p_old='pw1234',p_new='newpass1') is None,'change pw')
chk('token' in rpc('bf_login',p_pw='newpass1',p_role='clerk',p_device='t2'),'login new pw')
# admin user create
r=rpc('bf_admin_user',p_token=T['chair'],p_user={'code':'444444-2','name':'库管2'},p_pw='abcdef')
chk(any(u['code']=='444444-2' and u['role']=='keeper' for u in r['users']),'admin create')
# direct table access denied for anon
chk(err('bf_me_row',p_token=T['chair']) is not None,'internal fn hidden')
print('SQL tests passed:',ok)
rpc('bf_push',p_token=T['chair'],p_ops=[bill('D1','PUR',no='CG001'),bill('D2','PUR',no='CG001')])
chk(sql("select d->>'no' from bf_docs where id='D2'")[0][0]=='CG001-2','dup number suffixed')
print('dup ok',ok)
