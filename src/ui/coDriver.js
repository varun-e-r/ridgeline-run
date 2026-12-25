// The co-driver: a sign at the top of the screen before a bend that needs slowing for, and a voice if you want one.
// The voice is the phone's or computer's own. Only voices that work on the device itself are used, so nothing is sent away.
import { el } from './dom.js';

export function createCoDriver() {
  const box = el('bendSign'),
    text = el('bendText'),
    far = el('bendDist');
  let told = null,
    shownFor = null;
  function say(words) {
    const talk = window.speechSynthesis;
    if (!talk) return;
    const voice = talk.getVoices().find((v) => v.localService && /^en/i.test(v.lang));
    if (!voice) return;
    talk.cancel();
    const u = new SpeechSynthesisUtterance(words);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 1.2;
    talk.speak(u);
  }
  return {
    get canTalk() {
      return 'speechSynthesis' in window;
    },
    say,
    // next: { bend, dist } from nextCall, or null
    show(next, voice) {
      const bend = next?.bend ?? null;
      if (bend !== shownFor) {
        shownFor = bend;
        box.classList.toggle('show', !!bend);
        if (bend) {
          box.dataset.call = bend.call;
          box.classList.toggle('left', !bend.right);
          text.textContent = `${bend.word} ${bend.right ? 'right' : 'left'}`;
          if (voice && told !== bend) say(text.textContent);
          told = bend;
        }
      }
      if (bend) far.textContent = next.dist < 8 ? 'now' : `${Math.round(next.dist / 10) * 10} m`;
    },
    hide() {
      shownFor = null;
      box.classList.remove('show');
    },
  };
}
