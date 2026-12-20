const assert=require('node:assert/strict');
const transform=require('../cuac-web-mockup/map/gesture.js');
const base={scale:1,offset:{x:0,y:0}};
const pan=transform(base,[{x:100,y:120}],[{x:145,y:95}]);
assert.deepEqual(pan,{scale:1,offset:{x:45,y:-25}});
const before=[{x:200,y:270},{x:400,y:270}],after=[{x:100,y:300},{x:500,y:300}];
const pinch=transform(base,before,after);
assert.equal(pinch.scale,2);
// The point under the old centroid remains under the translated new centroid.
assert.equal(350+pinch.offset.x+(300-350)*pinch.scale,300);
assert.equal(270+pinch.offset.y,300);
assert.equal(transform({scale:4,offset:{x:10,y:20}},before,after).scale,5);
assert.equal(transform({scale:.6,offset:{x:0,y:0}},after,before).scale,.5);
const lifted=transform(pinch,[after[0]],[{x:120,y:310}]);
assert.equal(lifted.scale,2);
assert.equal(lifted.offset.x-pinch.offset.x,20);
assert.equal(lifted.offset.y-pinch.offset.y,10);
assert.ok(Number.isFinite(transform(base,[{x:1,y:1},{x:1,y:1}],after).scale));
console.log('PASS: one-finger pan, moving pinch anchor, zoom limits, pinch-to-pan continuity');
