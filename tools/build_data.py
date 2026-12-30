"""把整理題庫轉成網站資料（只留網站會用到、可公開的欄位）。
用法：python3 -I tools/build_data.py <02_整理題庫 資料夾> <網站資料夾>
考科由題庫資料夾的「考科設定.json」決定，網站程式不用改。
會先檢查全部題庫；有任何錯誤就列出來並停止，不動網站現有的資料。"""
import json, shutil, sys
from pathlib import Path

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
KEEP = ['id', 'exam', 'no', 'stem', 'opts', 'ans', 'void', 'img', 'group']
LETTERS = ['A', 'B', 'C', 'D']
errors = []

def read(p):
    try:
        return json.loads(p.read_text(encoding='utf-8'))
    except FileNotFoundError:
        errors.append(f'找不到檔案：{p.name}')
    except json.JSONDecodeError as e:
        errors.append(f'{p.name} 格式壞掉，第 {e.lineno} 行')

def exam_key(e):
    return [int(x) for x in e.split('-')]

def image(key, name):
    """新架構 images/<科目>/；也接受沒有分科的舊格式。"""
    return next((p for p in (SRC / 'images' / key / name, SRC / 'images' / name) if p.exists()), None)

def check_text(where, d):
    if not str(d.get('stem') or '').strip():
        errors.append(f'{where}：沒有題幹')
    opts = d.get('opts') or {}
    if sorted(opts) != LETTERS or not all(str(v or '').strip() for v in opts.values()):
        errors.append(f'{where}：選項要剛好是 A、B、C、D 四個，而且不能空白')
    ans = d.get('ans')
    if not isinstance(ans, list) or not ans or not set(ans) <= set(LETTERS):
        errors.append(f'{where}：答案不是 A～D')

def check(s, qs):
    seen, by_exam = set(), {}
    for i, q in enumerate(qs):
        where = f"{s['short']} {q.get('id') or f'第 {i + 1} 筆'}"
        missing = [k for k in KEEP if k not in q]
        if missing:
            errors.append(f"{where}：缺少欄位 {'、'.join(missing)}")
            continue
        if q['id'] in seen:
            errors.append(f'{where}：題號重複')
        seen.add(q['id'])
        by_exam.setdefault(q['exam'], []).append(q)
        check_text(where, q)
        if q.get('revised'):
            check_text(where + ' 改寫版', q['revised'])
            if not q.get('rewrite_reason'):
                errors.append(f'{where}：有改寫但沒有改寫原因')
            if not q.get('exam_tag'):
                errors.append(f'{where}：有改寫但沒有作答頁標示 exam_tag')
        if q.get('answer_changed') and not (q.get('revised') and q.get('answer_note')):
            errors.append(f'{where}：標示答案已修改，但缺少改寫版或 answer_note')
        if q['img'] and not image(s['key'], q['img']):
            errors.append(f"{where}：找不到圖片 {q['img']}")
    for e, rows in by_exam.items():
        rows.sort(key=lambda q: q['no'])
        if [q['no'] for q in rows] != list(range(1, len(rows) + 1)):
            errors.append(f"{s['short']} {e}：題號不連續")
        last, closed = None, set()
        for q in rows:
            if q['group'] != last:
                closed.add(last)
                last = q['group']
                if last and last in closed:
                    errors.append(f"{s['short']} {q['id']}：同一題組的題目沒有連在一起")
    sizes = {e: len(r) for e, r in by_exam.items()}
    if len(set(sizes.values())) > 1:
        errors.append(f"{s['short']}：各回題數不同 {sizes}")

config = read(SRC / '考科設定.json') or []
banks = {}
for s in config:
    lack = [k for k in ('key', 'short', 'name', 'stage', 'minutes', 'calc') if k not in s]
    if lack:
        errors.append(f"考科設定.json 的 {s.get('key', '某一科')} 缺少 {'、'.join(lack)}")
        continue
    path = SRC / f"{s['key']}_question_bank.json"
    if not path.exists():  # 還沒有題庫的考科：選擇頁照樣顯示，標「題庫建置中」
        continue
    bank = read(path)
    if bank:
        check(s, bank['questions'])
        banks[s['key']] = bank
if errors:
    print(f'題庫有 {len(errors)} 個問題，網站資料沒有更動：')
    print('\n'.join('- ' + e for e in errors[:50]))
    if len(errors) > 50:
        print(f'…還有 {len(errors) - 50} 個')
    sys.exit(1)

def dump(p, rows):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n', encoding='utf-8')

index = []
for s in config:
    key, rows = s['key'], []
    if key not in banks:
        index.append({**s, 'file': None, 'count': 0, 'exams': []})
        print(f"{s['short']}：題庫建置中")
        continue
    for q in banks[key]['questions']:
        r = {k: q[k] for k in KEEP}
        if q.get('revised'):
            r['revised'] = {k: q['revised'][k] for k in ('stem', 'opts', 'ans')}
            r['rewrite_reason'] = q['rewrite_reason']
            r['exam_tag'] = q['exam_tag']
            if q.get('answer_changed'):
                r['answer_changed'] = True
                r['answer_note'] = q['answer_note']
        elif q.get('current_note'):  # 有改寫版時以改寫說明為準，不放註記
            r['current_note'] = q['current_note']
        if q.get('official_note'):
            r['official_note'] = q['official_note']
        if q['img']:
            r['img'] = f"{key}/{q['img']}"
            dst = OUT / 'images' / r['img']
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(image(key, q['img']), dst)
        rows.append(r)
    exams = sorted({q['exam'] for q in rows}, key=exam_key, reverse=True)
    dump(OUT / 'data' / f'{key}.json', rows)
    index.append({**s, 'file': f'data/{key}.json', 'count': len(rows) // len(exams), 'exams': exams})
    print(f"{s['short']}：{len(rows)} 題，改寫 {sum('revised' in r for r in rows)}（答案已修改 {sum('answer_changed' in r for r in rows)}），送分或更正 {sum('official_note' in r for r in rows)}，註記 {sum('current_note' in r for r in rows)}")
dump(OUT / 'data' / 'subjects.json', index)
