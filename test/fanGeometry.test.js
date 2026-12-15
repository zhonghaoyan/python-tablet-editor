import assert from "node:assert/strict";
import test from "node:test";
import { barAt, commandFan, fanLayout, polar, PRIMARY_FAN_OUTER, sectorAt, sectorPath, SUBMENU_CENTER_RADIUS } from "../src/editor/fanGeometry.js";

test("submenu capsules stay horizontal and inside the viewport around the return zone", () => {
  const viewport = { left: 0, top: 0, width: 768, height: 480 };
  const labels = ["if", "if/else", "for", "while", "def", "match", "try"];
  const entries = [{ label: "Wrap", children: labels.map(label => ({ label })) }];
  for (const center of [{ x: 384, y: 240 }, { x: 24, y: 26 }, { x: 744, y: 454 }]) {
    const { sectors: [{ bars }] } = commandFan(entries, center, viewport, 52);
    assert.deepEqual(bars.map(bar => bar.label), labels);
    assert.equal(bars.some(bar => bar.x < 0), center.x !== 24);
    assert.equal(bars.some(bar => bar.x > 0), center.x !== 744);
    for (const bar of bars) {
      assert.equal(bar.angle, undefined);
      assert.ok(center.x + bar.x - bar.width / 2 >= 0);
      assert.ok(center.x + bar.x + bar.width / 2 <= viewport.width);
      assert.ok(center.y + bar.y - bar.height / 2 >= 0);
      assert.ok(center.y + bar.y + bar.height / 2 <= viewport.height);
      assert.ok(Math.hypot(Math.abs(bar.x) - bar.width / 2, Math.max(0, Math.abs(bar.y) - bar.height / 2)) > SUBMENU_CENTER_RADIUS);
      assert.equal(barAt(bars, bar.x, bar.y), bar);
    }
    assert.equal(barAt(bars, 0, 0, 5), null);
    if (center.x === 384) {
      assert.ok(Math.abs(bars[1].x) - Math.abs(bars[0].x) >= 24);
      assert.ok(Math.abs(bars[0].x) - bars[0].width / 2 < 28);
      assert.equal(bars[0].y, bars[4].y);
      assert.equal(bars[3].y, bars[6].y);
      assert.equal(bars[0].x, -bars[4].x);
      assert.equal(bars[3].x, -bars[6].x);
    }
  }
});

test("primary sectors have independent hit regions with gaps and rounded flat ends", () => {
  const viewport = { left: 0, top: 0, width: 768, height: 480 };
  const entries = [{ label: "Add" }, { label: "Expand selection" }];
  for (const center of [{ x: 384, y: 240 }, { x: 384, y: 12 }, { x: 14, y: 240 }, { x: 754, y: 240 }]) {
    const { layout, sectors: [first, second] } = commandFan(entries, center, viewport, 52);
    for (const sector of [first, second]) {
      assert.equal(sectorAt([first, second], sector.x, sector.y, 36, 68), sector);
      assert.match(sectorPath(sector, 36, 68), /Q.*L.*Q/);
      assert.ok(center.x + sector.x >= 0 && center.x + sector.x <= viewport.width);
      assert.ok(center.y + sector.y >= 0 && center.y + sector.y <= viewport.height);
    }
    if (center.x === 384) assert.equal(layout.span, Math.PI);
    for (const radius of [37, 52, 67]) {
      for (const offset of [-2.4, 0, 2.4]) {
        const [x, y] = polar(radius, first.end + Math.asin(offset / radius));
        assert.equal(sectorAt([first, second], x, y, 36, 68), null);
      }
      const [x, y] = polar(radius, first.end + Math.asin(2.6 / radius));
      assert.equal(sectorAt([first, second], x, y, 36, 68), second);
    }
  }
});

test("edge and corner opening keeps the entire semicircle inside the viewport", () => {
  const viewport = { left: 10, top: 20, width: 768, height: 480 };
  for (const [x, y, angle] of [
    [384, 240, -90], [384, 2, 90], [384, 478, -90], [2, 240, 0], [766, 240, 180],
    [2, 2, 45], [766, 2, 135], [2, 478, -45], [766, 478, -135],
  ]) {
    const { start, span, offsetX, offsetY } = fanLayout({ x: x + viewport.left, y: y + viewport.top }, viewport);
    assert.equal(span, Math.PI);
    assert.ok(Math.abs((start + span / 2) * 180 / Math.PI - angle) < 1e-8);
    if (x === 384 || y === 240) assert.ok(Math.hypot(offsetX, offsetY) < 1e-8);
    else assert.ok(Math.hypot(offsetX, offsetY) > 0);
    if (x !== 384 && y !== 240) {
      const cornerReach = PRIMARY_FAN_OUTER / Math.sqrt(2);
      assert.ok(Math.abs((x < 384 ? x + offsetX : viewport.width - x - offsetX) - cornerReach) < 1e-8);
      assert.ok(Math.abs((y < 240 ? y + offsetY : viewport.height - y - offsetY) - cornerReach) < 1e-8);
    }
    for (let step = 0; step <= 180; step++) {
      const [dx, dy] = polar(PRIMARY_FAN_OUTER, start + step * Math.PI / 180);
      assert.ok(x + offsetX + dx >= 0 && x + offsetX + dx <= viewport.width);
      assert.ok(y + offsetY + dy >= 0 && y + offsetY + dy <= viewport.height);
    }
  }
});
