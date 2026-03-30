/* Countdown timer using absolute end timestamp */
const Timer = {
    _intervalId: null,
    _endTimestamp: null,
    _onTick: null,
    _onExpire: null,
    _paused: false,
    _remainingWhenPaused: 0,

    start(durationSeconds, onTick, onExpire) {
        this.stop();
        this._endTimestamp = Date.now() + durationSeconds * 1000;
        this._onTick = onTick;
        this._onExpire = onExpire;
        this._paused = false;
        this._tick();
        this._intervalId = setInterval(() => this._tick(), 1000);
    },

    resume(endTimestamp, onTick, onExpire) {
        this.stop();
        this._endTimestamp = endTimestamp;
        this._onTick = onTick;
        this._onExpire = onExpire;
        this._paused = false;
        this._tick();
        this._intervalId = setInterval(() => this._tick(), 1000);
    },

    stop() {
        if (this._intervalId) {
            clearInterval(this._intervalId);
            this._intervalId = null;
        }
    },

    getEndTimestamp() {
        return this._endTimestamp;
    },

    getRemaining() {
        if (!this._endTimestamp) return 0;
        return Math.max(0, Math.ceil((this._endTimestamp - Date.now()) / 1000));
    },

    _tick() {
        const remaining = this.getRemaining();
        if (this._onTick) this._onTick(remaining);
        if (remaining <= 0) {
            this.stop();
            if (this._onExpire) this._onExpire();
        }
    }
};
