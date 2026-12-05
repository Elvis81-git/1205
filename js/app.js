/**
 * 資訊科技 線上正式測驗系統 - 主程式邏輯
 * 支援離線直接開啟（file://）與靜態網站部署
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'it_formal_exam_session_v1';
  const LETTERS = ['A', 'B', 'C', 'D'];
  const CHAPTER_ORDER = ['ch1', 'ch2', 'ch3', 'ch4'];

  const BANK = Array.isArray(window.EXAM_QUESTION_BANK) ? window.EXAM_QUESTION_BANK : [];
  const CHAPTER_META = window.EXAM_CHAPTER_META || {};

  // 應用程式狀態
  const state = {
    presetCount: 40,
    presetMinutes: 40,
    session: null,      // 進行中測驗
    result: null,       // 已交卷結果
    reviewFilter: 'all',
    timerHandle: null
  };

  // DOM 參照
  const dom = {
    views: {
      lobby: document.getElementById('view-lobby'),
      exam: document.getElementById('view-exam'),
      result: document.getElementById('view-result')
    },
    // Lobby
    loginForm: document.getElementById('login-form'),
    inputClass: document.getElementById('student-class'),
    inputSeat: document.getElementById('student-seat'),
    inputName: document.getElementById('student-name'),
    presetBtns: document.querySelectorAll('#exam-presets .preset-btn'),
    formError: document.getElementById('form-error'),
    totalBankCount: document.getElementById('total-bank-count'),
    bankSummary: document.getElementById('bank-summary'),

    // Exam
    examStudentInfo: document.getElementById('exam-student-info'),
    examProgressText: document.getElementById('exam-progress-text'),
    examProgressBar: document.getElementById('exam-progress-bar'),
    timerPill: document.getElementById('timer-pill'),
    timerDisplay: document.getElementById('timer-display'),
    btnSubmitTop: document.getElementById('btn-submit-top'),
    btnSubmitSidebar: document.getElementById('btn-submit-sidebar'),
    tabWarningBanner: document.getElementById('tab-warning-banner'),
    tabLeaveCount: document.getElementById('tab-leave-count'),
    btnCloseBanner: document.getElementById('btn-close-banner'),
    sidebarLeaveCount: document.getElementById('sidebar-leave-count'),

    qNumber: document.getElementById('q-number'),
    qChapterTag: document.getElementById('q-chapter-tag'),
    btnFlag: document.getElementById('btn-flag-question'),
    qStem: document.getElementById('q-stem'),
    qExtra: document.getElementById('q-extra'),
    qOptions: document.getElementById('q-options'),
    btnPrev: document.getElementById('btn-prev'),
    btnNext: document.getElementById('btn-next'),
    sheetStats: document.getElementById('sheet-stats'),
    sheetGrid: document.getElementById('answer-sheet-grid'),

    // Modal
    submitModal: document.getElementById('submit-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalMessage: document.getElementById('modal-message'),
    modalUnanswered: document.getElementById('modal-unanswered'),
    btnCancelSubmit: document.getElementById('btn-cancel-submit'),
    btnConfirmSubmit: document.getElementById('btn-confirm-submit'),

    // Result
    resultStudentLine: document.getElementById('result-student-line'),
    scoreBox: document.getElementById('score-box'),
    resultScore: document.getElementById('result-score'),
    resultGrade: document.getElementById('result-grade'),
    metricCorrect: document.getElementById('metric-correct'),
    metricDuration: document.getElementById('metric-duration'),
    metricSubmitted: document.getElementById('metric-submitted'),
    metricLeaves: document.getElementById('metric-leaves'),
    metricCode: document.getElementById('metric-code'),
    chapterBars: document.getElementById('chapter-bars'),
    reviewFilters: document.querySelectorAll('#review-filters .filter-btn'),
    reviewList: document.getElementById('review-list'),
    btnDownloadPng: document.getElementById('btn-download-png'),
    btnDownloadCsv: document.getElementById('btn-download-csv'),
    btnPrint: document.getElementById('btn-print'),
    btnRetake: document.getElementById('btn-retake')
  };

  // =========================================================================
  // 工具函式
  // =========================================================================
  function shuffle(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMMSS(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function formatDateTime(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    const hh = String(dateObj.getHours()).padStart(2, '0');
    const mm = String(dateObj.getMinutes()).padStart(2, '0');
    const ss = String(dateObj.getSeconds()).padStart(2, '0');
    return `${y}/${m}/${d} ${hh}:${mm}:${ss}`;
  }

  function formatScore(score) {
    return Number.isInteger(score) ? String(score) : score.toFixed(1);
  }

  // 簡易確定性雜湊，用於成績單驗證碼
  function generateVerificationCode(payload) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < payload.length; i++) {
      const c = payload.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 = (Math.imul(h2, 33) ^ c) >>> 0;
    }
    const p1 = (h1 >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(-4);
    const p2 = (h2 >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(-4);
    return `IT-${p1}-${p2}`;
  }

  function switchView(name) {
    Object.keys(dom.views).forEach((key) => {
      dom.views[key].classList.toggle('active', key === name);
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function saveSession() {
    if (!state.session) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state.session));
    } catch (_) {
      // 忽略無痕模式或容量限制錯誤
    }
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (_) {
      // 忽略
    }
  }

  // =========================================================================
  // 分層隨機抽題 + 選項洗牌
  // =========================================================================
  function buildStratifiedExamPaper(requestedCount) {
    const totalCount = Math.min(requestedCount, BANK.length);
    const byChapter = {};
    CHAPTER_ORDER.forEach((ch) => {
      byChapter[ch] = BANK.filter((q) => q.chapter === ch);
    });

    // 最大餘數法計算各章應抽題數，確保比例均勻且總數精確
    const quotas = {};
    const remainders = [];
    let allocated = 0;

    CHAPTER_ORDER.forEach((ch) => {
      const exact = (byChapter[ch].length / BANK.length) * totalCount;
      const base = Math.min(byChapter[ch].length, Math.floor(exact));
      quotas[ch] = base;
      allocated += base;
      remainders.push({ ch, rem: exact - base });
    });

    remainders.sort((a, b) => b.rem - a.rem);
    let idx = 0;
    while (allocated < totalCount && idx < remainders.length * 4) {
      const targetCh = remainders[idx % remainders.length].ch;
      if (quotas[targetCh] < byChapter[targetCh].length) {
        quotas[targetCh]++;
        allocated++;
      }
      idx++;
    }

    // 抽題並打亂每題選項順序
    let selected = [];
    CHAPTER_ORDER.forEach((ch) => {
      const picked = shuffle(byChapter[ch]).slice(0, quotas[ch]);
      selected = selected.concat(picked);
    });

    return shuffle(selected).map((q) => {
      const indexedOpts = q.options.map((text, origIdx) => ({ text, isCorrect: origIdx === q.answer }));
      const shuffledOpts = shuffle(indexedOpts);
      const newCorrectIndex = shuffledOpts.findIndex((o) => o.isCorrect);

      return {
        id: q.id,
        chapter: q.chapter,
        section: q.section,
        source: q.source,
        stem: q.stem,
        extraHtml: q.extraHtml || '',
        options: shuffledOpts.map((o) => o.text),
        correctIndex: newCorrectIndex,
        explanation: q.explanation
      };
    });
  }

  // =========================================================================
  // 頁面 1：Lobby 初始化
  // =========================================================================
  function initLobby() {
    dom.totalBankCount.textContent = String(BANK.length);

    const chips = CHAPTER_ORDER.map((ch) => {
      const count = BANK.filter((q) => q.chapter === ch).length;
      const meta = CHAPTER_META[ch] || { short: ch.toUpperCase() };
      return `<span class="bank-chip"><strong>${escapeHtml(meta.short)}</strong> 題庫 ${count} 題</span>`;
    });
    dom.bankSummary.innerHTML = chips.join('');

    dom.presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        dom.presetBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.presetCount = Number(btn.dataset.count) || 40;
        state.presetMinutes = Number(btn.dataset.minutes) || 40;
      });
    });

    dom.loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const className = dom.inputClass.value.trim();
      const seat = dom.inputSeat.value.trim();
      const name = dom.inputName.value.trim();

      if (!className || !seat || !name) {
        dom.formError.textContent = '請完整填寫「班級」、「座號」與「姓名」後再開始測驗。';
        dom.formError.hidden = false;
        return;
      }
      if (BANK.length === 0) {
        dom.formError.textContent = '題庫載入失敗，請確認 js/questions.js 檔案存在。';
        dom.formError.hidden = false;
        return;
      }

      dom.formError.hidden = true;
      startNewExam({ className, seat, name }, state.presetCount, state.presetMinutes);
    });
  }

  // =========================================================================
  // 頁面 2：正式測驗流程
  // =========================================================================
  function startNewExam(student, count, minutes) {
    const questions = buildStratifiedExamPaper(count);
    const now = Date.now();
    const totalSeconds = minutes * 60;

    state.session = {
      student,
      config: { count: questions.length, totalSeconds },
      startedAt: now,
      endsAt: now + totalSeconds * 1000,
      questions,
      answers: new Array(questions.length).fill(null),
      flags: new Array(questions.length).fill(false),
      currentIndex: 0,
      leaveCount: 0
    };
    state.result = null;

    saveSession();
    enterExamView();
  }

  function enterExamView() {
    const s = state.session;
    dom.examStudentInfo.textContent = `${s.student.className}　${s.student.seat} 號　${s.student.name}`;
    dom.tabWarningBanner.hidden = true;
    dom.sidebarLeaveCount.textContent = `${s.leaveCount} 次`;

    renderAnswerSheet();
    renderCurrentQuestion();
    updateProgressUI();
    startTimer();
    switchView('exam');
  }

  function startTimer() {
    stopTimer();
    const tick = () => {
      if (!state.session) return;
      const remainMs = state.session.endsAt - Date.now();
      const remainSec = Math.ceil(remainMs / 1000);

      dom.timerDisplay.textContent = formatMMSS(remainSec);
      dom.timerPill.classList.toggle('warning', remainSec <= 300 && remainSec > 60);
      dom.timerPill.classList.toggle('critical', remainSec <= 60);

      if (remainSec <= 0) {
        stopTimer();
        finalizeExam(true);
      }
    };

    tick();
    state.timerHandle = window.setInterval(tick, 500);
  }

  function stopTimer() {
    if (state.timerHandle !== null) {
      window.clearInterval(state.timerHandle);
      state.timerHandle = null;
    }
  }

  function updateProgressUI() {
    const s = state.session;
    const total = s.questions.length;
    const answered = s.answers.filter((a) => a !== null).length;
    const pct = Math.round((answered / total) * 100);

    dom.examProgressText.textContent = `已作答 ${answered} / ${total} 題`;
    dom.examProgressBar.style.width = `${pct}%`;
    dom.sheetStats.textContent = `${answered} / ${total}`;
  }

  function renderCurrentQuestion() {
    const s = state.session;
    const i = s.currentIndex;
    const q = s.questions[i];
    const meta = CHAPTER_META[q.chapter] || { short: q.chapter.toUpperCase() };

    dom.qNumber.textContent = `第 ${i + 1} / ${s.questions.length} 題`;
    dom.qChapterTag.className = `ch-tag ${q.chapter}`;
    dom.qChapterTag.textContent = `${meta.short}・${q.section}`;

    const isFlagged = s.flags[i];
    dom.btnFlag.classList.toggle('flagged', isFlagged);
    dom.btnFlag.setAttribute('aria-pressed', String(isFlagged));
    dom.btnFlag.querySelector('.flag-label').textContent = isFlagged ? '已標記待檢查' : '標記待檢查';

    dom.qStem.textContent = q.stem;

    if (q.extraHtml) {
      dom.qExtra.innerHTML = q.extraHtml;
      dom.qExtra.hidden = false;
    } else {
      dom.qExtra.innerHTML = '';
      dom.qExtra.hidden = true;
    }

    const selectedIdx = s.answers[i];
    dom.qOptions.innerHTML = q.options.map((optText, optIdx) => {
      const selectedClass = selectedIdx === optIdx ? ' selected' : '';
      return `
        <button type="button" class="option-card${selectedClass}" data-opt="${optIdx}" role="radio" aria-checked="${selectedIdx === optIdx}">
          <span class="option-letter">${LETTERS[optIdx]}</span>
          <span class="option-text">${escapeHtml(optText)}</span>
        </button>
      `;
    }).join('');

    dom.qOptions.querySelectorAll('.option-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectOption(Number(btn.dataset.opt));
      });
    });

    dom.btnPrev.disabled = i === 0;
    dom.btnNext.textContent = i === s.questions.length - 1 ? '前往交卷確認 →' : '下一題 →';

    // 更新答題卡目前高亮
    const sheetBtns = dom.sheetGrid.querySelectorAll('.sheet-btn');
    sheetBtns.forEach((b, idx) => {
      b.classList.toggle('current', idx === i);
    });
  }

  function renderAnswerSheet() {
    const s = state.session;
    dom.sheetGrid.innerHTML = s.questions.map((_, idx) => {
      const classes = ['sheet-btn'];
      if (idx === s.currentIndex) classes.push('current');
      if (s.answers[idx] !== null) classes.push('answered');
      if (s.flags[idx]) classes.push('flagged');
      return `<button type="button" class="${classes.join(' ')}" data-idx="${idx}" aria-label="跳至第 ${idx + 1} 題">${idx + 1}</button>`;
    }).join('');

    dom.sheetGrid.querySelectorAll('.sheet-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        goToQuestion(Number(btn.dataset.idx));
      });
    });
  }

  function updateSingleSheetButton(idx) {
    const s = state.session;
    const btn = dom.sheetGrid.querySelector(`.sheet-btn[data-idx="${idx}"]`);
    if (!btn) return;
    btn.classList.toggle('answered', s.answers[idx] !== null);
    btn.classList.toggle('flagged', s.flags[idx]);
    btn.classList.toggle('current', idx === s.currentIndex);
  }

  function selectOption(optIdx) {
    const s = state.session;
    if (!s) return;
    s.answers[s.currentIndex] = optIdx;
    saveSession();

    dom.qOptions.querySelectorAll('.option-card').forEach((btn, idx) => {
      const active = idx === optIdx;
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-checked', String(active));
    });

    updateSingleSheetButton(s.currentIndex);
    updateProgressUI();
  }

  function toggleFlag() {
    const s = state.session;
    if (!s) return;
    s.flags[s.currentIndex] = !s.flags[s.currentIndex];
    saveSession();

    const isFlagged = s.flags[s.currentIndex];
    dom.btnFlag.classList.toggle('flagged', isFlagged);
    dom.btnFlag.setAttribute('aria-pressed', String(isFlagged));
    dom.btnFlag.querySelector('.flag-label').textContent = isFlagged ? '已標記待檢查' : '標記待檢查';
    updateSingleSheetButton(s.currentIndex);
  }

  function goToQuestion(idx) {
    const s = state.session;
    if (!s) return;
    if (idx < 0 || idx >= s.questions.length) return;
    s.currentIndex = idx;
    saveSession();
    renderCurrentQuestion();
  }

  function openSubmitModal() {
    const s = state.session;
    if (!s) return;
    const unansweredNums = [];
    s.answers.forEach((ans, idx) => {
      if (ans === null) unansweredNums.push(idx + 1);
    });

    const answeredCount = s.questions.length - unansweredNums.length;
    dom.modalTitle.textContent = '確認交卷？';
    if (unansweredNums.length === 0) {
      dom.modalMessage.textContent = `您已完成全部 ${s.questions.length} 題作答。交卷後將立即計算成績並顯示完整解析，無法再修改答案。`;
      dom.modalUnanswered.hidden = true;
    } else {
      dom.modalMessage.textContent = `目前已作答 ${answeredCount} / ${s.questions.length} 題，尚有 ${unansweredNums.length} 題未作答。確定要直接交卷嗎？`;
      dom.modalUnanswered.innerHTML = `<strong>尚未作答題號：</strong>第 ${unansweredNums.join('、')} 題`;
      dom.modalUnanswered.hidden = false;
    }

    dom.submitModal.hidden = false;
  }

  function closeSubmitModal() {
    dom.submitModal.hidden = true;
  }

  // =========================================================================
  // 頁面 3：交卷計分與解析
  // =========================================================================
  function finalizeExam(isAutoSubmit) {
    const s = state.session;
    if (!s) return;

    stopTimer();
    closeSubmitModal();

    const submittedDate = new Date();
    const elapsedSec = Math.min(
      s.config.totalSeconds,
      Math.max(1, Math.round((submittedDate.getTime() - s.startedAt) / 1000))
    );

    let correctCount = 0;
    const chapterStats = {};
    CHAPTER_ORDER.forEach((ch) => {
      chapterStats[ch] = { total: 0, correct: 0 };
    });

    const items = s.questions.map((q, idx) => {
      const userAnswer = s.answers[idx];
      const isCorrect = userAnswer === q.correctIndex;
      if (isCorrect) correctCount++;

      if (!chapterStats[q.chapter]) {
        chapterStats[q.chapter] = { total: 0, correct: 0 };
      }
      chapterStats[q.chapter].total++;
      if (isCorrect) chapterStats[q.chapter].correct++;

      return {
        num: idx + 1,
        ...q,
        userAnswer,
        isCorrect
      };
    });

    const total = s.questions.length;
    const score = Math.round((correctCount / total) * 1000) / 10;
    const submittedText = formatDateTime(submittedDate);
    const codePayload = `${s.student.className}|${s.student.seat}|${s.student.name}|${score}|${correctCount}/${total}|${submittedText}|${s.leaveCount}`;
    const verifyCode = generateVerificationCode(codePayload);

    state.result = {
      student: s.student,
      total,
      correctCount,
      score,
      elapsedSec,
      submittedText,
      leaveCount: s.leaveCount,
      isAutoSubmit,
      verifyCode,
      chapterStats,
      items
    };

    state.session = null;
    state.reviewFilter = 'all';
    clearSession();

    renderResultView();
    switchView('result');
  }

  function getGradeLabel(score) {
    if (score >= 90) return '優異（A）';
    if (score >= 80) return '良好（B）';
    if (score >= 60) return '及格（C）';
    return '待加強（不及格）';
  }

  function renderResultView() {
    const r = state.result;
    if (!r) return;

    const autoNote = r.isAutoSubmit ? '（時間到自動交卷）' : '';
    dom.resultStudentLine.textContent = `考生：${r.student.className}　${r.student.seat} 號　${r.student.name}${autoNote}`;
    dom.resultScore.textContent = formatScore(r.score);
    dom.resultGrade.textContent = getGradeLabel(r.score);

    dom.scoreBox.classList.remove('pass', 'fail');
    dom.scoreBox.classList.add(r.score >= 60 ? 'pass' : 'fail');

    dom.metricCorrect.textContent = `${r.correctCount} / ${r.total} 題`;
    dom.metricDuration.textContent = formatMMSS(r.elapsedSec);
    dom.metricSubmitted.textContent = r.submittedText;
    dom.metricLeaves.textContent = `${r.leaveCount} 次`;
    dom.metricCode.textContent = r.verifyCode;

    // 各章節分析
    dom.chapterBars.innerHTML = CHAPTER_ORDER.map((ch) => {
      const stat = r.chapterStats[ch] || { total: 0, correct: 0 };
      const meta = CHAPTER_META[ch] || { short: ch, name: ch };
      const pct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
      const barLevel = pct >= 80 ? 'good' : pct >= 60 ? 'mid' : 'low';
      return `
        <div class="ch-stat-card">
          <div class="ch-stat-top">
            <span><span class="ch-tag ${ch}">${escapeHtml(meta.short)}</span> <strong>${escapeHtml(meta.name.replace(/^Ch\d+\s*/, ''))}</strong></span>
            <span><strong>${stat.correct} / ${stat.total}</strong>（${pct}%）</span>
          </div>
          <div class="ch-stat-track">
            <div class="ch-stat-fill ${barLevel}" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');

    // 重置篩選按鈕
    dom.reviewFilters.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filter === state.reviewFilter);
    });

    renderReviewList();
  }

  function renderReviewList() {
    const r = state.result;
    if (!r) return;

    const filtered = r.items.filter((item) => {
      if (state.reviewFilter === 'wrong') return !item.isCorrect;
      if (state.reviewFilter === 'correct') return item.isCorrect;
      return true;
    });

    if (filtered.length === 0) {
      dom.reviewList.innerHTML = `<div class="empty-review">${
        state.reviewFilter === 'wrong'
          ? '🎉 太棒了！本次測驗完全沒有錯題！'
          : '目前篩選條件下沒有題目。'
      }</div>`;
      return;
    }

    dom.reviewList.innerHTML = filtered.map((item) => {
      const meta = CHAPTER_META[item.chapter] || { short: item.chapter };
      const statusClass = item.isCorrect ? 'correct' : item.userAnswer === null ? 'unanswered' : 'wrong';
      const statusText = item.isCorrect ? '✔ 答對' : item.userAnswer === null ? '— 未作答' : '✘ 答錯';

      const optsHtml = item.options.map((text, idx) => {
        const isRight = idx === item.correctIndex;
        const isUser = idx === item.userAnswer;
        let cls = 'review-opt';
        let badge = '';

        if (isRight) {
          cls += ' opt-correct';
          badge = isUser ? '正確答案・你的作答' : '正確答案';
        } else if (isUser) {
          cls += ' opt-user-wrong';
          badge = '你的作答';
        }

        return `
          <div class="${cls}">
            <span><strong>(${LETTERS[idx]})</strong> ${escapeHtml(text)}</span>
            ${badge ? `<span class="opt-badge">${badge}</span>` : ''}
          </div>
        `;
      }).join('');

      return `
        <article class="review-item ${item.isCorrect ? 'is-correct' : 'is-wrong'}">
          <div class="review-item-head">
            <div class="q-meta-left">
              <strong>第 ${item.num} 題</strong>
              <span class="ch-tag ${item.chapter}">${escapeHtml(meta.short)}・${escapeHtml(item.section)}</span>
            </div>
            <span class="review-status ${statusClass}">${statusText}</span>
          </div>
          <div class="review-stem">${escapeHtml(item.stem)}</div>
          ${item.extraHtml ? `<div class="question-extra">${item.extraHtml}</div>` : ''}
          <div class="review-options">${optsHtml}</div>
          <div class="review-explanation">
            <strong>【詳解】</strong>${escapeHtml(item.explanation)}
            <div class="review-source">課本出處：${escapeHtml(item.source)}（題庫編號：${escapeHtml(item.id)}）</div>
          </div>
        </article>
      `;
    }).join('');
  }

  // =========================================================================
  // 成績單匯出：PNG 圖卡 & CSV 紀錄
  // =========================================================================
  function buildSafeFilename(prefix, ext) {
    const r = state.result;
    const clean = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '_');
    return `${prefix}_${clean(r.student.className)}_${clean(r.student.seat)}_${clean(r.student.name)}.${ext}`;
  }

  function downloadScoreCardPng() {
    const r = state.result;
    if (!r) return;

    const canvas = document.createElement('canvas');
    const W = 1200;
    const H = 820;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const fontFamily = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';

    // 背景
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, W, H);

    // 主卡片
    drawRoundRect(ctx, 40, 40, W - 80, H - 80, 24, '#ffffff', '#cbd5e1', 2);

    // 頂部色塊 Header
    ctx.save();
    drawRoundRectPath(ctx, 40, 40, W - 80, 148, 24);
    ctx.clip();
    const grad = ctx.createLinearGradient(40, 40, W - 40, 188);
    grad.addColorStop(0, '#1e3a8a');
    grad.addColorStop(1, '#2563eb');
    ctx.fillStyle = grad;
    ctx.fillRect(40, 40, W - 80, 148);
    ctx.restore();

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `600 20px ${fontFamily}`;
    ctx.fillText('資訊科技科・線上正式評量', 84, 92);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 38px ${fontFamily}`;
    ctx.fillText('資訊科技 正式測驗成績證明單', 84, 144);

    // 驗證碼右上角
    drawRoundRect(ctx, W - 320, 82, 236, 62, 12, 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `600 14px ${fontFamily}`;
    ctx.fillText('成績單驗證碼', W - 298, 106);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px Consolas, monospace`;
    ctx.fillText(r.verifyCode, W - 298, 134);

    // 考生資訊與分數區
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 30px ${fontFamily}`;
    ctx.fillText(`${r.student.className}　${r.student.seat} 號　${r.student.name}`, 84, 248);

    ctx.fillStyle = '#475569';
    ctx.font = `500 20px ${fontFamily}`;
    ctx.fillText(`交卷時間：${r.submittedText}　｜　作答用時：${formatMMSS(r.elapsedSec)}`, 84, 288);
    ctx.fillText(`答對題數：${r.correctCount} / ${r.total} 題　｜　離開畫面紀錄：${r.leaveCount} 次`, 84, 322);

    // 右側分數框
    const pass = r.score >= 60;
    drawRoundRect(
      ctx,
      W - 310,
      214,
      226,
      138,
      18,
      pass ? '#ecfdf5' : '#fef2f2',
      pass ? '#6ee7b7' : '#fca5a5',
      2.5
    );
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = `700 18px ${fontFamily}`;
    ctx.fillText('測驗總分', W - 197, 246);

    ctx.fillStyle = pass ? '#059669' : '#dc2626';
    ctx.font = `900 62px ${fontFamily}`;
    ctx.fillText(formatScore(r.score), W - 197, 308);

    ctx.fillStyle = '#334155';
    ctx.font = `700 18px ${fontFamily}`;
    ctx.fillText(getGradeLabel(r.score), W - 197, 338);
    ctx.textAlign = 'left';

    // 分隔線
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(84, 378);
    ctx.lineTo(W - 84, 378);
    ctx.stroke();

    // 各章節表現長條圖
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 24px ${fontFamily}`;
    ctx.fillText('各章節作答表現分析', 84, 424);

    CHAPTER_ORDER.forEach((ch, idx) => {
      const stat = r.chapterStats[ch] || { total: 0, correct: 0 };
      const meta = CHAPTER_META[ch] || { name: ch };
      const pct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
      const y = 456 + idx * 70;

      ctx.fillStyle = '#1e293b';
      ctx.font = `700 20px ${fontFamily}`;
      ctx.fillText(meta.name, 84, y + 20);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#334155';
      ctx.font = `700 20px ${fontFamily}`;
      ctx.fillText(`${stat.correct} / ${stat.total} 題（${pct}%）`, W - 84, y + 20);
      ctx.textAlign = 'left';

      // Track
      drawRoundRect(ctx, 84, y + 32, W - 168, 16, 8, '#e2e8f0');
      const fillColor = pct >= 80 ? '#059669' : pct >= 60 ? '#d97706' : '#dc2626';
      const fillW = Math.max(pct > 0 ? 16 : 0, Math.round(((W - 168) * pct) / 100));
      if (fillW > 0) {
        drawRoundRect(ctx, 84, y + 32, fillW, 16, 8, fillColor);
      }
    });

    // 底部範圍註記
    ctx.fillStyle = '#64748b';
    ctx.font = `500 15px ${fontFamily}`;
    ctx.fillText('考試範圍：Ch1（不含SaaS/PaaS/IaaS）・Ch2（不含通訊協定與路由演算法）・Ch3（僅資料/資訊與資料處理方法）・Ch4（全章）', 84, H - 64);

    const link = document.createElement('a');
    link.download = buildSafeFilename('資訊科技成績單', 'png');
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  function drawRoundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawRoundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    drawRoundRectPath(ctx, x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.stroke();
    }
  }

  function csvCell(val) {
    const str = String(val == null ? '' : val);
    return `"${str.replace(/"/g, '""')}"`;
  }

  function downloadScoreCsv() {
    const r = state.result;
    if (!r) return;

    const rows = [
      ['資訊科技 正式測驗成績紀錄'],
      ['班級', '座號', '姓名', '總分', '等第', '答對題數', '總題數', '作答用時', '交卷時間', '離開畫面次數', '驗證碼'],
      [
        r.student.className,
        r.student.seat,
        r.student.name,
        formatScore(r.score),
        getGradeLabel(r.score),
        r.correctCount,
        r.total,
        formatMMSS(r.elapsedSec),
        r.submittedText,
        r.leaveCount,
        r.verifyCode
      ],
      [],
      ['各章節表現統計'],
      ['章節', '答對題數', '總題數', '答對率']
    ];

    CHAPTER_ORDER.forEach((ch) => {
      const stat = r.chapterStats[ch] || { total: 0, correct: 0 };
      const meta = CHAPTER_META[ch] || { name: ch };
      const pct = stat.total > 0 ? `${Math.round((stat.correct / stat.total) * 100)}%` : '0%';
      rows.push([meta.name, stat.correct, stat.total, pct]);
    });

    rows.push([]);
    rows.push(['逐題作答明細']);
    rows.push(['題號', '題庫編號', '章節', '小節', '題目', '你的作答', '正確答案', '判定', '課本出處']);

    r.items.forEach((item) => {
      const userText = item.userAnswer !== null ? `(${LETTERS[item.userAnswer]}) ${item.options[item.userAnswer]}` : '未作答';
      const rightText = `(${LETTERS[item.correctIndex]}) ${item.options[item.correctIndex]}`;
      rows.push([
        item.num,
        item.id,
        item.chapter.toUpperCase(),
        item.section,
        item.stem,
        userText,
        rightText,
        item.isCorrect ? '正確' : '錯誤',
        item.source
      ]);
    });

    const csvContent = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildSafeFilename('資訊科技成績紀錄', 'csv');
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // =========================================================================
  // 事件繫結與復原機制
  // =========================================================================
  function bindEvents() {
    dom.btnPrev.addEventListener('click', () => {
      if (state.session && state.session.currentIndex > 0) {
        goToQuestion(state.session.currentIndex - 1);
      }
    });

    dom.btnNext.addEventListener('click', () => {
      if (!state.session) return;
      if (state.session.currentIndex < state.session.questions.length - 1) {
        goToQuestion(state.session.currentIndex + 1);
      } else {
        openSubmitModal();
      }
    });

    dom.btnFlag.addEventListener('click', toggleFlag);
    dom.btnSubmitTop.addEventListener('click', openSubmitModal);
    dom.btnSubmitSidebar.addEventListener('click', openSubmitModal);
    dom.btnCancelSubmit.addEventListener('click', closeSubmitModal);
    dom.btnConfirmSubmit.addEventListener('click', () => finalizeExam(false));
    dom.btnCloseBanner.addEventListener('click', () => {
      dom.tabWarningBanner.hidden = true;
    });

    dom.reviewFilters.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.reviewFilter = btn.dataset.filter;
        dom.reviewFilters.forEach((b) => b.classList.toggle('active', b === btn));
        renderReviewList();
      });
    });

    dom.btnDownloadPng.addEventListener('click', downloadScoreCardPng);
    dom.btnDownloadCsv.addEventListener('click', downloadScoreCsv);
    dom.btnPrint.addEventListener('click', () => window.print());
    dom.btnRetake.addEventListener('click', () => {
      state.result = null;
      switchView('lobby');
    });

    // 鍵盤快捷鍵（僅在作答中且未開啟確認視窗時啟用）
    document.addEventListener('keydown', (e) => {
      if (!state.session || !dom.submitModal.hidden) return;
      const key = e.key.toLowerCase();
      if (key === '1' || key === 'a') selectOption(0);
      else if (key === '2' || key === 'b') selectOption(1);
      else if (key === '3' || key === 'c') selectOption(2);
      else if (key === '4' || key === 'd') selectOption(3);
      else if (e.key === 'ArrowLeft') goToQuestion(state.session.currentIndex - 1);
      else if (e.key === 'ArrowRight') {
        if (state.session.currentIndex < state.session.questions.length - 1) {
          goToQuestion(state.session.currentIndex + 1);
        }
      } else if (key === 'f') {
        toggleFlag();
      }
    });

    // 偵測離開分頁／切換視窗
    document.addEventListener('visibilitychange', () => {
      if (!state.session) return;
      if (document.visibilityState === 'hidden') {
        state.session.leaveCount++;
        saveSession();
      } else if (document.visibilityState === 'visible' && state.session.leaveCount > 0) {
        dom.tabLeaveCount.textContent = String(state.session.leaveCount);
        dom.sidebarLeaveCount.textContent = `${state.session.leaveCount} 次`;
        dom.tabWarningBanner.hidden = false;
      }
    });

    // 防止誤關視窗
    window.addEventListener('beforeunload', (e) => {
      if (state.session) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  function tryRestoreActiveSession() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (!saved || !Array.isArray(saved.questions) || saved.questions.length === 0) return false;

      state.session = saved;
      if (Date.now() >= saved.endsAt) {
        finalizeExam(true);
      } else {
        enterExamView();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // 啟動
  initLobby();
  bindEvents();
  if (!tryRestoreActiveSession()) {
    switchView('lobby');
  }
})();
