import {
  $
} from './ui.js';

// A non-modal sheet leaves the map interactive. The handle supports drag, tap and keyboard.
const panel = $('sheet'),
  grab = $('grab'),
  content = $('sheetContent');
const phone = matchMedia('(max-width:960px)');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
let drag, suppressTap = false;

function setCollapsed(value) {
  const collapsed = phone.matches && value;
  panel.classList.toggle('compact', collapsed);
  grab.setAttribute('aria-expanded', String(!collapsed));
  grab.setAttribute('aria-label', collapsed ? 'Expand panel' : 'Collapse panel');
  if (collapsed) {
    $('trip').blur();
    if ($('otp').querySelector('use')?.getAttribute('href')?.endsWith('eye-off')) $('otp').click();
  }
  content.scrollTop = 0;
  panel.style.transform = '';
  if (!reduced.matches) {
    panel.animate([{
      opacity: .92,
      translate: collapsed ? '0 -6px' : '0 10px'
    }, {
      opacity: 1,
      translate: '0 0'
    }], {
      duration: 180,
      easing: 'ease-out'
    });
  }
}
export function resetSheet() {
  setCollapsed(false);
  document.body.classList.remove('typing');
}
export function expandSheet() {
  if (panel.classList.contains('compact')) setCollapsed(false);
  requestAnimationFrame(() => content.scrollTo({
    top: content.scrollHeight,
    behavior: reduced.matches ? 'auto' : 'smooth'
  }));
}
phone.addEventListener('change', resetSheet);
grab.onclick = e => {
  if (e.detail && suppressTap) return;
  setCollapsed(!panel.classList.contains('compact'));
};
grab.onkeydown = e => {
  if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault();
    setCollapsed(e.key === 'ArrowDown');
  }
};
grab.onpointerdown = e => {
  if (e.button !== 0 || drag) return;
  suppressTap = false;
  drag = {
    id: e.pointerId,
    y: e.clientY,
    compact: panel.classList.contains('compact')
  };
  grab.setPointerCapture(e.pointerId);
};
grab.onpointermove = e => {
  if (drag?.id !== e.pointerId) return;
  const dy = e.clientY - drag.y;
  if (Math.abs(dy) > 6) suppressTap = true;
  const amount = drag.compact ? Math.max(-44, Math.min(12, dy * .38)) : Math.max(-16, Math.min(95, dy * .66));
  panel.style.transform = 'translateY(' + amount + 'px)';
};
grab.onpointerup = e => {
  if (drag?.id !== e.pointerId) return;
  const dy = e.clientY - drag.y;
  panel.style.transform = '';
  if (Math.abs(dy) > 24) setCollapsed(dy > 0);
  drag = null;
};
grab.onlostpointercapture = () => {
  drag = null;
  panel.style.transform = ''
};
let beforeKeyboard=0;
$('trip').addEventListener('focus',()=>{
  beforeKeyboard=window.visualViewport?.height || window.innerHeight;
  keyboardViewport();
});
$('trip').addEventListener('blur',()=>{
  beforeKeyboard=0;
  document.body.classList.remove('typing');
});

function keyboardViewport() {
  const viewport = window.visualViewport;
  // Safari's keyboard reduces the visual viewport without resizing the layout.
  if (!viewport || !phone.matches || viewport.scale !== 1) return;
  const open=beforeKeyboard>0 && (beforeKeyboard-viewport.height>80 || viewport.height<500);
  document.body.classList.toggle('typing',open);
  document.documentElement.style.setProperty('--visible', Math.round(viewport.height) + 'px');
  document.documentElement.style.setProperty('--offset', Math.round(viewport.offsetTop) + 'px');
}
window.visualViewport?.addEventListener('resize', keyboardViewport);
window.visualViewport?.addEventListener('scroll', keyboardViewport);
keyboardViewport();

// Keep a pointer tap on the submit button from moving its target as the keyboard closes.
for (const id of ['submit', 'paste', 'clear']) {
  $(id).addEventListener('pointerdown', event => {
    if (document.activeElement === $('trip')) event.preventDefault();
  });
}