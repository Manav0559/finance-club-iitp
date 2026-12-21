// Apply the saved theme before the first paint on every page.
(() => {
  const root = document.documentElement;
  const key = 'fc-theme';
  function apply(theme) {
    root.dataset.theme = theme === 'light' ? 'light' : 'dark';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',
      root.dataset.theme === 'dark' ? '#050c18' : '#f5f9fc');
    const toggle = document.getElementById('theme-toggle');
    if (toggle) {
      const label = 'Switch to ' + (root.dataset.theme === 'dark' ? 'light' : 'dark') + ' theme';
      toggle.title = label;
      toggle.setAttribute('aria-label', label);
    }
  }
  try { apply(localStorage.getItem(key)); } catch { apply('dark'); }
  let reveal;
  addEventListener('storage', e => {
    if (e.key !== key) return;
    reveal?.skipTransition();
    apply(e.newValue);
  });
  function toggleTheme(event) {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const update = () => {
      apply(next);
      try { localStorage.setItem(key, next); } catch {}
    };
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      update();
      return;
    }

    // The button center is also the reveal origin for keyboard activation.
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.style.setProperty('--reveal-origin', x + 'px ' + y + 'px');
    root.style.setProperty('--reveal-radius', Math.ceil(radius) + 'px');
    root.classList.add('theme-reveal');
    const current = reveal = document.startViewTransition(update);
    current.ready.catch(() => {}); // A second click can skip the first capture.
    current.finished.finally(() => {
      if (reveal !== current) return;
      reveal = null;
      root.classList.remove('theme-reveal');
      root.style.removeProperty('--reveal-origin');
      root.style.removeProperty('--reveal-radius');
    });
  }
  const icon = path => '<svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">' + path + '</svg>';
  const themeIcons = icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>') +
    icon('<path d="M20.9 13.2A9.25 9.25 0 0 1 10.8 3.1a9 9 0 1 0 10.1 10.1Z"/>');
  document.addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector('.top[data-nav]');
    if (!header) {
      const toggle = document.getElementById('theme-toggle');
      if (toggle) {
        toggle.innerHTML = themeIcons;
        apply(root.dataset.theme);
        toggle.addEventListener('click', toggleTheme);
      }
      return;
    }
    const home = header.dataset.nav === 'home' ? '' : 'index.html';
    const links = [
      ['About', home + '#about'], ['Wings', home + '#wings'],
      ['Events', 'club.html?type=event'], ['Publications', 'club.html'],
      ['Roadmap', 'roadmap.html']
    ];
    header.innerHTML = `
      <div class="in">
        <a class="brand" href="index.html">
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" fill="currentColor"><path d="M1 1H31V9H9V31H1Z"/><path d="M16 16H31V24H16Z"/></svg>
          <span>Finance Club <small>IIT PATNA</small></span>
        </a>
        <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="navigation" aria-label="Toggle navigation">${icon('<path d="M3 5h18M3 12h18M3 19h18"/>')}</button>
        <nav id="navigation" aria-label="Main">
          ${links.map(([name, href]) => '<a href="' + href + '">' + name + '</a>').join('')}
          <a class="mobile-contact" href="${home}#contact">Contact</a>
        </nav>
        <button id="theme-toggle" type="button">
          ${themeIcons}
        </button>
        <a class="contact-link" href="${home}#contact">Contact ${icon('<path d="M5 19 19 5M6 5h13v13"/>')}</a>
      </div>`;
    const nav = header.querySelector('nav');
    const highlight = () => {
      const active = header.dataset.nav === 'publications' && new URLSearchParams(location.search).get('type') === 'event' ? 'events' : header.dataset.nav;
      for (const link of nav.children) {
        if (link.textContent.toLowerCase() === active) link.setAttribute('aria-current','page');
        else link.removeAttribute('aria-current');
      }
    };
    highlight();
    if (header.dataset.nav === 'home') {
      const anchors = [...nav.querySelectorAll('a[href^="#"]')];
      const sectionObserver = new IntersectionObserver(entries => {
        for (const {target,isIntersecting} of entries) {
          const link = anchors.find(a => a.hash === '#' + target.id);
          if (!link) continue;
          if (isIntersecting) link.setAttribute('aria-current','location');
          else link.removeAttribute('aria-current');
        }
      }, {rootMargin:'-25% 0px -30% 0px'});
      for (const link of anchors) {
        const target = document.getElementById(link.hash.slice(1));
        if (target) sectionObserver.observe(target);
      }
    }
    new MutationObserver(highlight).observe(header, {attributes: true, attributeFilter: ['data-nav']});
    apply(root.dataset.theme);
    document.getElementById('theme-toggle').addEventListener('click', toggleTheme);
    const menu = header.querySelector('.nav-toggle');
    const open = state => menu.setAttribute('aria-expanded', String(state));
    menu.addEventListener('click', () => open(menu.getAttribute('aria-expanded') !== 'true'));
    document.addEventListener('click', e => { if (!menu.contains(e.target)) open(false); });
    document.addEventListener('focusin', e => { if (!header.contains(e.target)) open(false); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
        open(false);
        menu.focus();
      }
    });
    const compact = document.querySelector('footer.compact');
    if (compact) compact.innerHTML = '<div class="wrap"><span>Finance Club · IIT Patna</span><a href="index.html#contact">Contact</a></div>';
  });
})();
