export const ornaments = [
  { id: 'vase', label: '陶瓷花器', image: './assets/shelf-vase.png' },
  { id: 'globe', label: '復古地球儀', image: './assets/shelf-globe.png' },
  { id: 'cat', label: '青瓷招財貓', image: './assets/shelf-cat.png' },
];

export const defaultShelfLayout = {
  'frame-0': { row: 0, x: 0, y: 1 },
  'frame-1': { row: 1, x: 0, y: 1 },
  'ornament-0': { row: 0, x: .09, y: 1 },
  'ornament-1': { row: 1, x: .09, y: 1 },
};

export const defaultShelfOrnaments = ['vase', 'none'];
export function fitShelfPiece(rows, position, size, gap = 8) {
  const preferred = Math.min(position.row, rows.length - 1);
  const order = rows.map((_, index) => index).sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
  for (const row of order) {
    const plane = rows[row];
    const maxX = plane.width - size.width;
    const maxY = plane.height - size.height;
    if (maxX < 0 || maxY < 0) continue;
    const target = { x: position.x * maxX, y: position.y * maxY };
    const obstacles = plane.obstacles;
    const bound = (value, max) => Math.min(max, Math.max(0, value));
    const xs = [target.x, 0, maxX];
    const ys = [target.y, 0, maxY];
    for (const box of obstacles) {
      xs.push(bound(box.left - size.width - gap, maxX), bound(box.right + gap, maxX));
      ys.push(bound(box.top - size.height - gap, maxY), bound(box.bottom + gap, maxY));
    }
    let best;
    for (const x of xs) for (const y of ys) {
      const box = { left: x, top: y, right: x + size.width, bottom: y + size.height };
      if (obstacles.some(other => box.left < other.right + gap && box.right > other.left - gap &&
          box.top < other.bottom + gap && box.bottom > other.top - gap)) continue;
      const distance = Math.hypot(x - target.x, y - target.y);
      if (!best || distance < best.distance) best = { box, distance };
    }
    if (best) {
      plane.obstacles.push(best.box);
      return { row, x: maxX ? best.box.left / maxX : 0, y: maxY ? best.box.top / maxY : 0 };
    }
  }
  return null;
}
export function assignBookSlots(books, positions) {
  const slots = [];
  const unplaced = [];
  for (const book of books) {
    const index = positions?.[book.id];
    if (Number.isSafeInteger(index) && index >= 0 && !slots[index]) slots[index] = book;
    else unplaced.push(book);
  }
  let index = 0;
  for (const book of unplaced) {
    while (slots[index]) index++;
    slots[index] = book;
  }
  return slots;
}
