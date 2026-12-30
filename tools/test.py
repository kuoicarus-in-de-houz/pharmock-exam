import sys,json,threading,functools,http.server,re
from playwright.sync_api import sync_playwright
H=functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=sys.argv[2])
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8123),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
U='http://127.0.0.1:8123/'
def ok(c,m): print('OK ' if c else 'FAIL',m)
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome');pg=b.new_page(viewport={'width':1180,'height':800})
    errs=[];pg.on('response',lambda r:r.status>=400 and print(r.status,r.url));pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:m.type=='error' and errs.append(m.text))
    pg.clock.install();pg.goto(U);A=lambda a:pg.click(f'[data-act={a}] >> nth=0')
    shot=lambda n,**k:pg.screenshot(path=f'shots/{n}.png',**k)
    pg.wait_for_selector('#sel');pg.check('[value=ph5]');pg.select_option('[name=exam]','108-1');shot('00')
    A('toLogin');pg.click('[data-key=A]');pg.evaluate("document.querySelector('#sid').focus()");pg.keyboard.type('b12');ok(pg.input_value('#sid')=='AB12','keyboard+upper '+pg.input_value('#sid'));shot('01')
    pg.press('#sid','Enter');shot('02');A('toScore');shot('03');A('toWait');pg.wait_for_selector('.wait');shot('04')
    A('rules');shot('rules');pg.click('dialog [data-act=close]')
    A('practice');ok('練習科目A' in pg.inner_text('.head'),'practice');pg.select_option('#jump','12');ok(pg.locator('.q').count()==3,'practice group 3');shot('practice')
    A('leavePractice');pg.clock.fast_forward(121000);pg.wait_for_selector('.mk');ok(pg.locator('[data-act=end]').count()==0,'no end btn at start');shot('05')
    ok(pg.inner_text('#clock').startswith('01:'),'clock '+pg.inner_text('#clock'))
    pg.select_option('#jump','66');pg.check('input[name=mark][value="2"]')
    for n,k in [(66,'C'),(67,'B'),(68,'A')]: pg.check(f'input[name=a{n}][value={k}]')
    ok(pg.inner_text('#dn')=='3','count');A('clear');ok(pg.inner_text('#dn')=='2','clear');pg.check('input[name=a68][value=A]')
    ok('改寫自 108 年第 1 次第 68 題' in pg.inner_text('#q68'),'rewrite tag');ok('改寫原因' not in pg.inner_text('#app'),'no leak')
    pg.click('#q66 [data-z="1"]');pg.click('#q66 [data-z="1"]');ok('200' in pg.inner_text('#q66 h3'),'zoom');shot('zoom');pg.click('#q66 [data-z="0"]')
    pg.reload();pg.wait_for_selector('#q68');ok(pg.inner_text('#dn')=='3','resume after reload')
    pg.clock.fast_forward(45*60000);pg.wait_for_selector('[data-act=end]');shot('07',full_page=True)
    A('browse');ok(pg.locator('.m2').count()==3,'mark group');shot('08');pg.click('[data-go="66"]')
    A('next');ok(pg.input_value('#jump')=='69','next skips group')
    A('end');shot('09');A('end2');shot('10');A('submit');shot('11');print(pg.inner_text('.n'))
    A('review');shot('12',full_page=True);pg.click('[data-go="68"]');ok('改寫說明' in pg.inner_text('#q68') and '原因' in pg.inner_text('#q68'),'rewrite in review');shot('13',full_page=True)
    A('review');A('filter');ok(pg.locator('.grid button').count()==78,'wrong only %d'%pg.locator('.grid button').count());A('home')
    st=pg.evaluate("localStorage.getItem('pharm-mock-exam-v1')");ok('AB12' not in st,'id not stored')
    # all papers: full marks & page render
    raw={k:json.load(open(f'{sys.argv[1]}/{k}_question_bank.json',encoding='utf-8'))['questions'] for k in ('ph4','ph5','ph6')}
    bad=0;fullbad=[]
    for s in raw:
        for e in sorted({q['exam'] for q in raw[s]}):
            r=pg.evaluate("""async([s,e])=>{S.sel={subj:s,kind:'past',exam:e,end:'free'};await openPaper();S.main=fresh();S.startAt=Date.now();S.endAt=Date.now()+9e7;S.view='exam';
              const blank=score();let miss=[];
              for(const q of paper.items){S.main.cur=q.n;render();for(const i of document.querySelectorAll('.qb img')){await i.decode().catch(()=>miss.push(q.n))}
                const t=document.querySelector('#q'+q.n).textContent;if(/<\\/?su[pb]>|undefined|\\[object/.test(t))miss.push(q.n);S.main.ans[q.n]=q.ans.at(-1)}
              const full=score();S.view='one';for(const q of paper.items){S.main.cur=q.n;render()}
              return{n:paper.items.length,free:blank.right,full,miss,stems:paper.items.map(q=>q.stem),groups:paper.pages.filter(p=>p.length>1).length}}""",[s,e])
            src=[q for q in raw[s] if q['exam']==e]
            if r['miss'] or r['full']['pts']!='100.00' or r['stems']!=[(q['revised'] or q)['stem'] for q in src] or r['free']!=sum(q['void'] and not q['revised'] for q in src) or r['groups']!=len({q['group'] for q in src if q['group']}): fullbad.append((s,e,r['miss'],r['full'],r['free']))
    ok(not fullbad,f'60 papers {fullbad[:3]}')
    # 新欄位：作答頁只顯示 exam_tag；檢討頁顯示修改原因、送分說明，且不重複
    for s in raw:
        res=[]
        for e in sorted({q['exam'] for q in raw[s]}):
            res+=pg.evaluate("""async([s,e])=>{S.sel={subj:s,kind:'past',exam:e,end:'free'};await openPaper();S.main=fresh();S.startAt=Date.now();S.endAt=Date.now()+9e7;const o=[];
              const T=q=>{S.main.cur=q.n;render();return document.querySelector('#q'+q.n).textContent};
              for(const q of paper.items){S.view='exam';const a=T(q);S.view='one';o.push([q.raw.id,a,T(q)])}return o}""",[s,e])
        by={q['id']:q for q in raw[s]};plain=lambda t:re.sub(r'</?su[pb]>','',t);n=dict(tag=0,chg=0,off=0,note=0);bad=[]
        for i,a,r in res:
            q=by[i];rv=q['revised'];c=q.get('answer_changed')
            if rv: n['tag']+=1; bad+=[(i,'tag')]*(a.count(q['exam_tag'])!=1)
            elif '改寫自' in a or '答案已修改' in a: bad.append((i,'extra tag'))
            if ('答案已修改' in a)!=bool(c): bad.append((i,'changed'))
            for w in ('考選部','修改後答案','改寫原因','現行建議註記','正確答案','給分'):
                if w in a and w not in plain((rv or q)['stem']+''.join((rv or q)['opts'].values())): bad.append((i,'leak '+w))
            if c: n['chg']+=1; bad+=[(i,'note')]*(not all(plain(l) in r for l in q['answer_note'].split(chr(10))) or '改寫原因：' in r)
            elif rv: bad+=[(i,'reason')]*(('改寫原因：'+plain(q['rewrite_reason'])) not in r)
            if q.get('official_note'): n['off']+=1; bad+=[(i,'official')]*(r.count(q['official_note'])!=1)
            elif '送分／更正' in r: bad.append((i,'extra official'))
            if q.get('current_note') and not rv: n['note']+=1; bad+=[(i,'current')]*(plain(q['current_note']).replace(chr(10),'') not in r)
        ok(not bad,f'{s} new fields {n} {bad[:5]}')
    # practice mode + timeout
    pg.evaluate("ACT.home()");pg.check('[value=ph6]');pg.check('[value=free]');ok('50 題，考試時間 60 分鐘' in pg.inner_text('.tip'),'ph6 60min')
    pg.select_option('[name=exam]','115-1');A('toLogin');A('toCheck');A('toScore');A('toWait');pg.wait_for_selector('.wait');A('startNow');ok(pg.locator('[data-act=end]').count()==1,'free end');ok('(2分)' in pg.inner_text('#q1 h3'),'2 pts')
    pg.clock.fast_forward(3601000);pg.wait_for_selector('.res');ok(True,'timeout submit')
    # quit, mobile
    pg.evaluate("ACT.home()");pg.evaluate("(async()=>{S.sel={subj:'ph4',kind:'past',exam:'113-1',end:'free'};await openPaper();S.main=fresh();start();moveTo(31)})()");pg.wait_for_selector('#q31');shot('06',full_page=True)
    A('quit');pg.click('dialog [data-act=quitYes]');ok(pg.locator('#sel').count()==1,'quit')
    pg.set_viewport_size({'width':375,'height':740})
    for v in ['select','login','check','score']:
        pg.evaluate(f"go('{v}')");shot('m_'+v);w=pg.evaluate("document.documentElement.scrollWidth");ok(w<=375,f'mobile {v} {w}')
    pg.evaluate("(async()=>{S.sel={subj:'ph5',kind:'past',exam:'108-1',end:'free'};await openPaper();S.waitUntil=Date.now()+99999;go('wait')})()");pg.wait_for_selector('.wait')
    for v in ['wait','exam','browse','end1','result','review','one']:
        pg.evaluate(f"S.startAt=S.startAt||Date.now();S.endAt=Date.now()+5e6;S.main.cur=67;go('{v}')");shot('m_'+v);w=pg.evaluate("document.documentElement.scrollWidth");ok(w<=375,f'mobile {v} {w}')
    print('errors',errs)
