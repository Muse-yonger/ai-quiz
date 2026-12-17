# -*- coding: utf-8 -*-
"""从《人工智能导论习题集.pdf》解析选择题与填空题, 输出 questions.json
PDF 中答案用红色文字(16711680)标记: 选择题标红正确选项, 填空题标红空白答案。
"""
import json
import re
import pymupdf

RED = 16711680
PDF = '人工智能导论习题集.pdf'

doc = pymupdf.open(PDF)

# ---------- 收集所有行(span 级) ----------
# 每行: {text_parts: [(text, color, x0, x1)], y}
raw_lines = []
for pno in range(len(doc)):
    d = doc[pno].get_text('dict')
    for block in d['blocks']:
        for line in block.get('lines', []):
            spans = []
            for span in line['spans']:
                spans.append((span['text'], span['color'], span['bbox'][0], span['bbox'][2]))
            if spans:
                raw_lines.append((pno, line['bbox'][1], spans))

def line_text(spans):
    return ''.join(t for t, c, x0, x1 in spans)

def line_reds(spans):
    return [(t, x0, x1) for t, c, x0, x1 in spans if c == RED]

# ---------- 切分章节 ----------
HDR = re.compile(r'^[一二三四五六七八九十]+、')
QSTART = re.compile(r'^\s*(\d+)\s*\.\s*')

sections = []          # (header, lines)
current = None
for i, (pno, y, spans) in enumerate(raw_lines):
    txt = line_text(spans).strip()
    m = HDR.match(txt)
    if m and len(txt) < 30:      # 章节标题行
        current = txt
        sections.append([current, []])
    elif current is not None:
        sections[-1][1].append(i)

sec_map = {}
for header, idxs in sections:
    sec_map[header] = [raw_lines[i] for i in idxs]

choice_lines = sec_map.get('一、选择题', [])
fill_lines = sec_map.get('二、填空题', [])

def char_expand(spans):
    """把 span 展开成 (char, x, color) 列表, x 按字符均分"""
    chars = []
    for text, color, x0, x1 in spans:
        if not text:
            continue
        w = (x1 - x0) / len(text)
        for j, ch in enumerate(text):
            chars.append((ch, x0 + j * w, color))
    return chars

def red_runs(chars):
    """返回连续红色字符的段: [(text, x0, x1)]"""
    runs = []
    cur = []
    for ch, x, color in chars:
        if color == RED:
            cur.append((ch, x))
        elif cur:
            runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    out = []
    for run in runs:
        text = ''.join(ch for ch, x in run)
        out.append((text, run[0][1], run[-1][1]))
    return out

# ---------- 解析选择题 ----------
choices = []
cur_q = None  # {num, stem_chars, option_chars: {A:[],B:[],C:[],D:[]}, red_letter}
OPTION_MARK = re.compile(r'([A-D])、')

for pno, y, spans in choice_lines:
    txt = line_text(spans)
    m = QSTART.match(txt)
    if m and int(m.group(1)) < 200:   # 新题目
        if cur_q:
            choices.append(cur_q)
        stem_chars = char_expand(spans)
        # 去掉题号前缀 "N. "
        pre_len = m.end()
        cur_q = {
            'num': int(m.group(1)),
            'stem': stem_chars[min(pre_len, len(stem_chars)):],
            'opts': {k: [] for k in 'ABCD'},
        }
    elif cur_q is None:
        continue
    # 判断是否是选项行: 用正则在整个行字符串上找 "X、" 标记
    chars = char_expand(spans)
    charstr = ''.join(ch for ch, x, c in chars)
    marks = [(mm.group(1), mm.start()) for mm in OPTION_MARK.finditer(charstr)]
    if marks:
        bounds = {}
        for letter, spos in marks:
            bounds[letter] = chars[spos][1]   # 标记字母的 x 坐标
        keys = list(bounds.keys())
        for ki, letter in enumerate(keys):
            x0 = bounds[letter]
            x1 = bounds[keys[ki + 1]] if ki + 1 < len(keys) else chars[-1][1] + 10
            seg_chars = [(ch, x, c) for ch, x, c in chars if x0 <= x < x1]
            # 去掉 "X、" 前2个字符
            for _ in range(2):
                if seg_chars and seg_chars[0][0] in 'ABCD、':
                    seg_chars.pop(0)
            cur_q['opts'][letter].extend(seg_chars)
        # 红色 → 答案: 用红色片段中点判断落在哪个选项段(忽略纯空白的红色片段)
        for rt, rx0, rx1 in line_reds(spans):
            if not rt.strip():
                continue
            mid = (rx0 + rx1) / 2
            for letter, lx in bounds.items():
                if mid >= lx:
                    cur_q['red'] = letter

