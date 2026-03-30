/* Utility helpers */
const Utils = {
    formatTime(seconds) {
        if (seconds <= 0) return '0:00';
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    },

    shuffleArray(arr) {
        const a = [...arr];
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    },

    formatDate(iso) {
        const d = new Date(iso);
        return d.toLocaleDateString('en-GB', {
            day: 'numeric', month: 'short', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    },

    categoryLabel(cat) {
        const labels = {
            'road-signs': 'Road Signs',
            'traffic-laws': 'Traffic Laws & Right-of-Way',
            'speed-parking': 'Speed & Parking',
            'alcohol-dui': 'Alcohol & DUI',
            'points-violations': 'Points & Violations',
            'special-situations': 'Special Situations',
            'gdl-rules': 'GDL & Permit Rules',
            'vehicle-equipment': 'Vehicle Equipment',
            'defensive-driving': 'Defensive Driving',
            'uk-confusions': 'UK vs NJ Differences'
        };
        return labels[cat] || cat;
    },

    escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
};
