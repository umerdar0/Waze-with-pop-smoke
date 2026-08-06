/* Thin wrapper around the Web Speech API (SpeechSynthesis). */

const TTS = (() => {
  let muted = false;
  let currentPackKey = "popsmoke";
  let preferredVoice = null;

  const supported = "speechSynthesis" in window;

  function pickVoice() {
    if (!supported) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    return (
      voices.find((v) => /en-US|en_US/i.test(v.lang) && /male/i.test(v.name)) ||
      voices.find((v) => /en/i.test(v.lang)) ||
      voices[0]
    );
  }

  if (supported) {
    window.speechSynthesis.onvoiceschanged = () => {
      preferredVoice = pickVoice();
    };
    preferredVoice = pickVoice();
  }

  function setPack(key) {
    currentPackKey = key;
  }

  function setMuted(val) {
    muted = val;
    if (muted && supported) window.speechSynthesis.cancel();
  }

  function isMuted() {
    return muted;
  }

  function speak(text) {
    if (!supported || muted || !text) return;
    const pack = VOICE_PACKS[currentPackKey] || VOICE_PACKS.standard;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = pack.rate;
    utter.pitch = pack.pitch;
    if (preferredVoice) utter.voice = preferredVoice;
    window.speechSynthesis.speak(utter);
  }

  return { setPack, setMuted, isMuted, speak, supported };
})();
