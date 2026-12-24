export function photoFrameSize(box,photo) {
  const width=Number(photo.width),height=Number(photo.height),availableWidth=Number(box.width),availableHeight=Number(box.height);
  if(![width,height,availableWidth,availableHeight].every(n=>Number.isFinite(n)&&n>0))return null;
  const scale=Math.min(availableWidth/width,availableHeight/height);
  return {width:width*scale,height:height*scale};
}
