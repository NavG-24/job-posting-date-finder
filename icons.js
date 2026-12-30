// Small line icons, drawn on a 24 by 24 grid. icon('pin') makes one; <i data-icon="pin"> in a page is filled in on load.
(function (root) {
  const PATHS = {
    briefcase: 'M3 8.5h18v11H3zM8.5 8.5V5.2h7v3.3M3 13h7m4 0h7M10 11.5h4v3h-4z',
    plane: 'M21.5 3 2.5 10.6l6.3 2.6L21.5 3 11 15.2V21l3-4.4 3.8 1.9z',
    resume: 'M5.5 2.8h9l4 4v14.4h-13zM14.5 2.8v4h4M9 17.5h6M9 14.5h6M10.4 9.2a1.6 1.6 0 1 0 0-.1M8 12.2c.5-1 1.3-1.3 2.4-1.3',
    search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.4 15.4 21 21M8 10.5h5M10.5 8v5',
    pin: 'M12 21.5s-7-6.3-7-11.5a7 7 0 0 1 14 0c0 5.2-7 11.5-7 11.5zM12 12.3a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.3l3.5 2',
    building: 'M4 21V4h10v17M14 9h6v12M2.5 21h19M7 8h1.5M10 8h1.5M7 12h1.5M10 12h1.5M7 16h1.5M10 16h1.5M17 13h.5M17 17h.5',
    software: 'M3 4.5h18v15H3zM3 8.5h18M9.5 11.5 7 14l2.5 2.5M14.5 11.5 17 14l-2.5 2.5',
    embedded: 'M7 7h10v10H7zM10 10h4v4h-4zM9.5 7V3.5M14.5 7V3.5M9.5 20.5V17M14.5 20.5V17M7 9.5H3.5M7 14.5H3.5M20.5 9.5H17M20.5 14.5H17',
    hardware: 'M4 6h5l3 3v6l3 3h5M4 12h4M16 6h4M16 6l-4 3M4 18h4l4-3M2.8 6h.1M21 6h.1M21 18h.1M2.8 18h.1',
    ml: 'M5 7.5a2 2 0 1 0 0-.1M5 18a2 2 0 1 0 0-.1M12.5 12.7a2 2 0 1 0 0-.1M20 7.5a2 2 0 1 0 0-.1M20 18a2 2 0 1 0 0-.1M8.7 8.8l4 2.8M8.7 16.7l4-2.8M16.3 11.6l4-2.9M16.3 13.9l4 2.8',
    data: 'M4 20.5h16.5M6.5 17v-5M11 17V6M15.5 17v-7.5M20 17V4',
    product: 'M5 3.5h14v17H5zM8.5 8.5l1.3 1.3L12 7.5M14 9h2.5M8.5 14.5l1.3 1.3 2.2-2.3M14 15h2.5',
    quant: 'M3 20.5h18M4 15l5-5 4 3.5L20.5 6M15.5 6h5v5',
    star: 'M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z',
    person: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20.5c.7-4.3 3.8-6.3 8-6.3s7.3 2 8 6.3',
    tools: 'M14.5 6.5a4 4 0 0 1 5-3.3l-2.5 2.5.300 1.9 1.9.300 2.3-2.3a4 4 0 0 1-5.3 4.7L7.5 19a2.1 2.1 0 0 1-3-3l8.7-8.7M4 4l3 1 6 6M20 20l-4.5-4.5',
    chat: 'M3.5 4.5h17v12H12l-4.5 4v-4h-4zM8 9h8M8 12.3h5',
    check: 'M4.5 12.8l4.8 4.7L19.5 6.5',
    calendar: 'M4 5.5h16v15H4zM4 10h16M8.5 3v4M15.5 3v4M8 14h2M12 14h2M8 17h2',
    upload: 'M12 15.5V4M7.5 8.5 12 4l4.5 4.5M4 14.5v5.5h16v-5.5',
  };
  function icon(name, cls) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', `icon${cls ? ` ${cls}` : ''}`); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', PATHS[name] || PATHS.briefcase); s.append(p);
    return s;
  }
  root.jobIcon = icon;
  for (const n of document.querySelectorAll('[data-icon]')) n.replaceWith(icon(n.dataset.icon, n.className));
})(globalThis);