if cur_q:
    choices.append(cur_q)

# 整理
choice_out = []
for q in choices:
    stem = ''.join(ch for ch, x, c in q['stem']).strip()
    stem = re.sub(r'\s+', ' ', stem)
    opts = {}
    for letter in 'ABCD':
        t = ''.join(ch for ch, x, c in q['opts'].get(letter, [])).strip()
        t = re.sub(r'\s+', ' ', t)
        opts[letter] = t
    choice_out.append({
        'id': q['num'],
        'stem': stem,
        'options': opts,
        'answer': q.get('red', ''),
    })

# ---------- 解析填空题 ----------
fills = []
cur_f = None
for pno, y, spans in fill_lines:
    txt = line_text(spans)
    m = QSTART.match(txt)
    if m and int(m.group(1)) < 200:
        if cur_f:
            fills.append(cur_f)
        chars = char_expand(spans)
        n_chars = m.end()
        # 题号前缀可能含空格, 直接按字符数切
        body = chars[min(n_chars, len(chars)):]
        cur_f = {'num': int(m.group(1)), 'chars': body}
    elif cur_f is not None:
        cur_f['chars'].extend(char_expand(spans))
if cur_f:
    fills.append(cur_f)

fill_out = []
for q in fills:
    chars = q['chars']
    runs = red_runs(chars)
    # 把非红/红段交替拆开
    parts = []   # {type: 'text'|'blank', text}
    cur_text = []
    cur_red = []
    for ch, x, color in chars:
        if color == RED:
            if cur_text:
                parts.append(('text', ''.join(cur_text)))
                cur_text = []
            cur_red.append(ch)
        else:
            if cur_red:
                parts.append(('blank', ''.join(cur_red)))
                cur_red = []
            cur_text.append(ch)
    if cur_text:
        parts.append(('text', ''.join(cur_text)))
    if cur_red:
        parts.append(('blank', ''.join(cur_red)))
    # 去除首尾空 text
    while parts and parts[0][0] == 'text' and not parts[0][1].strip():
        parts.pop(0)
    while parts and parts[-1][0] == 'text' and not parts[-1][1].strip():
        parts.pop()
    # 清理: 统一空白字符为半角空格, 答案去除首尾空白和尾随标点; text 段首尾去空白
    WS = re.compile(r'[\s  -‏  　]+')
    clean = []
    for k, t in parts:
        t = WS.sub(' ', t)
        if k == 'blank':
            t = t.strip(' 。，；、')
            if not t:
                continue
        else:
            t = t.strip()
            if not t:
                continue
        clean.append((k, t))
    # 合并相邻同类段
    merged = []
    for k, t in clean:
        if merged and merged[-1][0] == k:
            merged[-1] = (k, merged[-1][1] + t)
        else:
            merged.append((k, t))
    blanks = [t for k, t in merged if k == 'blank']
    fill_out.append({
        'id': q['num'],
        'parts': merged,
        'answers': blanks,
    })

with open('questions.json', 'w', encoding='utf-8') as f:
    json.dump({'choice': choice_out, 'fill': fill_out}, f, ensure_ascii=False, indent=1)

print(f'选择题: {len(choice_out)} 道')
print(f'填空题: {len(fill_out)} 道')
print()
print('--- 无答案标记的题目 ---')
for q in choice_out:
    if not q['answer']:
        print(f'选择 {q["id"]}: {q["stem"][:40]}')
for q in fill_out:
    if not q['answers']:
        print(f'填空 {q["id"]}: {"".join(t for k,t in q["parts"])[:40]}')
print()
print('--- 填空题预览(前15题) ---')
for q in fill_out[:15]:
    s = ''.join(('【' + t + '】') if k == 'blank' else t for k, t in q['parts'])
    print(f'{q["id"]}. {s}  → 答案: {q["answers"]}')
