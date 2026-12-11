/** An SVG drawn into a canvas and saved as an image file (posters, flight cards). */
export async function svgImageFile(
  svg: SVGSVGElement,
  size: { readonly width: number; readonly height: number },
  name: string,
  type: 'image/png' | 'image/jpeg',
  quality?: number,
): Promise<File> {
  const text = new XMLSerializer().serializeToString(svg);
  const image = new Image(size.width, size.height);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('No canvas');
  context.drawImage(image, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  if (blob === null) throw new Error('No image');
  const extension = type === 'image/png' ? 'png' : 'jpg';
  return new File([blob], `${name}.${extension}`, { type });
}
