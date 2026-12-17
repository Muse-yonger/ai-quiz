// quiz.js — 刷题核心逻辑(纯函数, 浏览器 / Node 通用)
(function (root, factory) {
  const mod = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = mod;
  if (root) root.QuizEngine = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Fisher-Yates 洗牌
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  // 随机抽取 n 个
  function sample(arr, n) {
    return shuffle(arr).slice(0, n);
  }

  // 生成一轮题目: nChoice 道选择题(题目顺序打乱 + 每题选项打乱) + nFill 道填空题(题目顺序打乱)
  function makeRound(bank, nChoice, nFill) {
    nChoice = nChoice == null ? 10 : nChoice;
    nFill = nFill == null ? 10 : nFill;
    const choice = sample(bank.choice, Math.min(nChoice, bank.choice.length)).map((q) => {
      const opts = shuffle(q.options);
      return {
        id: q.id,
        stem: q.stem,
        options: opts,
        answer: opts.indexOf(q.options[q.answer]), // 打乱后正确选项的下标
      };
    });
    const fill = sample(bank.fill, Math.min(nFill, bank.fill.length)).map((q) => ({
      id: q.id,
      parts: q.parts,   // [['t', 文本], ['b', 答案], ...]
      accept: q.accept, // 每个空的可接受答案列表
    }));
    return { choice, fill };
  }

  // 归一化: 转小写, 去掉所有空白与标点符号
  function normalize(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[\s\p{P}\p{S}]+/gu, '');
  }

  // 单个空判分
  function gradeBlank(user, acceptList) {
    const u = normalize(user);
    if (!u) return false;
    return (acceptList || []).some((a) => normalize(a) === u);
  }

  // 整轮判分
  // answers: { choice: [选中下标或null], fill: [[每个空的作答字符串], ...] }
  function gradeRound(round, answers) {
    const choice = round.choice.map((q, i) => {
      const picked = answers.choice[i] == null ? -1 : answers.choice[i];
      return {
        id: q.id,
        stem: q.stem,
        options: q.options,
        answer: q.answer,
        picked,
        correct: picked === q.answer,
      };
    });
    const fill = round.fill.map((q, i) => {
      const userList = answers.fill[i] || [];
      const results = [];
      q.parts.forEach((p) => {
        if (p[0] === 'b') {
          const bi = results.length;
          const user = userList[bi] == null ? '' : String(userList[bi]);
          results.push({
            user,
            answer: p[1],
            accept: q.accept[bi] || [],
            correct: gradeBlank(user, q.accept[bi]),
          });
        }
      });
      return { id: q.id, parts: q.parts, results, correct: results.every((r) => r.correct) };
    });
    const cScore = choice.filter((x) => x.correct).length;
    const fScore = fill.filter((x) => x.correct).length;
    return {
      choice,
      fill,
      cScore,
      fScore,
      total: cScore + fScore,
      full: round.choice.length + round.fill.length,
    };
  }

  return { shuffle, sample, makeRound, normalize, gradeBlank, gradeRound };
});
