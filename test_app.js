// test_app.js — jsdom 端到端测试
const path = require('path');
const { JSDOM } = require('jsdom');

let failures = 0;
function check(name, cond) {
  if (!cond) {
    failures++;
    console.log('FAIL:', name);
  }
}

const INDEX_PATH = path.join(__dirname, 'index.html');

function boot() {
  return JSDOM.fromFile(INDEX_PATH, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
  }).then((dom) => {
    const w = dom.window;
    return new Promise((resolve, reject) => {
      const done = () => {
      // jsdom 未实现 scrollTo, 用空实现替代(仅测试环境需要)
      w.scrollTo = () => {};
      resolve({ dom, window: w, document: w.document });
    };
      if (w.document.readyState === 'complete') {
        done();
      } else {
        w.addEventListener('load', done);
        setTimeout(() => reject(new Error('页面加载超时')), 15000);
      }
    });
  });
}

function startRound(document) {
  document.getElementById('btn-start').click();
}

function answerChoice(window, document, correct) {
  const dbg = window.__quizDebug();
  const round = dbg.round;
  const radios = document.querySelectorAll('#choice-list input[type=radio]');
  round.choice.forEach((q, qi) => {
    const pick = correct ? q.answer : (q.answer + 1) % 4;
    radios[qi * 4 + pick].checked = true;
    radios[qi * 4 + pick].dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}

function answerFill(window, document, correct) {
  const dbg = window.__quizDebug();
  const round = dbg.round;
  const inputs = document.querySelectorAll('#fill-list input.fill-input');
  round.fill.forEach((q, qi) => {
    const ans = q.parts.filter((p) => p[0] === 'b').map((p) => p[1])[0];
    inputs[qi].value = correct ? ans : '这是一个错误的答案';
    inputs[qi].dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

async function main() {
  // ===== 场景1: 全对 → 20/20 =====
  {
    const { dom, window, document } = await boot();
    check('开始页可见', !document.getElementById('view-start').hidden);
    check('题库统计正确', document.getElementById('stat-choice').textContent === '80' &&
      document.getElementById('stat-fill').textContent === '73');
    startRound(document);
    check('刷题页可见', !document.getElementById('view-quiz').hidden);
    check('选择题卡片10张', document.querySelectorAll('#choice-list .q-card').length === 10);
    check('填空题卡片10张', document.querySelectorAll('#fill-list .q-card').length === 10);
    check('填空输入框10个', document.querySelectorAll('#fill-list input.fill-input').length === 10);
    answerChoice(window, document, true);
    answerFill(window, document, true);
    check('进度20/20', document.getElementById('progress-num').textContent === '20');
    document.getElementById('btn-submit').click();
    check('结果页可见', !document.getElementById('view-result').hidden);
    check('总分20', document.getElementById('score-total').textContent === '20');
    check('选择10分', document.getElementById('score-choice').textContent === '10');
    check('填空10分', document.getElementById('score-fill').textContent === '10');
    check('回顾20条', document.querySelectorAll('#review-list .review-item').length === 20);
    check('全部正确标记', document.querySelectorAll('#review-list .verdict.ok').length === 20);
    dom.window.close();
  }

  // ===== 场景2: 全错 → 0/20, 正确答案显示 =====
  {
    const { dom, window, document } = await boot();
    startRound(document);
    answerChoice(window, document, false);
    answerFill(window, document, false);
    document.getElementById('btn-submit').click();
    check('总分0', document.getElementById('score-total').textContent === '0');
    check('全部错误标记', document.querySelectorAll('#review-list .verdict.no').length === 20);
    check('正确答案高亮(选择)', document.querySelectorAll('#review-list .opt.solved.correct-opt').length === 10);
    check('填空正确答案填入空白', document.querySelectorAll('#review-list .fill-ans').length === 10);
    check('填空显示错误作答', document.querySelectorAll('#review-list .user-wrong-text').length === 10);
    // 验证答案真的连成了完整句子: 正确答案应出现在题干的空白位置
    const firstFillStem = document.querySelectorAll('#review-list .q-stem')[10];
    check('完整句子含答案', firstFillStem.textContent.indexOf(
      document.querySelectorAll('#review-list .fill-ans')[0].textContent) !== -1);
    document.getElementById('filter-wrong').click();
    check('错题过滤20条', document.querySelectorAll('#review-list .review-item').length === 20);
    document.getElementById('filter-all').click();
    check('全部过滤20条', document.querySelectorAll('#review-list .review-item').length === 20);
    dom.window.close();
  }

  // ===== 场景3: 只答一半 → 弹窗 → 确认提交 =====
  {
    const { dom, window, document } = await boot();
    startRound(document);
    const radios = document.querySelectorAll('#choice-list input[type=radio]');
    for (let i = 0; i < 5; i++) {
      radios[i * 4].checked = true;
      radios[i * 4].dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    check('进度5/20', document.getElementById('progress-num').textContent === '5');
    document.getElementById('btn-submit').click();
    check('弹窗出现', !document.getElementById('modal').hidden);
    document.getElementById('modal-ok').click();
    check('弹窗关闭', document.getElementById('modal').hidden);
    check('结果页可见(强制提交)', !document.getElementById('view-result').hidden);
    dom.window.close();
  }

  // ===== 场景4: 再来一轮 =====
  {
    const { dom, window, document } = await boot();
    startRound(document);
    answerChoice(window, document, true);
    answerFill(window, document, true);
    document.getElementById('btn-submit').click();
    document.getElementById('btn-again').click();
    check('再来一轮回到刷题页', !document.getElementById('view-quiz').hidden);
    check('进度归零', document.getElementById('progress-num').textContent === '0');
    check('输入框已清空', document.querySelectorAll('#fill-list input.fill-input')[0].value === '');
    dom.window.close();
  }

  // ===== 场景5: 打乱验证(选项顺序与题目顺序) =====
  {
    const { dom, window, document } = await boot();
    startRound(document);
    const dbg = window.__quizDebug();
    const round = dbg.round;
    const BANK = window.eval('QUESTION_BANK');
    const anyShuffled = round.choice.some((q) => {
      const orig = BANK.choice.find((b) => b.id === q.id).options;
      return JSON.stringify(orig) !== JSON.stringify(q.options);
    });
    check('选项顺序有打乱', anyShuffled);
    const ids = round.choice.map((q) => q.id);
    const sorted = [...ids].sort((a, b) => a - b);
    check('题目顺序有打乱', JSON.stringify(ids) !== JSON.stringify(sorted));
    dom.window.close();
  }

  // ===== 场景6: 近似变体答案判对(如30%、无空格、大小写) =====
  {
    const { dom, window, document } = await boot();
    startRound(document);
    const dbg = window.__quizDebug();
    const round = dbg.round;
    answerChoice(window, document, true);
    const inputs = document.querySelectorAll('#fill-list input.fill-input');
    round.fill.forEach((q, qi) => {
      const acc = q.accept[0][0];
      // 构造与标准答案略有差异的输入: 去空格/大小写/标点差异
      const variant = acc.replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
      inputs[qi].value = variant;
      inputs[qi].dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    document.getElementById('btn-submit').click();
    check('变体答案全部判对', document.getElementById('score-fill').textContent === '10');
    dom.window.close();
  }

  console.log(failures === 0 ? '✅ 端到端测试全部通过' : '❌ ' + failures + ' 项失败');
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('测试运行出错:', e);
  process.exit(1);
});
