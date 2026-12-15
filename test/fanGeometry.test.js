import assert from "node:assert/strict";
import test from "node:test";
import { barAt, commandFan, SUBMENU_CENTER_RADIUS } from "../src/editor/fanGeometry.js";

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
      assert.ok(Math.abs(bar.x) - bar.width / 2 > SUBMENU_CENTER_RADIUS);
      assert.equal(barAt(bars, bar.x, bar.y), bar);
    }
    assert.equal(barAt(bars, 0, 0, 5), null);
    if (center.x === 384) {
      assert.ok(Math.abs(bars[1].x) - Math.abs(bars[0].x) >= 24);
      assert.ok(Math.abs(bars[1].x) - bars[1].width / 2 >= SUBMENU_CENTER_RADIUS + 40);
    }
  }
});
