'use strict';
const one = selector => document.querySelector(selector);
const menu = one('#menu');
const burger = one('.burger');

function setMenu(open) {
  burger.setAttribute('aria-expanded', String(open));
  burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  menu.classList.toggle('visible', open);
}

burger.onclick = () => setMenu(!menu.classList.contains('visible'));
document.addEventListener('click', event => {
  if (!burger.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('visible')) {
    setMenu(false);
    burger.focus();
  }
});

const products = [
  ['Сушильные машины Wellio', 'Смотреть в каталоге', 'https://wellio.pro/sushilnye-mashiny'],
  ['Сушильная машина Wellio', 'WDH10349GX', '#portal'],
  ['Духовой шкаф Wellio', 'OS81F10CDBL', 'https://wellio.pro/page207713009.html'],
  ['Встраиваемый холодильник Wellio', 'CENB-2212P', 'https://wellio.pro/page209662409.html']
];
const scenes = document.querySelectorAll('.scene');
const link = one('.featured');
let slide = 0;
const film = one('#film');
const playback = one('#playback');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let wantsVideo = !motion.matches;
let visible = true;
film.muted = true;
film.defaultPlaybackRate = film.playbackRate = .85;
function showPlayback() {
  const playing = !film.paused;
  playback.classList.toggle('playing', playing);
  playback.setAttribute('aria-label', playing ? 'Приостановить видео' : 'Воспроизвести видео');
  playback.hidden = slide !== 0 || !!film.error;
}
function syncVideo() {
  if (slide === 0 && wantsVideo && visible && !document.hidden && !one('#join').open) {
    film.play().catch(showPlayback);
  } else film.pause();
  showPlayback();
}
playback.onclick = () => {
  wantsVideo = film.paused;
  syncVideo();
};
for (const type of ['play','pause','error']) film.addEventListener(type,showPlayback);
document.addEventListener('visibilitychange',syncVideo);
motion.addEventListener('change', () => {
  wantsVideo = !motion.matches;
  syncVideo();
});
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVideo();
  }).observe(one('.hero'));
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (entry.boundingClientRect.top > 0) entry.target.classList.add('arrive');
      reveal.unobserve(entry.target);
    }
  });
  document.querySelectorAll('.steps-photo,.steps ol,.example,.invitation .wrap').forEach(el => reveal.observe(el));
}
syncVideo();
function move(direction) {
  slide = (slide + direction + scenes.length) % scenes.length;
  const [name, model, url] = products[slide];
  scenes.forEach((image, i) => image.classList.toggle('current', i === slide));
  one('#number').textContent = String(slide + 1).padStart(2, '0');
  one('.track').style.setProperty('--offset', (100 * slide) + '%');
  link.href = url;
  link.target = url.startsWith('#') ? '_self' : '_blank';
  link.rel = 'noopener';
  one('.featured span').firstChild.textContent = name;
  one('.featured small').textContent = model;
  syncVideo();
}
one('#prev').onclick = () => move(-1);
one('#next-slide').onclick = () => move(1);
one('.slider').onkeydown = event => {
  if (event.key === 'ArrowLeft') move(-1);
  if (event.key === 'ArrowRight') move(1);
};
let touch;
one('.hero').addEventListener('touchstart', event => {
  touch = event.touches.length === 1 ? event.touches[0] : null;
}, {passive:true});
one('.hero').addEventListener('touchend', event => {
  if (!touch) return;
  const dx = event.changedTouches[0].screenX - touch.screenX;
  const dy = event.changedTouches[0].screenY - touch.screenY;
  if (Math.abs(dx) > 55 && Math.abs(dx) > 2 * Math.abs(dy)) move(dx > 0 ? -1 : 1);
  touch = null;
}, {passive:true});

// Пример для одной единицы техники. Здесь нет действующих тарифов.
const demo = {retail:60000, client:55000, fee:3000};
let quantity = 1;
function calculate(delta) {
  quantity = Math.min(99, Math.max(1, quantity + delta));
  one('#count').value = quantity;
  one('#less').disabled = quantity === 1;
  one('#more').disabled = quantity === 99;
  const sum = unit => (unit * quantity).toLocaleString('ru-RU') + ' ₽';
  for (const [id, price] of Object.entries(demo)) one('#' + id).textContent = sum(price);
  one('#saving').textContent = sum(demo.retail - demo.client);
  one('#earning').textContent = sum(demo.fee);
}
one('#less').onclick = () => calculate(-1);
one('#more').onclick = () => calculate(1);

const dialog = one('#join');
const form = one('#request');
const phone = form.elements.phone;
const person = form.elements.namedItem('name');
const submit = form.querySelector('button');
const statusText = one('#status');
for (const button of document.querySelectorAll('[data-join]')) {
  button.onclick = () => {
    setMenu(false);
    if (form.hidden) {
      form.hidden = false;
      statusText.textContent = '';
    }
    dialog.showModal();
    syncVideo();
    person.focus();
  };
}
one('.close').onclick = () => dialog.close();
dialog.addEventListener('close', syncVideo);
dialog.addEventListener('click', event => {
  const box = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
});
form.oninput = () => {
  phone.setCustomValidity('');
  statusText.textContent = '';
};
form.onsubmit = async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const digits = phone.value.replace(/\D/g,'');
  if (!/^\+?[\d\s()–-]+$/.test(phone.value.trim()) || !/^(?:7|8)?\d{10}$/.test(digits)) {
    phone.setCustomValidity('Введите номер из 10 цифр или 11 цифр с 8 или +7.');
    phone.reportValidity();
    return;
  }
  const endpoint = form.dataset.endpoint.trim();
  if (!endpoint) {
    statusText.textContent = 'Отправка заявок пока не подключена.';
    return;
  }
  const payload = {name: person.value.trim(), phone: '+7' + digits.slice(-10)};
  submit.disabled = person.readOnly = phone.readOnly = true;
  submit.textContent = 'Отправляем…';
  statusText.textContent = '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: 'error'
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    form.reset();
    form.hidden = true;
    statusText.textContent = 'Спасибо! Заявка отправлена. Мы свяжемся с вами.';
    if (dialog.open) one('.close').focus();
  } catch {
    statusText.textContent = 'Не удалось отправить заявку. Попробуйте ещё раз.';
  } finally {
    clearTimeout(timer);
    submit.disabled = person.readOnly = phone.readOnly = false;
    submit.textContent = 'Отправить заявку';
  }
};
