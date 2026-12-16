import {Forge} from './street/forge.js';
import {registerLayout} from './street/layout.js';
import {terrain,water} from './street/terrain.js';
import {schoolbag} from './street/satchel.js';
import {vehicles} from './street/vehicles.js';
import {quarter} from './street/architecture.js';
import {glasshouse} from './street/glasshouse.js';
import {skyline} from './street/skyline.js';
import {park} from './street/park.js';
import {furniture} from './street/furniture.js';
import {boundary} from './street/boundary.js';

/** Assemble Quiet District in world coordinates before vegetation is planted. */
export function buildStreet(ctx) {
  ctx.colliders??=[];ctx.interactables??=[];ctx.updates??=[];
  registerLayout(ctx);
  const b=new Forge(ctx);
  const groundSample=terrain(b);
  water(b,groundSample);
  vehicles(b);
  quarter(b);
  glasshouse(b,groundSample.soil);
  park(b);
  furniture(b);
  skyline(b);
  schoolbag(b);
  boundary(b);
  return b.finish();
}
