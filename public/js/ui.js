/* UI rendering functions for all screens */
const UI = {
    root: null,

    init() {
        this.root = document.getElementById('app');
    },

    // --- HOME SCREEN ---
    renderHome() {
        this._hideTestUI();
        const progress = Storage.getProgress();
        const scores = Storage.getScores();
        const totalTests = scores.length;
        const passCount = scores.filter(s => s.passed).length;
        const bestScore = scores.length ? Math.max(...scores.map(s => s.score)) : '-';

        this.root.innerHTML = `
            <div class="home-screen">
                <h1>NJ Driving Test</h1>
                <p class="subtitle">Practice for the New Jersey MVC knowledge test, with explanations written for British drivers</p>
                <div class="home-stats">
                    <div class="stat-item">
                        <div class="stat-value">500</div>
                        <div class="stat-label">Questions</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-value">50</div>
                        <div class="stat-label">Per Test</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-value">80%</div>
                        <div class="stat-label">To Pass</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-value">50min</div>
                        <div class="stat-label">Time Limit</div>
                    </div>
                </div>
                <div class="home-actions">
                    <button class="btn btn-primary" id="btn-start">Start New Test</button>
                    ${progress ? '<button class="btn btn-secondary" id="btn-resume">Resume Test</button>' : ''}
                    <button class="btn btn-secondary" id="btn-history">Previous Scores${totalTests > 0 ? ` (${totalTests})` : ''}</button>
                </div>
                <div class="info-box">
                    <h3>Built for UK drivers converting to a NJ licence</h3>
                    <ul>
                        <li>Questions match the real NJ MVC knowledge test</li>
                        <li>Explanations reference UK driving rules you already know</li>
                        <li>Weighted towards questions British drivers commonly get wrong</li>
                        <li>Covers right-on-red, jughandles, school bus laws, BAC limits, and more</li>
                        <li>Road sign images included for visual questions</li>
                        ${totalTests > 0 ? `<li>Your stats: ${passCount}/${totalTests} passed, best score: ${bestScore}/50</li>` : ''}
                    </ul>
                </div>
            </div>
        `;

        document.getElementById('btn-start').onclick = () => App.startNewTest();
        if (progress) {
            document.getElementById('btn-resume').onclick = () => App.resumeTest();
        }
        document.getElementById('btn-history').onclick = () => { location.hash = '#history'; };
    },

    // --- TEST SCREEN ---
    renderQuestion(testState) {
        this._showTestUI();
        const { questions, answers, currentIndex } = testState;
        const q = questions[currentIndex];
        const selectedAnswer = answers[q.id];
        const total = questions.length;

        // Update progress bar
        const answered = Object.values(answers).filter(a => a !== null && a !== undefined).length;
        document.getElementById('progress-bar').style.width = `${(answered / total) * 100}%`;

        let signHtml = '';
        if (q.signImage) {
            signHtml = `<div class="sign-image-container"><img src="/images/signs/${q.signImage}" alt="Road sign" loading="lazy"></div>`;
        }

        this.root.innerHTML = `
            <div class="question-screen">
                <div class="question-grid" id="q-grid"></div>
                <div class="question-counter">Question ${currentIndex + 1} of ${total}</div>
                <div class="question-category">${Utils.categoryLabel(q.category)}</div>
                ${signHtml}
                <div class="question-text">${Utils.escapeHtml(q.text)}</div>
                <ul class="options-list">
                    ${q.options.map((opt, i) => `
                        <li>
                            <button class="option-btn${selectedAnswer === i ? ' selected' : ''}" data-index="${i}">
                                <span class="option-letter">${String.fromCharCode(65 + i)}</span>
                                <span>${Utils.escapeHtml(opt)}</span>
                            </button>
                        </li>
                    `).join('')}
                </ul>
                <div class="question-nav">
                    <button class="btn btn-secondary" id="btn-prev" ${currentIndex === 0 ? 'disabled' : ''}>Previous</button>
                    ${currentIndex === total - 1
                        ? '<button class="btn btn-primary" id="btn-finish">Finish Test</button>'
                        : '<button class="btn btn-primary" id="btn-next">Next</button>'}
                </div>
            </div>
        `;

        // Render question grid
        const grid = document.getElementById('q-grid');
        for (let i = 0; i < total; i++) {
            const item = document.createElement('div');
            item.className = 'question-grid-item';
            if (answers[questions[i].id] !== null && answers[questions[i].id] !== undefined) {
                item.classList.add('answered');
            }
            if (i === currentIndex) item.classList.add('current');
            item.textContent = i + 1;
            item.onclick = () => App.goToQuestion(i);
            grid.appendChild(item);
        }

        // Option click handlers
        this.root.querySelectorAll('.option-btn').forEach(btn => {
            btn.onclick = () => App.selectAnswer(parseInt(btn.dataset.index));
        });

        document.getElementById('btn-prev').onclick = () => App.goToQuestion(currentIndex - 1);
        const nextBtn = document.getElementById('btn-next');
        const finishBtn = document.getElementById('btn-finish');
        if (nextBtn) nextBtn.onclick = () => App.goToQuestion(currentIndex + 1);
        if (finishBtn) finishBtn.onclick = () => this._showFinishModal(testState);
    },

    _showFinishModal(testState) {
        const answered = Object.values(testState.answers).filter(a => a !== null && a !== undefined).length;
        const total = testState.questions.length;
        const unanswered = total - answered;

        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal">
                <h3>Submit Test?</h3>
                <p>${unanswered > 0
                    ? `You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}. Unanswered questions will be marked incorrect.`
                    : `You've answered all ${total} questions. Ready to see your results?`
                }</p>
                <div class="modal-actions">
                    <button class="btn btn-secondary btn-small" id="modal-cancel">Go Back</button>
                    <button class="btn btn-primary btn-small" id="modal-submit">Submit Test</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        document.getElementById('modal-cancel').onclick = () => overlay.remove();
        document.getElementById('modal-submit').onclick = () => { overlay.remove(); App.finishTest(); };
    },

    // --- RESULTS SCREEN ---
    renderResults(result) {
        this._hideTestUI();
        const { score, total, passed, timeUsed, categoryBreakdown, questions, answers } = result;
        const pct = Math.round((score / total) * 100);

        let catHtml = '';
        for (const [cat, [correct, catTotal]] of Object.entries(categoryBreakdown)) {
            const catPct = catTotal > 0 ? Math.round((correct / catTotal) * 100) : 0;
            const barColor = catPct >= 80 ? 'var(--color-success)' : catPct >= 60 ? 'var(--color-warning)' : 'var(--color-danger)';
            catHtml += `
                <div class="category-row">
                    <span class="category-name">${Utils.categoryLabel(cat)}</span>
                    <div class="category-bar"><div class="category-bar-fill" style="width:${catPct}%;background:${barColor}"></div></div>
                    <span class="category-score">${correct}/${catTotal}</span>
                </div>
            `;
        }

        this.root.innerHTML = `
            <div class="results-screen">
                <div class="result-badge ${passed ? 'pass' : 'fail'}">${passed ? 'PASSED' : 'FAILED'}</div>
                <div class="result-score">${score}/${total}</div>
                <div class="result-detail">
                    ${pct}% correct &middot; ${passed ? `${score - 40 >= 0 ? score - 40 : 0} above passing` : `${40 - score} short of passing`} &middot; Time: ${Utils.formatTime(timeUsed)}
                </div>
                <div class="category-breakdown">
                    <h3>Breakdown by Category</h3>
                    ${catHtml}
                </div>
                <div class="results-actions">
                    <button class="btn btn-primary" id="btn-review">Review Answers</button>
                    <button class="btn btn-secondary" id="btn-new-test">Start New Test</button>
                    <button class="btn btn-secondary" id="btn-home">Back to Home</button>
                </div>
            </div>
        `;

        document.getElementById('btn-review').onclick = () => {
            App._lastResult = result;
            location.hash = '#review';
        };
        document.getElementById('btn-new-test').onclick = () => App.startNewTest();
        document.getElementById('btn-home').onclick = () => { location.hash = '#home'; };
    },

    // --- REVIEW SCREEN ---
    renderReview(result) {
        this._hideTestUI();
        const { questions, answers } = result;

        this.root.innerHTML = `
            <div class="review-screen">
                <div class="review-header">
                    <h2>Answer Review</h2>
                    <div class="review-filters">
                        <button class="filter-btn active" data-filter="all">All (${questions.length})</button>
                        <button class="filter-btn" data-filter="incorrect">Incorrect (${questions.filter(q => answers[q.id] !== q.correctIndex).length})</button>
                        <button class="filter-btn" data-filter="correct">Correct (${questions.filter(q => answers[q.id] === q.correctIndex).length})</button>
                    </div>
                </div>
                <div id="review-list"></div>
                <div style="text-align:center;margin-top:24px;">
                    <button class="btn btn-secondary" id="btn-back-results">Back to Results</button>
                </div>
            </div>
        `;

        const renderItems = (filter) => {
            const list = document.getElementById('review-list');
            list.innerHTML = '';
            questions.forEach((q, i) => {
                const userAnswer = answers[q.id];
                const isCorrect = userAnswer === q.correctIndex;
                if (filter === 'incorrect' && isCorrect) return;
                if (filter === 'correct' && !isCorrect) return;

                let signHtml = '';
                if (q.signImage) {
                    signHtml = `<div class="review-sign-image"><img src="/images/signs/${q.signImage}" alt="Road sign"></div>`;
                }

                const item = document.createElement('div');
                item.className = `review-item ${isCorrect ? 'correct' : 'incorrect'}`;
                item.innerHTML = `
                    <div class="review-q-number">Question ${i + 1} &middot; ${Utils.categoryLabel(q.category)}</div>
                    <div class="review-q-text">${Utils.escapeHtml(q.text)}</div>
                    ${signHtml}
                    <ul class="review-options">
                        ${q.options.map((opt, oi) => {
                            let cls = '';
                            if (oi === q.correctIndex) cls = 'was-correct';
                            if (oi === userAnswer && oi !== q.correctIndex) cls = 'was-selected was-wrong';
                            return `<li class="${cls}"><strong>${String.fromCharCode(65 + oi)}.</strong> ${Utils.escapeHtml(opt)}${oi === q.correctIndex ? ' ✓' : ''}${oi === userAnswer && oi !== q.correctIndex ? ' ✗' : ''}</li>`;
                        }).join('')}
                    </ul>
                    <div class="review-explanation"><strong>Explanation:</strong> ${Utils.escapeHtml(q.explanation)}</div>
                `;
                list.appendChild(item);
            });
        };

        renderItems('all');

        this.root.querySelectorAll('.filter-btn').forEach(btn => {
            btn.onclick = () => {
                this.root.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                renderItems(btn.dataset.filter);
            };
        });

        document.getElementById('btn-back-results').onclick = () => {
            if (App._lastResult) {
                location.hash = '#results';
            } else {
                location.hash = '#home';
            }
        };
    },

    // --- HISTORY SCREEN ---
    renderHistory() {
        this._hideTestUI();
        const scores = Storage.getScores();

        if (scores.length === 0) {
            this.root.innerHTML = `
                <div class="history-screen">
                    <div class="history-header">
                        <h2>Previous Scores</h2>
                    </div>
                    <div class="empty-state">
                        <p>No tests completed yet. Take your first practice test!</p>
                        <button class="btn btn-primary" id="btn-start-from-empty">Start Test</button>
                    </div>
                </div>
            `;
            document.getElementById('btn-start-from-empty').onclick = () => App.startNewTest();
            return;
        }

        this.root.innerHTML = `
            <div class="history-screen">
                <div class="history-header">
                    <h2>Previous Scores</h2>
                    <button class="btn btn-danger btn-small" id="btn-clear-history">Clear History</button>
                </div>
                <div class="history-table-wrap">
                    <table class="history-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Date</th>
                                <th>Score</th>
                                <th>Result</th>
                                <th>Time</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${scores.map((s, i) => `
                                <tr>
                                    <td>${i + 1}</td>
                                    <td>${Utils.formatDate(s.date)}</td>
                                    <td>${s.score}/${s.total} (${Math.round((s.score / s.total) * 100)}%)</td>
                                    <td><span class="badge ${s.passed ? 'badge-pass' : 'badge-fail'}">${s.passed ? 'PASS' : 'FAIL'}</span></td>
                                    <td>${Utils.formatTime(s.timeUsed)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
                <div style="text-align:center;margin-top:24px;">
                    <button class="btn btn-secondary" id="btn-back-home">Back to Home</button>
                </div>
            </div>
        `;

        document.getElementById('btn-clear-history').onclick = () => {
            this._showClearHistoryModal();
        };
        document.getElementById('btn-back-home').onclick = () => { location.hash = '#home'; };
    },

    _showClearHistoryModal() {
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal">
                <h3>Clear All Scores?</h3>
                <p>This will permanently delete all your test history. This cannot be undone.</p>
                <div class="modal-actions">
                    <button class="btn btn-secondary btn-small" id="modal-cancel">Cancel</button>
                    <button class="btn btn-danger btn-small" id="modal-confirm">Clear All</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        document.getElementById('modal-cancel').onclick = () => overlay.remove();
        document.getElementById('modal-confirm').onclick = () => {
            Storage.clearScores();
            overlay.remove();
            this.renderHistory();
        };
    },

    // --- Timer display ---
    updateTimer(seconds) {
        const el = document.getElementById('timer-display');
        if (!el) return;
        el.textContent = Utils.formatTime(seconds);
        if (seconds <= 300) {
            el.classList.add('warning');
        } else {
            el.classList.remove('warning');
        }
    },

    _showTestUI() {
        document.getElementById('timer-display').classList.remove('hidden');
        document.getElementById('progress-bar-container').classList.remove('hidden');
    },

    _hideTestUI() {
        document.getElementById('timer-display').classList.add('hidden');
        document.getElementById('progress-bar-container').classList.add('hidden');
    }
};
