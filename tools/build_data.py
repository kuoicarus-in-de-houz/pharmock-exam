"""把題庫 JSON 轉成網站資料檔（只留網站會用到、可公開的欄位）。
用法：python3 -I build_data.py <02_整理題庫 資料夾> <網站資料夾>
圖片按科目放在 images/<科目代號>/，因為不同科目可能有同名圖片。
新增考科：在 SUBJECTS 加一筆，再執行一次即可，網站程式不用改。"""
import json, shutil, sys
from pathlib import Path
SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
SUBJECTS = [
    dict(key='ph4', short='藥學（四）', stage='二階', minutes=90, calc=False),
    dict(key='ph5', short='藥學（五）', stage='二階', minutes=90, calc=False),
    dict(key='ph6', short='藥學（六）', stage='二階', minutes=60, calc=False),
]
KEEP = ['id', 'exam', 'no', 'stem', 'opts', 'ans', 'void', 'img', 'group']
def dump(p, rows):
    p.write_text('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n', encoding='utf-8')
index = []
for s in SUBJECTS:
    bank = json.loads((SRC / f"{s['key']}_question_bank.json").read_text(encoding='utf-8'))
    rows = []
    for q in bank['questions']:
        r = {k: q[k] for k in KEEP}
        if q.get('revised'):
            r['revised'] = {k: q['revised'][k] for k in ('stem', 'opts', 'ans')}
            r['rewrite_reason'] = q['rewrite_reason']
        elif q.get('current_note'):  # 有改寫版時以改寫說明為準，不放註記
            r['current_note'] = q['current_note']
        if q['img']:
            r['img'] = f"{s['key']}/{q['img']}"
            src, dst = SRC / 'images' / r['img'], OUT / 'images' / r['img']
            if not src.exists():  # 題庫聊天室交付的舊格式：圖片沒有分科
                src = SRC / 'images' / q['img']
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(src, dst)
        rows.append(r)
    exams = sorted({q['exam'] for q in rows}, key=lambda e: [int(x) for x in e.split('-')], reverse=True)
    sizes = {sum(q['exam'] == e for q in rows) for e in exams}
    assert len(sizes) == 1, (s['key'], sizes)
    assert len({q['id'] for q in rows}) == len(rows)
    dump(OUT / 'data' / f"{s['key']}.json", rows)
    index.append({**s, 'name': bank['subject'], 'file': f"data/{s['key']}.json", 'count': sizes.pop(), 'exams': exams})
    print(s['key'], len(rows), '題，改寫', sum('revised' in r for r in rows))
dump(OUT / 'data' / 'subjects.json', index)
