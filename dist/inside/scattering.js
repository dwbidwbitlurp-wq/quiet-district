/*
 * Bounded room aerosol fields. metres, axis, Gaussian span and radius,
 * linear energy; diffuse light through the missing wall is neutral while
 * the weathered panes shift a second, smaller lobe toward amber.
 */
export const PARLOR_AIR=[
  {from:[-12.89,2.71,-28.942],axis:[.14,.37,-.91],span:2.73,radius:1.27,energy:.212,filtered:false},
  {from:[-12.378,2.428,-27.801],axis:[-.669,.408,-.62],span:3.21,radius:.913,energy:.107,filtered:false},
  // Diffuse sky in the roofless atrium behind the breach, terminated by
  // the actual wall depth. It veils far towers more than the near ivy.
  {from:[-13.11,2.48,-30.58],axis:[.12,.22,-.968],span:1.93,radius:1.29,energy:.152,filtered:false,atrium:true},
  {from:[-8.746,2.558,-28.466],axis:[.519,.498,-.693],span:3.11,radius:1.137,energy:.036,filtered:true}
];
const g=n=>Number.isInteger(n)?n+'.0':String(n);
const v=a=>'vec3('+a.map(g).join(',')+')';
const lobes=filtered=>PARLOR_AIR.filter(p=>p.filtered===filtered)
  .map(p=>g(p.energy)+'*air(p,'+v(p.from)+','+v(p.axis)+','+g(p.span)+','+g(p.radius)+')').join('+');
export const parlorAirGLSL=`
  float airFromWall=${lobes(false)};
  float airFromGlass=${lobes(true)};
`;
