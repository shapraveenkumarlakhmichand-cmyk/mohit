let sharedAudioContext: AudioContext | null = null;

/**
 * Plays a crisp, subtle POS confirmation beep using the browser's built-in Web Audio API.
 * Zero external audio assets or paid APIs required.
 */
export function playScanBeep(success = true): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioContext) {
      sharedAudioContext = new AudioCtx();
    }
    if (sharedAudioContext.state === 'suspended') {
      sharedAudioContext.resume().catch(() => {});
    }

    const oscillator = sharedAudioContext.createOscillator();
    const gainNode = sharedAudioContext.createGain();

    oscillator.type = success ? 'sine' : 'triangle';
    oscillator.frequency.setValueAtTime(
      success ? 1320 : 340,
      sharedAudioContext.currentTime
    );

    gainNode.gain.setValueAtTime(0.001, sharedAudioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.14, sharedAudioContext.currentTime + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(
      0.001,
      sharedAudioContext.currentTime + (success ? 0.11 : 0.18)
    );

    oscillator.connect(gainNode);
    gainNode.connect(sharedAudioContext.destination);

    oscillator.start();
    oscillator.stop(sharedAudioContext.currentTime + (success ? 0.12 : 0.19));
  } catch {
    // Ignore audio errors if blocked by browser autoplay policy
  }
}
