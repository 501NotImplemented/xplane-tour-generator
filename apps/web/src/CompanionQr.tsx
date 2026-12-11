/**
 * A QR code for the companion page (plan, section 22, ideas from AiROGUIDE,
 * item 3): the tablet's camera opens the page, and the pairing code rides
 * after # so it pairs without typing. Drawn as SVG squares, no network.
 */
import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { CompanionQrSize } from './companion-qr.constants';

/** The page's address with the pairing code after #, which never reaches the server's log. */
export function companionQrText(url: string, code: string | null): string {
  return code === null ? url : `${url}#code=${code}`;
}

export function CompanionQr({ text, label }: { readonly text: string; readonly label: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    let d = '';
    for (let row = 0; row < count; row += 1)
      for (let column = 0; column < count; column += 1)
        if (qr.isDark(row, column)) d += `M${column} ${row}h1v1h-1z`;
    return { size: count, path: d };
  }, [text]);
  const quiet = CompanionQrSize.quietModules;
  const box = quiet + size + quiet;
  return (
    <svg
      className="companion-qr"
      role="img"
      aria-label={label}
      width={CompanionQrSize.pixels}
      height={CompanionQrSize.pixels}
      viewBox={`${-quiet} ${-quiet} ${box} ${box}`}
      shapeRendering="crispEdges"
    >
      <title>{label}</title>
      <rect x={-quiet} y={-quiet} width={box} height={box} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
