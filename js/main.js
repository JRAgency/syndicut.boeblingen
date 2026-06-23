/* ============================================================
   BARBER SYNDICUT — interactions
   Vanilla JS, no dependencies. Respects reduced-motion.
   ============================================================ */
(function () {
  'use strict';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $  = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));

  /* ---------- Sticky header ---------- */
  const header = $('.site-header');
  const onScroll = () => {
    if (!header) return;
    header.classList.toggle('scrolled', window.scrollY > 40);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Mobile nav ---------- */
  const burger = $('.burger');
  const drawer = $('.mobile-nav');
  if (burger && drawer) {
    const toggle = (force) => {
      const open = force ?? !drawer.classList.contains('show');
      drawer.classList.toggle('show', open);
      burger.classList.toggle('open', open);
      document.body.style.overflow = open ? 'hidden' : '';
      burger.setAttribute('aria-expanded', String(open));
    };
    burger.addEventListener('click', () => toggle());
    $$('.mobile-nav a').forEach(a => a.addEventListener('click', () => toggle(false)));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); });
  }

  /* ---------- Scroll reveal ---------- */
  const revealEls = $$('[data-reveal], .reveal-img');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.16, rootMargin: '0px 0px -8% 0px' });
    revealEls.forEach(el => io.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('in'));
  }

  /* ---------- Parallax (hero + tagged) ---------- */
  const parallaxEls = $$('[data-parallax]');
  if (parallaxEls.length && !reduceMotion) {
    let ticking = false;
    const run = () => {
      const vh = window.innerHeight;
      parallaxEls.forEach(el => {
        const speed = parseFloat(el.dataset.parallax) || 0.15;
        const rect = el.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > vh) return;
        const offset = (rect.top + rect.height / 2 - vh / 2) * speed;
        el.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
      });
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) { window.requestAnimationFrame(run); ticking = true; }
    }, { passive: true });
    run();
  }

  /* ---------- Animated counters ---------- */
  const counters = $$('[data-count]');
  if (counters.length) {
    const animate = (el) => {
      const target = parseFloat(el.dataset.count);
      const decimals = (el.dataset.count.split('.')[1] || '').length;
      const suffix = el.dataset.suffix || '';
      const prefix = el.dataset.prefix || '';
      const dur = 1600;
      let start = null;
      const tick = (ts) => {
        if (!start) start = ts;
        const p = Math.min((ts - start) / dur, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        const val = (target * eased).toFixed(decimals);
        el.textContent = prefix + val.replace('.', ',') + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if ('IntersectionObserver' in window && !reduceMotion) {
      const cio = new IntersectionObserver((entries) => {
        entries.forEach(en => { if (en.isIntersecting) { animate(en.target); cio.unobserve(en.target); } });
      }, { threshold: 0.5 });
      counters.forEach(c => cio.observe(c));
    } else {
      counters.forEach(c => {
        const suffix = c.dataset.suffix || ''; const prefix = c.dataset.prefix || '';
        c.textContent = prefix + c.dataset.count.replace('.', ',') + suffix;
      });
    }
  }

  /* ---------- Gallery lightbox ---------- */
  const figures = $$('[data-lightbox]');
  if (figures.length) {
    const box = document.createElement('div');
    box.className = 'lightbox';
    box.innerHTML =
      '<span class="lightbox__close" aria-label="Schließen">&times;</span>' +
      '<span class="lightbox__nav prev" aria-label="Zurück">&#8249;</span>' +
      '<img alt="">' +
      '<span class="lightbox__nav next" aria-label="Weiter">&#8250;</span>';
    document.body.appendChild(box);
    const imgEl = $('img', box);
    const sources = figures.map(f => {
      const im = $('img', f);
      return { src: f.dataset.full || im.src, alt: im.alt };
    });
    let idx = 0;
    const show = (i) => {
      idx = (i + sources.length) % sources.length;
      imgEl.src = sources[idx].src;
      imgEl.alt = sources[idx].alt;
    };
    const open = (i) => { show(i); box.classList.add('show'); document.body.style.overflow = 'hidden'; };
    const close = () => { box.classList.remove('show'); document.body.style.overflow = ''; };
    figures.forEach((f, i) => f.addEventListener('click', () => open(i)));
    $('.lightbox__close', box).addEventListener('click', close);
    $('.lightbox__nav.prev', box).addEventListener('click', () => show(idx - 1));
    $('.lightbox__nav.next', box).addEventListener('click', () => show(idx + 1));
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    document.addEventListener('keydown', (e) => {
      if (!box.classList.contains('show')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') show(idx + 1);
      if (e.key === 'ArrowLeft') show(idx - 1);
    });
  }

  /* ---------- Opening-hours: highlight today + open/closed badge ---------- */
  // 0 = Sunday ... 6 = Saturday
  const hours = {
    1: [9.5, 19], 2: [9.5, 19], 3: [9.5, 19], 4: [9.5, 19], 5: [9.5, 19], 6: [9.5, 19], 0: null
  };
  const dayRows = $$('[data-day]');
  const now = new Date();
  const today = now.getDay();
  dayRows.forEach(r => {
    if (parseInt(r.dataset.day, 10) === today) r.classList.add('today');
  });
  const badge = $('[data-open-status]');
  if (badge) {
    const span = hours[today];
    const cur = now.getHours() + now.getMinutes() / 60;
    let openNow = span && cur >= span[0] && cur < span[1];
    badge.textContent = openNow ? 'Jetzt geöffnet' : 'Aktuell geschlossen';
    badge.classList.add(openNow ? 'is-open' : 'is-closed');
    badge.style.color = openNow ? 'var(--gold-bright)' : 'var(--barber-red)';
  }

  /* ---------- Contact form (front-end UX; no backend) ---------- */
  const form = $('#contact-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const status = $('.form-status', form);
      const data = new FormData(form);
      const name = (data.get('name') || '').toString().trim();
      const subject = encodeURIComponent('Terminanfrage – ' + (name || 'Website'));
      const body = encodeURIComponent(
        'Name: ' + name + '\n' +
        'Telefon: ' + (data.get('phone') || '') + '\n' +
        'E-Mail: ' + (data.get('email') || '') + '\n' +
        'Wunschleistung: ' + (data.get('service') || '') + '\n\n' +
        'Nachricht:\n' + (data.get('message') || '')
      );
      if (status) status.textContent = 'E-Mail-Programm wird geöffnet …';
      window.location.href = 'mailto:barber@syndicut-boeblingen.de?subject=' + subject + '&body=' + body;
      setTimeout(() => { if (status) status.textContent = 'Danke! Wir melden uns zeitnah bei dir.'; }, 600);
    });
  }

  /* ---------- Footer year ---------- */
  const y = $('[data-year]');
  if (y) y.textContent = new Date().getFullYear();
})();
