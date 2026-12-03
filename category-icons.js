// category-icons.js — иконки категорий ежедневных расходов (линейные, цвет берут из темы).
// iconKeyFor — чистая функция (подбирает значок по названию), buildCategoryIcon рисует его на экране.
// У категории, название которой не узнаём (например, добавленной вручную), общий значок «ярлык».

const ICONS = {
  cart: [
    'M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.1L20 8H6.2',
    'circle:9.5,19,1.3', 'circle:17,19,1.3',
  ],
  food: ['M5 3v5a3 3 0 0 0 6 0V3M8 3v18', 'M18 21V3c-2.2 1.2-3.5 3.6-3.5 6.5V13H18'],
  bus: ['rect:4,3,16,15,2.5', 'M4 11h16M7.5 18v3M16.5 18v3', 'M8 14.5h.01M16 14.5h.01'],
  home: ['M3 11l9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  wifi: ['M2 9a15 15 0 0 1 20 0', 'M5 12.5a10 10 0 0 1 14 0', 'M8.5 16a5 5 0 0 1 7 0', 'M12 19.5h.01'],
  health: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z', 'M12 9v5M9.5 11.5h5'],
  kids: ['circle:12,12,9', 'M8.5 14.5a4.5 4.5 0 0 0 7 0', 'M9 9.5h.01M15 9.5h.01'],
  clothes: ['M8 3 3 6l2.5 4L8 9v12h8V9l2.5 1L21 6l-5-3a4 4 0 0 1-8 0z'],
  game: [
    'M6 8h12a4 4 0 0 1 3.9 4.9l-.8 4a2.5 2.5 0 0 1-4.2 1.2L15 16.5H9l-1.9 1.6a2.5 2.5 0 0 1-4.2-1.2l-.8-4A4 4 0 0 1 6 8z',
    'M7 12.5h4M9 10.5v4', 'M15.5 11.5h.01M17.5 13.5h.01',
  ],
  gift: ['rect:3,8,18,4,1', 'M5 12v8h14v-8', 'M12 8v12', 'M12 8c-3 0-4.5-1-4.5-2.5S10 3 12 8c2-5 4.5-4 4.5-2.5S15 8 12 8z'],
  dots: ['circle:5,12,1.2', 'circle:12,12,1.2', 'circle:19,12,1.2'],
  tag: ['M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V4h9l8.6 8.6a2 2 0 0 1 0 .8z', 'M7.5 8.5h.01'],
};

// Начало слова в названии -> значок. Порядок важен: берётся первое совпадение.
const KEYWORDS = [
  ['продукт', 'cart'], ['магазин', 'cart'],
  ['кафе', 'food'], ['рестор', 'food'], ['еда', 'food'],
  ['транспорт', 'bus'], ['проезд', 'bus'],
  ['дом', 'home'], ['жиль', 'home'], ['коммунал', 'home'],
  ['связь', 'wifi'], ['интернет', 'wifi'], ['телефон', 'wifi'],
  ['здоров', 'health'], ['аптек', 'health'], ['медиц', 'health'],
  ['дет', 'kids'],
  ['одежд', 'clothes'], ['обув', 'clothes'],
  ['развлеч', 'game'], ['подпис', 'game'],
  ['подар', 'gift'],
  ['проч', 'dots'],
];

// Название категории -> ключ значка ('cart', 'food', ..., 'tag' для неизвестных)
export function iconKeyFor(name) {
  const words = String(name ?? '').toLowerCase().split(/[^a-zа-яё0-9]+/).filter(Boolean);
  for (const [start, key] of KEYWORDS) {
    if (words.some((w) => w.startsWith(start))) return key;
  }
  return 'tag';
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// Рисует значок как <svg>; 'rect:x,y,w,h,r' и 'circle:cx,cy,r' — фигуры, остальное — путь
export function buildCategoryIcon(key) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const part of ICONS[key] ?? ICONS.tag) {
    let el;
    if (part.startsWith('rect:')) {
      const [x, y, w, h, r] = part.slice(5).split(',');
      el = document.createElementNS(SVG_NS, 'rect');
      for (const [k, v] of Object.entries({ x, y, width: w, height: h, rx: r })) el.setAttribute(k, v);
    } else if (part.startsWith('circle:')) {
      const [cx, cy, r] = part.slice(7).split(',');
      el = document.createElementNS(SVG_NS, 'circle');
      for (const [k, v] of Object.entries({ cx, cy, r })) el.setAttribute(k, v);
    } else {
      el = document.createElementNS(SVG_NS, 'path');
      el.setAttribute('d', part);
    }
    svg.append(el);
  }
  return svg;
}
