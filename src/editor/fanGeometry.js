const HALF_FAN = Math.PI / 2;
export const OUTER = 139;
export const PRIMARY_FAN_OUTER = 68;

export function polar(radius, angle) {
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

export function fanLayout(point, viewport) {
  const x = point.x - viewport.left;
  const y = point.y - viewport.top;
  const reach = PRIMARY_FAN_OUTER + 4;
  const horizontal = x < reach ? 1 : viewport.width - x < reach ? -1 : 0;
  const vertical = y < reach ? 1 : viewport.height - y < reach ? -1 : 0;
  const direction = horizontal || vertical ? Math.atan2(vertical, horizontal) : -HALF_FAN;
  const dx = horizontal;
  const dy = horizontal || vertical ? vertical : -1;
  const [axisX, axisY] = polar(1, direction);
  const radius = horizontal && vertical ? PRIMARY_FAN_OUTER : reach;
  const left = radius * (dx > 0 ? Math.abs(axisY) : 1);
  const right = radius * (dx < 0 ? Math.abs(axisY) : 1);
  const top = radius * (dy > 0 ? Math.abs(axisX) : 1);
  const bottom = radius * (dy < 0 ? Math.abs(axisX) : 1);
  if (horizontal && vertical && left + right <= viewport.width && top + bottom <= viewport.height) {
    return {
      start: direction - HALF_FAN, span: Math.PI,
      offsetX: (horizontal > 0 ? left : viewport.width - right) - x,
      offsetY: (vertical > 0 ? top : viewport.height - bottom) - y,
    };
  }
  const offsetX = Math.max(left, Math.min(x, viewport.width - right)) - x;
  const offsetY = Math.max(top, Math.min(y, viewport.height - bottom)) - y;
  return { start: direction - HALF_FAN, span: Math.PI, offsetX, offsetY };
}

export function fanSectors(entries, start, span = HALF_FAN * 2) {
  const step = span / entries.length;
  const halfGap = Math.min(2.5, step * 6);
  return entries.map((entry, index) => ({
    ...entry,
    start: start + index * step,
    end: start + (index + 1) * step,
    startGap: index === 0 ? 0 : halfGap,
    endGap: index === entries.length - 1 ? 0 : halfGap,
  }));
}

const TAU = Math.PI * 2;
export function sectorAt(sectors, x, y, inner, outer) {
  const radius = Math.hypot(x, y);
  if (!sectors.length || radius < inner || radius > outer) return null;
  const angle = Math.atan2(y, x);
  return sectors.find(({ start, end, startGap, endGap }) => {
    const offset = ((angle - start) % TAU + TAU) % TAU;
    return offset >= Math.asin(startGap / radius) &&
      offset <= end - start - Math.asin(endGap / radius);
  }) ?? null;
}

export function sectorPath({ start, end, startGap, endGap }, inner, outer) {
  const corner = Math.min(3, inner * (end - start) / 4);
  // A fixed perpendicular offset gives each divider two parallel sides.
  const startAt = radius => start + Math.asin(startGap / radius);
  const endAt = radius => end - Math.asin(endGap / radius);
  const point = (r, angle) => polar(r, angle).join(" ");
  return [
    `M ${point(outer, startAt(outer) + corner / outer)}`,
    `A ${outer} ${outer} 0 0 1 ${point(outer, endAt(outer) - corner / outer)}`,
    `Q ${point(outer, endAt(outer))} ${point(outer - corner, endAt(outer - corner))}`,
    `L ${point(inner + corner, endAt(inner + corner))}`,
    `Q ${point(inner, endAt(inner))} ${point(inner, endAt(inner) - corner / inner)}`,
    `A ${inner} ${inner} 0 0 0 ${point(inner, startAt(inner) + corner / inner)}`,
    `Q ${point(inner, startAt(inner))} ${point(inner + corner, startAt(inner + corner))}`,
    `L ${point(outer - corner, startAt(outer - corner))}`,
    `Q ${point(outer, startAt(outer))} ${point(outer, startAt(outer) + corner / outer)} Z`,
  ].join(" ");
}

export const SUBMENU_CENTER_RADIUS = 22;

function submenuLayout(entries, center, viewport) {
  const pad = 8;
  const left = viewport.left - center.x + pad;
  const right = left + viewport.width - 2 * pad;
  const top = viewport.top - center.y + pad;
  const bottom = top + viewport.height - 2 * pad;
  const height = 32;
  const gap = 10;
  const clearance = SUBMENU_CENTER_RADIUS + gap;
  const preferredArcDepth = 30;
  const width = Math.max(78, Math.ceil(Math.max(...entries.map(item => item.label.length)) * 7.3 + 20));
  const split = Math.ceil(entries.length / 2);
  const preferredSide = right >= -left ? 1 : -1;
  const arcRoom = Math.min(-left, right) - width;
  const bilateral = arcRoom >= clearance + 16 &&
    split * (height + gap) - gap <= bottom - top;
  const sideRoom = Math.max(right, -left) - clearance;
  const maxRows = Math.max(1, Math.floor((bottom - top + gap) / (height + gap)));
  const rows = bilateral ? Math.min(split, maxRows)
    : Math.min(entries.length > 4 && sideRoom >= 2 * width + gap ? split : entries.length, maxRows);
  const columns = Math.ceil(entries.length / rows);
  const barWidth = bilateral ? width : Math.min(width, Math.max(height, (sideRoom - (columns - 1) * gap) / columns));
  const spareWidth = sideRoom - columns * barWidth - (columns - 1) * gap;
  const centerGap = Math.max(0, Math.min(4, spareWidth / 3));
  const arcDepth = Math.max(0, Math.min(preferredArcDepth, spareWidth - centerGap));
  const groupHeight = rows * (height + gap) - gap;
  const groupTop = Math.max(top, Math.min(-groupHeight / 2, bottom - groupHeight));

  return entries.map((item, index) => {
    const column = Math.floor(index / rows);
    const row = index % rows;
    const itemsInColumn = Math.min(rows, entries.length - column * rows);
    const rowPosition = bilateral && itemsInColumn > 1
      ? row * (rows - 1) / (itemsInColumn - 1)
      : bilateral && itemsInColumn === 1 ? (rows - 1) / 2 : row;
    const y = groupTop + rowPosition * (height + gap) + height / 2;
    if (bilateral) {
      // Place the inner tips on a circle so the ends of the columns close in.
      const radius = Math.min(arcRoom, Math.max(43, (rows - 1) * (height + gap) / 2 + 4));
      const innerEdge = Math.sqrt(Math.max(14 ** 2, radius ** 2 - y ** 2));
      return { ...item, width, height, x: (column === 0 ? -1 : 1) * (innerEdge + width / 2), y };
    }
    const verticalOffset = rows > 1 ? (2 * row) / (rows - 1) - 1 : 0;
    const curve = arcDepth * (1 - verticalOffset ** 2);
    const x = preferredSide * (clearance + centerGap + barWidth / 2 + column * (barWidth + gap) + curve);
    return { ...item, width: barWidth, height, x, y };
  });
}

export function commandFan(entries, center, viewport, primaryRadius) {
  const layout = fanLayout(center, viewport);
  const sectors = fanSectors(entries, layout.start, layout.span).map(sector => {
    const [x, y] = polar(primaryRadius, (sector.start + sector.end) / 2);
    const bars = sector.children ? submenuLayout(sector.children, center, viewport) : [];
    return { ...sector, x, y, bars };
  });
  return { layout, sectors };
}

export function barAt(bars, x, y, tolerance = 0) {
  return bars.find(bar => {
    const dx = x - bar.x;
    const dy = y - bar.y;
    const along = Math.abs(dx);
    const across = Math.abs(dy);
    const radius = bar.height / 2;
    return Math.hypot(Math.max(0, along - (bar.width / 2 - radius)), across) <= radius + tolerance;
  }) ?? null;
}
