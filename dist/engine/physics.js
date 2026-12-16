/**
 * Metres. +X east, north looks along -Z. World-space walls have finite extents
 * on X and Z; the player's body is a circle. Pathfinding and gameplay share
 * the exact same boundary test, including dynamic enabled flags.
 */
export const PLAYER_RADIUS = 0.28;
export const EYE_HEIGHT = 1.64;
export const CROUCH_HEIGHT = 1.06;
const EPS = 1e-8;
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function diskHits(x, z, r, w) {
  if (w.enabled === false || x + r <= w.minX || x - r >= w.maxX ||
      z + r <= w.minZ || z - r >= w.maxZ) return false;
  const dx = x - clamp(x, w.minX, w.maxX), dz = z - clamp(z, w.minZ, w.maxZ);
  return dx * dx + dz * dz < r * r - EPS;
}

export function isFree(x, z, ctx, r = PLAYER_RADIUS) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return false;
  const b = ctx.bounds;
  if (b && (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r)) return false;
  for (const w of ctx.colliders) if (diskHits(x, z, r, w)) return false;
  return true;
}

/**
 * Liang-Barsky style slab intersection. Padding <0 allows an optional tolerance
 * at seams. Supplying a positive padding tests a straight path for a player.
 */
export function hasSight(x, z, tx, tz, ctx, padding = 0) {
  if (![x, z, tx, tz, padding].every(Number.isFinite)) return false;
  const dx = tx - x, dz = tz - z;
  const left = Math.min(x,tx) - padding, right = Math.max(x,tx) + padding;
  const near = Math.min(z,tz) - padding, far = Math.max(z,tz) + padding;
  for (const w of ctx.colliders) {
    if (w.enabled === false || w.minX > right || w.maxX < left || w.minZ > far || w.maxZ < near) continue;
    if (padding <= 0 && w.sight === false) continue;
    let low = 0, high = 1;
    const minX = w.minX - padding, maxX = w.maxX + padding;
    const minZ = w.minZ - padding, maxZ = w.maxZ + padding;
    if (minX > maxX || minZ > maxZ) continue;
    if (Math.abs(dx) < EPS) {
      if (x < minX || x > maxX) continue;
    } else {
      const t0 = (minX - x) / dx, t1 = (maxX - x) / dx;
      low = Math.max(0, Math.min(t0, t1));
      high = Math.min(1, Math.max(t0, t1));
      if (low > high) continue;
    }
    if (Math.abs(dz) < EPS) {
      if (z < minZ || z > maxZ) continue;
    } else {
      const t0 = (minZ - z) / dz, t1 = (maxZ - z) / dz;
      low = Math.max(low, Math.min(t0, t1));
      high = Math.min(high, Math.max(t0, t1));
      if (low > high) continue;
    }
    return false;
  }
  return true;
}

/** Find a legal spot around a stale save, a closing door, or a new spawn. */
export function nearestFree(x, z, ctx, maxRadius = 4) {
  if (!Number.isFinite(x + z)) return null;
  if (isFree(x, z, ctx)) return {x, z};
  for (let r = 0.15; r <= maxRadius + EPS; r += 0.15) {
    const n = Math.ceil(2 * Math.PI * r / 0.15);
    for (let i = 0; i < n; i++) {
      const angle = i * Math.PI * 2 / n;
      const xx = x + Math.sin(angle) * r, zz = z - Math.cos(angle) * r;
      if (isFree(xx, zz, ctx)) return {x: xx, z: zz};
    }
  }
  return null;
}

function advanceAxis(p, dx, dz, ctx) {
  if (Math.abs(dx) + Math.abs(dz) < EPS) return;
  if (isFree(p.x + dx, p.z + dz, ctx)) {
    p.x += dx; p.z += dz; return;
  }
  // Fill the last centimetres exactly; otherwise high-speed movement causes
  // a visible jump as the player comes to a stop against a wall.
  let lo = 0, hi = 1;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    if (isFree(p.x + dx * mid, p.z + dz * mid, ctx)) lo = mid;
    else hi = mid;
  }
  p.x += dx * lo; p.z += dz * lo;
}

