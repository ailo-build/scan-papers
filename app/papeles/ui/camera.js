// The camera inside the page: one paper after another without leaving, with the edge of the sheet drawn as it is found.
import { h, casa, iconButton, dialog, pickFiles } from '../../taller/ui/dom.js';
import { icon } from '../../taller/ui/icons.js';
import { t } from '../../taller/ui/texts.js';
import { find, drawn } from './desk.js';

const NS = 'http://www.w3.org/2000/svg';
const LIVE = { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } };
/** onShot(canvas) for each photo. one: closes after the first. Resolves when it closes, with how many were taken. */
export async function openCamera({ onShot, one = false }) {
  const stream = await (navigator.mediaDevices?.getUserMedia ? navigator.mediaDevices.getUserMedia(LIVE).catch(() => null) : null);
  if (!stream) return phoneCamera(onShot, one);
  const video = h('video', { playsInline: true, muted: true, 'aria-label': t('camera') }), line = document.createElementNS(NS, 'polygon'), svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(line);
  const say = h('p', { class: 'cam-say', role: 'status' }, t('camera.look')), last = h('span', { class: 'cam-last', 'aria-hidden': 'true' }), track = stream.getVideoTracks()[0];
  let taken = 0, on = true, close;
  const shut = new Promise((ok) => { close = ok; });
  const shot = h('button', { type: 'button', class: 'cam-shot', 'aria-label': t('camera.shot'), title: t('camera.shot'), onclick: take });
  const done = h('button', { type: 'button', class: 't-btn cam-done', onclick: () => close() }, last, t(one ? 'close' : 'camera.done'));
  const light = iconButton('bolt', t('camera.light'), async () => { const now = light.getAttribute('aria-pressed') !== 'true'; await track.applyConstraints({ advanced: [{ torch: now }] }).then(() => { light.setAttribute('aria-pressed', String(now)); light.classList.toggle('on', now); }, () => {}); }, { hidden: !track.getCapabilities?.().torch, 'aria-pressed': 'false' });
  const box = h('dialog', { class: 'cam', 'aria-label': t('camera') }, h('div', { class: 'cam-view' }, video, svg), say, h('div', { class: 'cam-bar' }, done, shot, light));
  casa().append(box);
  box.showModal();
  box.addEventListener('close', () => close());
  video.srcObject = stream;
  await video.play().catch(() => {});
  shot.focus({ preventScroll: true });
  function take() {
    if (!video.videoWidth) return;
    const c = drawn(video, 4000);
    taken++;
    navigator.vibrate?.(12);
    box.classList.remove('flash');
    void box.offsetWidth;
    box.classList.add('flash');
    last.textContent = taken;
    onShot(c);
    if (one) close();
  }
  (async () => {
    while (on) {
      if (video.videoWidth && !document.hidden) {
        svg.setAttribute('viewBox', `0 0 ${video.videoWidth} ${video.videoHeight}`);
        const seen = await find(video).catch(() => null), quad = seen?.quad;
        if (!on) break;
        line.setAttribute('points', quad ? quad.map((p) => `${p.x * video.videoWidth},${p.y * video.videoHeight}`).join(' ') : '');
        const word = t(quad ? 'camera.found' : 'camera.look');
        if (say.textContent !== word) say.textContent = word;
      }
      await new Promise((r) => setTimeout(r, 160));
    }
  })();
  await shut;
  on = false;
  stream.getTracks().forEach((x) => x.stop());
  box.remove();
  return taken;
}
/** Without a live camera, the phone's own: it needs a tap to open. */
async function phoneCamera(onShot, one) {
  let files = [];
  const ok = await dialog(t('camera.no'), h('p', {}, t('camera.no.what')), [{ value: 'ok', label: t('camera.shot'), main: true }]);
  if (ok !== 'ok') return 0;
  files = await pickFiles({ accept: 'image/*', capture: 'environment' });
  for (const f of files.slice(0, one ? 1 : undefined)) onShot(f);
  return files.length;
}
