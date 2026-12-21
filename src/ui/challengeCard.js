// The box shown when a lap is sent as a challenge: a QR code to scan, and the link to copy or share.
import { qrcode } from 'qrcode-generator';
import { toDigits } from '../gameplay/challenge.js';
import { el } from './dom.js';

export function createChallengeCard(note) {
  function showChallenge(url, text) {
    const box = el('chBox'),
      cv = el('chQr'),
      hint = el('chQrHint');
    el('chText').textContent = text;
    let qr;
    // the code part as digits, which QR codes hold more tightly (see challenge.js)
    const code = url.slice(url.indexOf('#ch=') + 4),
      digits = toDigits(code);
    try {
      qr = qrcode(0, 'L');
      if (digits) {
        qr.addData(url.slice(0, url.indexOf('#ch=') + 4), 'Byte');
        qr.addData(digits.slice(0, 1).replace('n', 'N'), 'Alphanumeric');
        qr.addData(digits.slice(1), 'Numeric');
      } else qr.addData(url, 'Byte');
      qr.make();
    } catch {
      qr = null;
    } // too long for any QR code
    cv.style.display = qr ? '' : 'none';
    if (qr) {
      const m = qr.getModuleCount(),
        q = 4,
        cell = Math.max(2, Math.floor(600 / (m + q * 2)));
      cv.width = cv.height = cell * (m + q * 2);
      const g = cv.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, cv.width, cv.height);
      g.fillStyle = '#000';
      for (let r = 0; r < m; r++)
        for (let c = 0; c < m; c++) if (qr.isDark(r, c)) g.fillRect((c + q) * cell, (r + q) * cell, cell, cell);
      hint.textContent = 'Your friend points their phone camera at this code to open the challenge.';
    } else hint.textContent = 'This lap is too long for a QR code: send the link instead.';
    el('chShare').style.display = navigator.share ? '' : 'none';
    box.dataset.url = url;
    box.dataset.text = text;
    box.classList.add('show');
  }
  el('chClose').addEventListener('click', () => el('chBox').classList.remove('show'));
  el('chBox').addEventListener('click', (e) => {
    if (e.target.id === 'chBox') e.currentTarget.classList.remove('show');
  });
  el('chCopy').addEventListener('click', async () => {
    const b = el('chBox');
    try {
      await navigator.clipboard.writeText(`${b.dataset.text}: ${b.dataset.url}`);
      note('Challenge link copied');
    } catch {
      prompt('Copy this link and send it to a friend', b.dataset.url);
    }
  });
  el('chShare').addEventListener('click', async () => {
    const b = el('chBox');
    try {
      await navigator.share({ title: 'Ridgeline Run challenge', text: b.dataset.text, url: b.dataset.url });
      note('Challenge sent');
    } catch {
      /* closed without sending */
    }
  });

  return showChallenge;
}
