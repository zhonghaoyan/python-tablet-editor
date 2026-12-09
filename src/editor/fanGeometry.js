const HALF_FAN = Math.PI * 0.46;
export const OUTER = 139;
export const PRIMARY_FAN_OUTER = 68;

export function polar(radius, angle) {
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

export function fanLayout(point, viewport) {
  const x = point.x - viewport.left;
  const y = point.y - viewport.top;
  const horizontal = x < OUTER ? 1 : viewport.width - x < OUTER ? -1 : 0;
  const vertical = y < OUTER ? 1 : viewport.height - y < OUTER ? -1 : 0;
  const compact = Boolean(horizontal && vertical);
  const half = compact ? Math.PI / 4 : HALF_FAN;
  const direction = Math.atan2(vertical || (horizontal ? 0 : -1), horizontal);
  return { start: direction - half, span: 2 * half, compact };
}

export function fanSectors(entries, start, span = HALF_FAN * 2) {
  const step = span / entries.length;
  return entries.map((entry, index) => ({
    ...entry,
    start: start + index * step,
    end: start + (index + 1) * step,
  }));
}

const TAU = Math.PI * 2;
export function sectorAt(sectors, x, y, inner, outer) {
  const radius = Math.hypot(x, y);
  if (!sectors.length || radius < inner || radius > outer) return null;
  const angle = Math.atan2(y, x);
  const sector = sectors.find(({ start, end }) => ((angle - start) % TAU + TAU) % TAU <= end - start);
  if (sector) return sector;

  // The rounded ends are part of the first and last command.
  const first = sectors[0];
  const last = sectors.at(-1);
  const centerRadius = (inner + outer) / 2;
  for (const [item, capAngle] of [[first, first.start], [last, last.end]]) {
    const [capX, capY] = polar(centerRadius, capAngle);
    if (Math.hypot(x - capX, y - capY) <= (outer - inner) / 2) return item;
  }
  return null;
}

export function arcPath(start, end, radius) {
  const a = polar(radius, start);
  const b = polar(radius, end);
  return `M ${a.join(" ")} A ${radius} ${radius} 0 ${end - start > Math.PI ? 1 : 0} 1 ${b.join(" ")}`;
}

export function sectorPath(sector, inner, outer) {
  const a = polar(outer, sector.start);
  const b = polar(outer, sector.end);
  const c = polar(inner, sector.end);
  const d = polar(inner, sector.start);
  return `M ${a.join(" ")} A ${outer} ${outer} 0 0 1 ${b.join(" ")} L ${c.join(" ")} A ${inner} ${inner} 0 0 0 ${d.join(" ")} Z`;
}

function submenuLayout(entries, parent, center, viewport, listSide = 0) {
  const height = 27;
  const root = 52;
  const step = 0.45;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const pad = 6;
  const left = viewport.left - center.x + pad;
  const top = viewport.top - center.y + pad;
  const right = left + viewport.width - 2 * pad;
  const bottom = top + viewport.height - 2 * pad;
  const minimumWidth = Math.max(48, Math.ceil(Math.max(...entries.map(item => item.label.length)) * 7.3 + 14));
  const standardWidth = Math.max(84, minimumWidth);
  const widths = [...new Set([standardWidth, Math.max(minimumWidth, 78), Math.max(minimumWidth, 72), minimumWidth])];
  const headings = [{ angle: 0, order: 1 }, { angle: Math.PI, order: -1 }];
  const reach = root + standardWidth;
  if (parent.y - top < reach) headings.push({ angle: Math.PI / 2, order: -1 });
  if (bottom - parent.y < reach) headings.push({ angle: -Math.PI / 2, order: 1 });
  const fits = bar => {
    const { x, y, width, angle } = bar;
    const run = (width - height) / 2;
    const halfWidth = Math.abs(Math.cos(angle)) * run + height / 2;
    const halfHeight = Math.abs(Math.sin(angle)) * run + height / 2;
    return x - halfWidth >= left && x + halfWidth <= right &&
      y - halfHeight >= top && y + halfHeight <= bottom;
  };

  function radialBars(items, heading, order, width) {
    return items.map((item, index) => {
      const slot = index - (items.length - 1) / 2;
      const extraSpace = Math.sin(slot * Math.PI / Math.max(1, items.length - 1)) * 0.1;
      const radialAngle = heading + order * (slot * step + extraSpace);
      const [dx, dy] = polar(root + width / 2, radialAngle);
      // The capsule is symmetric; flip it when needed to keep the label upright.
      const angle = Math.atan(Math.tan(radialAngle));
      return { ...item, width, height, x: parent.x + dx, y: parent.y + dy, angle };
    });
  }

  if (!listSide && entries.length > 4) {
    const split = Math.ceil(entries.length / 2);
    for (const width of widths) {
      const bars = [
        ...radialBars(entries.slice(0, split), Math.PI, -1, width),
        ...radialBars(entries.slice(split), 0, 1, width),
      ];
      if (bars.every(fits)) {
        return { bars, side: 0 };
      }
    }
  }

  if (!listSide && entries.length <= 4) {
    for (const { angle, order } of headings) {
      for (const width of widths) {
        const bars = radialBars(entries, angle, order, width);
        if (bars.every(fits)) return { bars, side: 0 };
      }
    }
  }

  const gap = 6;
  // Narrow viewports keep the same reading order in aligned columns.
  const rows = Math.min(entries.length, Math.max(1, Math.floor((bottom - top + gap) / (height + gap))));
  const columns = Math.ceil(entries.length / rows);
  const groupHeight = rows * (height + gap) - gap;
  const side = listSide || (right >= -left ? 1 : -1);
  const toRight = side > 0;
  const room = (toRight ? right : -left) - 78;
  const width = widths.find(candidate => columns * (candidate + gap) - gap <= room) ?? minimumWidth;
  const groupWidth = columns * (width + gap) - gap;
  const groupLeft = clamp(toRight ? 78 : -78 - groupWidth, left, right - groupWidth);
  const groupTop = clamp(parent.y - groupHeight / 2, top, bottom - groupHeight);
  const bars = entries.map((item, index) => {
    const column = Math.floor(index / rows);
    const row = index % rows;
    const x = groupLeft + (toRight ? column : columns - 1 - column) * (width + gap) + width / 2;
    const y = groupTop + row * (height + gap) + height / 2;
    return { ...item, width, height, x, y };
  });
  return { bars, side };
}

export function commandFan(entries, center, viewport, primaryRadius) {
  function prepare(layout) {
    return fanSectors(entries, layout.start, layout.span).map(sector => {
      const [x, y] = polar(primaryRadius, (sector.start + sector.end) / 2);
      return { ...sector, x, y };
    });
  }

  let layout = fanLayout(center, viewport);
  let sectors = prepare(layout);
  const plans = new Map(sectors.filter(sector => sector.children).map(sector =>
    [sector.label, submenuLayout(sector.children, sector, center, viewport)]));

  if ([...plans.values()].some(plan => plan.side)) {
    const rightRoom = viewport.left + viewport.width - center.x;
    const leftRoom = center.x - viewport.left;
    const side = rightRoom >= leftRoom ? 1 : -1;
    const topRoom = center.y - viewport.top;
    const bottomRoom = viewport.top + viewport.height - center.y;
    const limit = room => Math.asin(Math.min(0.94, Math.max(0, (room - 16) / primaryRadius)));
    const from = -limit(topRoom);
    const to = limit(bottomRoom);
    layout = { start: side === 1 ? from : Math.PI - to, span: Math.max(0.1, to - from), compact: to - from < 1.8 };
    sectors = prepare(layout);
    for (const sector of sectors) {
      if (!sector.children) continue;
      const columnSide = plans.get(sector.label).side ? side : 0;
      plans.set(sector.label, submenuLayout(sector.children, sector, center, viewport, columnSide));
    }
  }

  return { layout, sectors: sectors.map(sector => ({ ...sector, submenu: plans.get(sector.label) })) };
}

export function barAt(bars, x, y, tolerance = 0) {
  return bars.find(bar => {
    const dx = x - bar.x;
    const dy = y - bar.y;
    const angle = bar.angle ?? 0;
    const along = Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle));
    const across = Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle));
    const radius = bar.height / 2;
    return Math.hypot(Math.max(0, along - (bar.width / 2 - radius)), across) <= radius + tolerance;
  }) ?? null;
}
