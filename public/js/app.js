/* Main application controller */
const App = {
    _testState: null,   // { questions, answers, currentIndex, timerEnd, startTime }
    _lastResult: null,  // last completed test result for review
    _allQuestions: null,

    async init() {
        UI.init();
        this._allQuestions = await Questions.load();
        window.addEventListener('hashchange', () => this._route());
        this._route();
    },

    _route() {
        const hash = location.hash || '#home';
        switch (hash) {
            case '#home':
                UI.renderHome();
                break;
            case '#test':
                if (this._testState) {
                    UI.renderQuestion(this._testState);
                } else {
                    location.hash = '#home';
                }
                break;
            case '#results':
                if (this._lastResult) {
                    UI.renderResults(this._lastResult);
                } else {
                    location.hash = '#home';
                }
                break;
            case '#review':
                if (this._lastResult) {
                    UI.renderReview(this._lastResult);
                } else {
                    location.hash = '#home';
                }
                break;
            case '#history':
                UI.renderHistory();
                break;
            default:
                location.hash = '#home';
        }
    },

    startNewTest() {
        Storage.clearProgress();
        const selected = Questions.selectWeighted(this._allQuestions, 50);
        const answers = {};
        selected.forEach(q => { answers[q.id] = null; });

        const timerEnd = Date.now() + 50 * 60 * 1000;
        this._testState = {
            questions: selected,
            answers,
            currentIndex: 0,
            timerEnd,
            startTime: Date.now()
        };

        this._saveProgress();
        Timer.resume(timerEnd, (s) => UI.updateTimer(s), () => this.finishTest());
        location.hash = '#test';
    },

    resumeTest() {
        const saved = Storage.getProgress();
        if (!saved) { location.hash = '#home'; return; }

        // Reconstitute questions from IDs
        const questions = saved.questionIds
            .map(id => Questions.getById(this._allQuestions, id))
            .filter(Boolean);

        if (questions.length === 0) {
            Storage.clearProgress();
            location.hash = '#home';
            return;
        }

        // Check if timer already expired
        if (saved.timerEnd <= Date.now()) {
            this._testState = {
                questions,
                answers: saved.answers,
                currentIndex: saved.currentIndex,
                timerEnd: saved.timerEnd,
                startTime: saved.startTime
            };
            this.finishTest();
            return;
        }

        this._testState = {
            questions,
            answers: saved.answers,
            currentIndex: saved.currentIndex,
            timerEnd: saved.timerEnd,
            startTime: saved.startTime
        };

        Timer.resume(saved.timerEnd, (s) => UI.updateTimer(s), () => this.finishTest());
        location.hash = '#test';
    },

    selectAnswer(optionIndex) {
        if (!this._testState) return;
        const q = this._testState.questions[this._testState.currentIndex];
        this._testState.answers[q.id] = optionIndex;
        this._saveProgress();
        UI.renderQuestion(this._testState);
    },

    goToQuestion(index) {
        if (!this._testState) return;
        if (index < 0 || index >= this._testState.questions.length) return;
        this._testState.currentIndex = index;
        this._saveProgress();
        UI.renderQuestion(this._testState);
    },

    finishTest() {
        Timer.stop();
        if (!this._testState) return;

        const { questions, answers, startTime } = this._testState;
        const timeUsed = Math.round((Date.now() - startTime) / 1000);

        let score = 0;
        const categoryBreakdown = {};

        questions.forEach(q => {
            const userAnswer = answers[q.id];
            const isCorrect = userAnswer === q.correctIndex;
            if (isCorrect) score++;

            // Update per-question history for future weighting
            Storage.updateQuestionHistory(q.id, isCorrect);

            // Category breakdown
            if (!categoryBreakdown[q.category]) {
                categoryBreakdown[q.category] = [0, 0];
            }
            categoryBreakdown[q.category][1]++;
            if (isCorrect) categoryBreakdown[q.category][0]++;
        });

        const result = {
            score,
            total: questions.length,
            passed: score >= 40,
            timeUsed: Math.min(timeUsed, 50 * 60),
            date: new Date().toISOString(),
            categoryBreakdown,
            questions,
            answers
        };

        // Save score (without full question data to keep storage small)
        Storage.saveScore({
            score: result.score,
            total: result.total,
            passed: result.passed,
            timeUsed: result.timeUsed,
            date: result.date,
            categoryBreakdown: result.categoryBreakdown
        });

        Storage.clearProgress();
        this._testState = null;
        this._lastResult = result;
        location.hash = '#results';
    },

    _saveProgress() {
        if (!this._testState) return;
        Storage.saveProgress({
            questionIds: this._testState.questions.map(q => q.id),
            answers: this._testState.answers,
            currentIndex: this._testState.currentIndex,
            timerEnd: this._testState.timerEnd,
            startTime: this._testState.startTime
        });
    }
};

// Boot
document.addEventListener('DOMContentLoaded', () => App.init());
