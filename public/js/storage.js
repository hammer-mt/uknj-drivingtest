/* localStorage abstraction */
const Storage = {
    _get(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    },

    _set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch { /* quota exceeded - silently fail */ }
    },

    // Scores history
    getScores() {
        return this._get('njtest_scores', []);
    },

    saveScore(result) {
        const scores = this.getScores();
        scores.unshift(result);
        if (scores.length > 50) scores.length = 50;
        this._set('njtest_scores', scores);
    },

    clearScores() {
        localStorage.removeItem('njtest_scores');
    },

    // In-progress test
    getProgress() {
        return this._get('njtest_progress', null);
    },

    saveProgress(progress) {
        this._set('njtest_progress', progress);
    },

    clearProgress() {
        localStorage.removeItem('njtest_progress');
    },

    // Per-question performance history (for weighted selection)
    getQuestionHistory() {
        return this._get('njtest_question_history', {});
    },

    updateQuestionHistory(questionId, wasCorrect) {
        const history = this.getQuestionHistory();
        if (!history[questionId]) {
            history[questionId] = { attempts: 0, correct: 0, streak: 0 };
        }
        const h = history[questionId];
        h.attempts++;
        if (wasCorrect) {
            h.correct++;
            h.streak = (h.streak >= 0) ? h.streak + 1 : 1;
        } else {
            h.streak = (h.streak <= 0) ? h.streak - 1 : -1;
        }
        this._set('njtest_question_history', history);
    }
};
