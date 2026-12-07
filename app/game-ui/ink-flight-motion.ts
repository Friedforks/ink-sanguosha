import { animate } from 'motion/react'

/** Loaded after the table mounts. Every sequence shares the duration of the confirmed event. */
export function playFlight(el: HTMLElement, dx:number, dy:number, duration:number, arc:number) {
  const pose = (x:number,y:number,rotation:number,scale:number) =>
    'translate(-50%, -50%) translate('+x+'px, '+y+'px) rotate('+rotation+'deg) scale('+scale+')'
  return animate([
    [el, { transform:[pose(0,0,-8,.72),pose(dx*.08,dy*.08-arc*.28,-5,1)], opacity:[0,1] }, { duration:duration*.16, ease:'easeOut' }],
    [el, { transform:[pose(dx*.08,dy*.08-arc*.28,-5,1),pose(dx*.52,dy*.52-arc,1,1.04),pose(dx,dy,4,.94)] }, { duration:duration*.63, ease:'easeInOut' }],
    [el, { transform:[pose(dx,dy,4,.94),pose(dx,dy,2,.76)], opacity:[1,0] }, {duration:duration*.21, ease:'easeOut'}],
  ])
}
