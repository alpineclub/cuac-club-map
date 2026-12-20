/* Camera coordinates are in the SVG viewBox, not device pixels. */
function cuacGestureCamera(camera, before, after) {
  const center = points => points.length > 1
    ? {x:(points[0].x+points[1].x)/2,y:(points[0].y+points[1].y)/2} : points[0];
  const from=center(before), to=center(after);
  let next=camera.scale;
  if(before.length>1 && after.length>1) {
    const span=points=>Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
    const oldSpan=span(before);
    if(oldSpan>0) next=Math.min(5,Math.max(.5,camera.scale*span(after)/oldSpan));
  }
  const ratio=next/camera.scale;
  return {scale:next,offset:{
    x:to.x-350-(from.x-350-camera.offset.x)*ratio,
    y:to.y-270-(from.y-270-camera.offset.y)*ratio
  }};
}
if(typeof module!=='undefined') module.exports=cuacGestureCamera;
