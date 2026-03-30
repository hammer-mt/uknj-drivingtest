/* Question loading and weighted random selection */
const Questions = {
    _allQuestions: null,

    async load() {
        if (this._allQuestions) return this._allQuestions;
        const resp = await fetch('/data/questions.json');
        const data = await resp.json();
        this._allQuestions = data.questions;
        return this._allQuestions;
    },

    selectWeighted(allQuestions, count) {
        const history = Storage.getQuestionHistory();
        const pool = allQuestions.map(q => {
            let weight = q.weight || 1.0;
            const h = history[q.id];
            if (h) {
                // Increase weight for questions answered incorrectly
                if (h.streak < 0) {
                    weight *= Math.min(1.5 ** Math.abs(h.streak), 3.0);
                }
                // Decrease weight for mastered questions (3+ correct streak)
                if (h.streak >= 3) {
                    weight *= 0.5;
                }
            }
            return { question: q, weight };
        });

        const selected = [];
        for (let i = 0; i < count && pool.length > 0; i++) {
            const totalWeight = pool.reduce((sum, p) => sum + p.weight, 0);
            let rand = Math.random() * totalWeight;
            let idx = 0;
            for (let j = 0; j < pool.length; j++) {
                rand -= pool[j].weight;
                if (rand <= 0) { idx = j; break; }
            }
            selected.push(pool[idx].question);
            pool.splice(idx, 1);
        }

        return Utils.shuffleArray(selected);
    },

    getById(allQuestions, id) {
        return allQuestions.find(q => q.id === id);
    }
};
