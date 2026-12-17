# -*- coding: utf-8 -*-
"""由 questions.json 生成 questions.js 题库文件"""
import json

d = json.load(open('questions.json', encoding='utf-8'))

# 部分填空题的额外可接受答案(判分更宽松)
FILL_EXTRA = {
    13: ['赫布规则', 'Hebb'],           # 赫布
    14: ['30'],                          # 30%
    19: ['McCarthy'],                    # 麦卡锡
    20: ['模型结构', '模型参数'],         # 模型结构/参数
    23: ['开发者', '使用者', '开发者与使用者', '开发者或使用者'],  # 开发者 / 使用者
    36: ['高通滤波', '锐化处理'],         # 高通滤波/锐化处理
    69: ['三维重建', '3D重建'],          # 3D 重建
}

def accept_list(qid, answer):
    acc = [answer]
    acc += FILL_EXTRA.get(qid, [])
    # 含 / 的答案拆分, 各部分也可接受
    if '/' in answer:
        for part in answer.split('/'):
            part = part.strip()
            if part and part not in acc:
                acc.append(part)
    # 去重
    seen, out = set(), []
    for a in acc:
        if a not in seen:
            seen.add(a)
            out.append(a)
    return out

out = []
out.append('// 题库数据: 由 generate_js.py 从《人工智能导论习题集.pdf》自动生成')
out.append('// 选择题: 80 道 | 填空题: 73 道')
out.append('const QUESTION_BANK = {')

out.append('  choice: [')
for q in d['choice']:
    opts = [q['options'][k] for k in 'ABCD']
    ans = 'ABCD'.index(q['answer'])
    stem = q['stem']
    out.append(f"    {{ id: {q['id']}, stem: {json.dumps(stem, ensure_ascii=False)}, options: {json.dumps(opts, ensure_ascii=False)}, answer: {ans} }},")
out.append('  ],')

out.append('  fill: [')
for q in d['fill']:
    parts = [['t' if k == 'text' else 'b', t] for k, t in q['parts']]
    accepts = []
    for i, ans in enumerate(q['answers']):
        accepts.append(accept_list(q['id'], ans))
    out.append(f"    {{ id: {q['id']}, parts: {json.dumps(parts, ensure_ascii=False)}, accept: {json.dumps(accepts, ensure_ascii=False)} }},")
out.append('  ]')
out.append('};')
out.append('')
out.append("if (typeof module !== 'undefined' && module.exports) module.exports = QUESTION_BANK;")
out.append('')

with open('questions.js', 'w', encoding='utf-8') as f:
    f.write('\n'.join(out))
print('questions.js 生成完成')
