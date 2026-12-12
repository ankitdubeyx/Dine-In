"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.playOrderAlertChime = playOrderAlertChime;
function playOrderAlertChime() {
    if (typeof window === 'undefined')
        return;
    try {
        const AudioCtx = window.AudioContext ||
            window
                .webkitAudioContext;
        if (!AudioCtx)
            return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const playTone = (freq, startOffset, duration) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + startOffset);
            gain.gain.setValueAtTime(0.001, now + startOffset);
            gain.gain.exponentialRampToValueAtTime(0.25, now + startOffset + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + startOffset);
            osc.stop(now + startOffset + duration);
        };
        playTone(880, 0, 0.18);
        playTone(1174.66, 0.16, 0.28);
    }
    catch {
    }
}
//# sourceMappingURL=sound.js.map