/** Save an image or copy it to the clipboard: the flight card and the pilot card. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';

export function ShareButtons({ image }: { readonly image: () => Promise<File> }) {
  const { t } = useTranslation();
  const [note, setNote] = useState<string>();
  return (
    <p>
      <button
        type="button"
        onClick={async () => {
          const file = await image();
          const url = URL.createObjectURL(file);
          const link = document.createElement('a');
          link.href = url;
          link.download = file.name;
          link.click();
          URL.revokeObjectURL(url);
        }}
      >
        {t(CommonKey.shareSave)}
      </button>{' '}
      <button
        type="button"
        onClick={async () => {
          try {
            const file = await image();
            await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]);
            setNote(t(CommonKey.shareCopied));
          } catch {
            setNote(t(CommonKey.shareCopyFailed));
          }
        }}
      >
        {t(CommonKey.shareCopy)}
      </button>{' '}
      {note !== undefined && <small className="muted">{note}</small>}
    </p>
  );
}