/** Substep to keep even a fast player's centre from crossing a thin wall. */
export function moveDisk(p, dx, dz, ctx) {
  if (!Number.isFinite(dx + dz)) return 0;
  const dist = Math.hypot(dx, dz);
  if (dist < EPS) return 0;
  const parts = Math.ceil(dist / (PLAYER_RADIUS * 0.54));
  const ax = dx / parts, az = dz / parts;
  const x = p.x, z = p.z;
  for (let i = 0; i < parts; i++) {
    if (isFree(p.x + ax, p.z + az, ctx)) { p.x += ax; p.z += az; }
    else if (Math.abs(ax) >= Math.abs(az)) {
      advanceAxis(p, ax, 0, ctx);
      advanceAxis(p, 0, az, ctx);
    } else {
      advanceAxis(p, 0, az, ctx);
      advanceAxis(p, ax, 0, ctx);
    }
  }
  return Math.hypot(p.x - x, p.z - z);
}

/** Objects resting on solid desks or behind railings can be inspected from the
 * near edge. The final fraction of the ray belongs to that support, not a wall.
 */
export function canInspect(p, item, ctx) {
  if (!item || item.enabled === false || (item.available && !item.available())) return false;
  const dx = item.x - p.x, dz = item.z - p.z, d = Math.hypot(dx, dz);
  if (d > (item.radius || 2.8)) return false;
  const trim = item.sightTrim ?? (item.id === 'giraffe' ? 1.35 : 0.78);
  const a = d ? Math.max(0, 1 - trim / d) : 0;
  if (a && !hasSight(p.x, p.z, p.x + dx * a, p.z + dz * a, ctx)) return false;
  if (d < 0.52) return true;
  const dot = (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d;
  return dot >= (item.lookCos ?? 0.38);
}

/** Input and velocity are intentionally independent of the selected frame cap. */
export class Walker {
  constructor(ctx) {
    this.ctx = ctx;
    this.x = ctx.spawn.x; this.z = ctx.spawn.z;
    this.yaw = ctx.spawn.yaw || 0; this.pitch = ctx.spawn.pitch ?? 0.018;
    this.vx = 0; this.vz = 0; this.standing = EYE_HEIGHT;
    this.floor = 0; this.crouched = false;
    this.stop();
  }
  place(pos,crouched=false) {
    const target = nearestFree(pos.x, pos.z, this.ctx) || nearestFree(this.ctx.spawn.x, this.ctx.spawn.z, this.ctx, 12);
    if (!target) throw new Error('В начале улицы нет подходящей точки для старта.');
    this.x = target.x; this.z = target.z;
    this.pitch = clamp(Number.isFinite(pos.pitch) ? pos.pitch : 0.018, -1.42, 1.42);
    this.yaw = Number.isFinite(pos.yaw) ? pos.yaw : 0;
    this.crouched = !!crouched; this.standing = this.crouched?CROUCH_HEIGHT:EYE_HEIGHT;
    this.floor = this.ctx.groundHeight(this.x, this.z) || 0;
    this.stop();
  }
  stop() {
    this.vx = this.vz = this.amplitude = this.walkCycle = 0;
    this.drive = this.bank = this.stanceVelocity = 0;
    this.isRunning = false;
  }
  // Planted foot in camera-right coordinates. Readable in the footstep
  // callback, even after a silent crouching step or a pause.
  get stepSide() { return this.walkCycle >= Math.PI ? -1 : 1; }
  aim(dx, dy) {
    this.yaw = (this.yaw + dx) % (2 * Math.PI);
    this.pitch = clamp(this.pitch + dy, -1.42, 1.42);
  }
  update(dt, input, settings, stepSound) {
    const ctx = this.ctx;
    this.aim(input.turn * dt * 1.74, input.tilt * dt * 1.20);
    const running = input.run && !this.crouched;
    const speed = this.crouched ? 1.70 : running ? 5.85 : 3.40;
    const scale = speed / Math.max(1, Math.hypot(input.right, input.forward));
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const targetX = (input.right * c - input.forward * s) * scale;
    const targetZ = (-input.right * s - input.forward * c) * scale;
    const slow = input.forward === 0 && input.right === 0;
    const stiffness = slow ? 19 : 13;
    const decay = Math.exp(-stiffness * dt);
    const integral = (1 - decay) / stiffness;
    const dx = targetX * dt + (this.vx - targetX) * integral;
    const dz = targetZ * dt + (this.vz - targetZ) * integral;
    this.vx = targetX + (this.vx - targetX) * decay;
    this.vz = targetZ + (this.vz - targetZ) * decay;
    if (Math.abs(this.vx) < 0.0001) this.vx = 0;
    if (Math.abs(this.vz) < 0.0001) this.vz = 0;
    const oldX=this.x,oldZ=this.z;
    const walked = moveDisk(this, dx, dz, ctx);
    this.isRunning = running && walked > dt * 0.40;
    // Both feet share a distance clock. Carry the fraction of a step across
    // changes of pace: switching out of a sprint cannot manufacture a footfall
    // (or a splash) by applying a shorter stride to old metres.
    // At the district's 3.4 m/s pace this is just under three steps per
    // second; sprinting adds cadence as well as lengthening the stride.
    const stride = this.crouched ? .80 : running ? 1.62 : 1.16;
    const phase = this.walkCycle + walked / stride * Math.PI;
    const landed = Math.floor(phase / Math.PI) !== Math.floor(this.walkCycle / Math.PI);
    this.walkCycle = phase % (2 * Math.PI);
    if (landed && !this.crouched && stepSound) stepSound(running ? 'running' : 'step');
    // Use real travel after sliding against walls, not the pressed keys.
    // A diagonal shuffle along a rail should not feel like a full sprint.
    const metresPerSecond = walked / Math.max(dt, EPS);
    const moving = Math.min(1, metresPerSecond / 2.2);
    const side = ((this.x-oldX)*c - (this.z-oldZ)*s) / Math.max(dt*speed, EPS);
    const follow = 1 - Math.exp(-10 * dt);
    this.amplitude += (moving - this.amplitude) * follow;
    this.drive += (clamp((metresPerSecond-3.4)/2.45,0,1)-this.drive) * follow;
    this.bank += (clamp(side,-1,1)-this.bank) * follow;
    if(this.amplitude<.00001)this.amplitude=0;
    const height=this.crouched ? CROUCH_HEIGHT : EYE_HEIGHT;
    const floor=ctx.groundHeight(this.x,this.z)||0;
    // Critically damp the knees, including a change of mind mid-crouch.
    // This is the exact step of the spring, not one integration per draw.
    const error=this.standing-height, omega=20;
    const slope=this.stanceVelocity+omega*error, settle=Math.exp(-omega*dt);
    this.standing=height+(error+slope*dt)*settle;
    this.stanceVelocity=(this.stanceVelocity-omega*slope*dt)*settle;
    this.floor += (floor - this.floor) * (1 - Math.exp(-16 * dt));
    // Stop sub-micrometre settling. The stationary view matrix is then
    // genuinely identical, allowing the CPU path to reuse projected walls.
    if(Math.abs(this.standing-height)<.000001&&Math.abs(this.stanceVelocity)<.00002){
      this.standing=height;this.stanceVelocity=0;
    }
    if(Math.abs(this.floor-floor)<.000001)this.floor=floor;
    this.syncCamera(settings);
    return walked;
  }
  syncCamera(settings) {
    const cam = this.ctx.camera;
    const amp = settings.motion ? this.amplitude : 0;
    let up=0, side=0, roll=0;
    if(amp){
      // The hips drop a little *after* heel strike and rise more slowly.
      // The eye travels under 2 cm sideways; the horizon stays level when
      // motion is disabled. Neither aiming nor the collision disk is moved.
      const phase=this.walkCycle, pressure=2*phase-.54;
      const duck=(EYE_HEIGHT-this.standing)/(EYE_HEIGHT-CROUCH_HEIGHT);
      const weight=amp*(1-.45*duck);
      const drop=.87*Math.cos(pressure)+.13*Math.cos(2*pressure+.44);
      up=-weight*(.015+.009*this.drive)*drop;
      side=weight*(.011+.004*this.drive)*Math.cos(phase-.69);
      roll=-weight*((.0023+.001*this.drive)*Math.cos(phase-.42)+.0042*this.bank);
    }
    cam.position.set(this.x+side*Math.cos(this.yaw), this.standing+this.floor+up, this.z-side*Math.sin(this.yaw));
    cam.rotation.set(this.pitch, this.yaw, roll, 'YXZ');
    cam.updateMatrixWorld();
  }
}
