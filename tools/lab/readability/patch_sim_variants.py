import sys
root, which = sys.argv[1], sys.argv[2:]
p=root+'/src/sim/sim.ts'; s=open(p).read()
def rep(a,b):
    global s
    assert a in s, a[:60]
    s=s.replace(a,b,1)
if 'bridge' in which:
    # spread across the bridge width instead of funnelling to the bridge centreline
    rep("return { x: b.x + clamp(u.pos.x - b.x, -BRIDGE_C * 0.6, BRIDGE_C * 0.6), y: up ? RIVER1 + 0.6 : RIVER0 - 0.6 };",
        "return { x: b.x + clamp(u.pos.x - b.x, -BRIDGE_C * 0.9, BRIDGE_C * 0.9), y: up ? RIVER1 + 0.6 : RIVER0 - 0.6 };")
    rep("  return { x: best.x, y: su === 0 ? RIVER0 - 0.4 : RIVER1 + 0.4 };",
        "  return { x: best.x + clamp(u.pos.x - best.x, -BRIDGE_C * 0.8, BRIDGE_C * 0.8), y: su === 0 ? RIVER0 - 0.4 : RIVER1 + 0.4 };")
if 'slots' in which:
    # melee attack slots: approach a point on the target's ring, spread away from allies already engaging it
    rep("  const wp = waypoint(u, tgt.pos);",
        "  let wp = waypoint(u, tgt.pos);\n  if (!st.projectile && wp === tgt.pos && d < 3) wp = attackSlot(s, u, tgt, st.range);")
    rep("function attack(s: SimState, u: Unit, tgt: Entity) {",
"""function attackSlot(s: SimState, u: Unit, tgt: Entity, range: number): Vec2 {
  const ring = entRadius(tgt) + u.radius + range * 0.7;
  let th = Math.atan2(u.pos.y - tgt.pos.y, u.pos.x - tgt.pos.x);
  for (const o of s.units) {
    if (o === u || o.team !== u.team || o.state === 'dead' || o.targetId !== tgt.id || CLASS_STATS[o.combatClass].projectile) continue;
    const od = dist(o.pos, tgt.pos);
    if (od > ring + o.radius + 1.0) continue;
    const need = 2 * Math.asin(Math.min(1, (u.radius + o.radius) * 1.6 / (2 * ring)));
    let dth = th - Math.atan2(o.pos.y - tgt.pos.y, o.pos.x - tgt.pos.x);
    dth = Math.atan2(Math.sin(dth), Math.cos(dth));
    if (Math.abs(dth) < need) th += (dth >= 0 ? 1 : -1) * (need - Math.abs(dth));
  }
  return { x: tgt.pos.x + Math.cos(th) * ring, y: tgt.pos.y + Math.sin(th) * ring };
}

function attack(s: SimState, u: Unit, tgt: Entity) {""")
if 'space' in which:
    # same-team personal space: soft extra margin between friendly units (not enemies)
    rep("      const R = a.radius + b.radius;\n      if (Math.abs(dx) >= R || Math.abs(dy) >= R) continue;\n      let d = Math.hypot(dx, dy);\n      if (d >= R) continue;",
        "      const same = a.team === b.team;\n      const R = (a.radius + b.radius) * (same ? 1.3 : 1);\n      if (Math.abs(dx) >= R || Math.abs(dy) >= R) continue;\n      let d = Math.hypot(dx, dy);\n      if (d >= R) continue;")
    rep("      const overlap = (R - d) * 0.5;",
        "      const hard = a.radius + b.radius;\n      const overlap = d < hard ? (hard - d) * 0.5 + (same ? (R - hard) * 0.1 : 0) : (R - d) * 0.1;")
if 'spawn' in which:
    rep("(i - (st.count - 1) / 2) * (st.radius * 2.2)", "(i - (st.count - 1) / 2) * (st.radius * 3.4)")
open(p,'w').write(s)
