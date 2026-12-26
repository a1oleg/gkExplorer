const EPS = 1e-6;
export function overlaps(a, b) {
  return a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
}
export function pointInside(p, polygon) {
  let inside = false;
  for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const a=polygon[i],b=polygon[j];
    const cross=(p.x-a.x)*(b.y-a.y)-(p.y-a.y)*(b.x-a.x);
    if (Math.abs(cross)<EPS && p.x>=Math.min(a.x,b.x)-EPS && p.x<=Math.max(a.x,b.x)+EPS && p.y>=Math.min(a.y,b.y)-EPS && p.y<=Math.max(a.y,b.y)+EPS) return false;
    if ((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  }
  return inside;
}
// Split at every boundary intersection, then test interval interiors. Port contact
// alone is allowed; traversing a terminal's interior is not.
export function segmentCrossesInterior(a,b,polygon) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const ts=[0,1];
  for(let i=0;i<polygon.length;i++) {
    const p=polygon[i],q=polygon[(i+1)%polygon.length];
    const ex=q.x-p.x,ey=q.y-p.y,den=dx*ey-dy*ex;
    if(Math.abs(den)<EPS) continue;
    const t=((p.x-a.x)*ey-(p.y-a.y)*ex)/den;
    const u=((p.x-a.x)*dy-(p.y-a.y)*dx)/den;
    if(t>0 && t<1 && u>=0 && u<=1) ts.push(t);
  }
  ts.sort((x,y)=>x-y);
  return ts.some((t,i)=>i>0 && pointInside({x:a.x+dx*(t+ts[i-1])/2,y:a.y+dy*(t+ts[i-1])/2},polygon));
}
export const rectangle = b => [{x:b.x,y:b.y},{x:b.x+b.width,y:b.y},{x:b.x+b.width,y:b.y+b.height},{x:b.x,y:b.y+b.height}];
export const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
