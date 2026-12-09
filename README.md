# TAP / TempoTap
Browser-local BPM meter, manual tap tempo and microphone-based tempo estimation.
Production: https://tools.mandrock.me/tap/

Tap the large pad or Space; enable MIC for continuous analysis. Manual tapping can guide the audio estimator without inserting duplicate beat events into the tap interval sequence. Use ÷2 / ×2 for metrical ambiguity. Confidence is a periodicity heuristic, not a calibrated probability. Audio-only stability is deliberately unavailable.

DSP: Hann-windowed radix-2 FFT (2048), fixed 512-sample hop inside AudioWorklet, adaptive positive log spectral flux in four bands, centered normalized onset autocorrelation, peak interpolation and subharmonic suppression. Rolling 12 s history, first estimate after 4 s, 45–240 BPM audio search; manual range 30–280 BPM. Tap uses median/MAD outlier rejection and a three-second restart gap. Microphone input stays in the browser; echo cancellation, AGC and noise suppression are requested off. No runtime dependencies.

Algorithm references: https://librosa.org/doc/main/api/generated/librosa.beat.beat_track.html and https://librosa.org/doc-playground/latest/generated/librosa.feature.tempogram.html . This is an independent streaming implementation, not a port of librosa's dynamic-programming beat tracker.

Run npm test, npm run build, or npm run dev (loopback port 8765). Production is static HTML/CSS/ES modules. Shared mandrock0 tokens and ambient runtime are loaded live. The signal canvas uses previous-frame block retention for a rate-limited datamosh; disabled in reduced motion.
