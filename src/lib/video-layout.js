// Where the browser puts a video inside its element, in screen pixels: the
// same as CSS object-fit. `rect` is the whole video, centred; with 'cover' it
// is larger than the element. `scale` is how much the video is enlarged.
export function videoLayout({
  videoWidth,
  videoHeight,
  boxWidth,
  boxHeight,
  pixelRatio = 1,
  fit = 'cover',
}) {
  const width = Math.round(boxWidth * pixelRatio);
  const height = Math.round(boxHeight * pixelRatio);
  if (!videoWidth || !videoHeight || !width || !height) return null;
  let scaleX = width / videoWidth;
  let scaleY = height / videoHeight;
  if (fit === 'contain') scaleX = scaleY = Math.min(scaleX, scaleY);
  else if (fit === 'cover') scaleX = scaleY = Math.max(scaleX, scaleY);
  const rectWidth = Math.round(videoWidth * scaleX);
  const rectHeight = Math.round(videoHeight * scaleY);
  return {
    width,
    height,
    scale: Math.max(scaleX, scaleY),
    rect: {
      x: Math.round((width - rectWidth) / 2),
      y: Math.round((height - rectHeight) / 2),
      width: rectWidth,
      height: rectHeight,
    },
  };
}
