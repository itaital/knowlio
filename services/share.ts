export type ShareOutcome = 'shared' | 'cancelled' | 'downloaded' | 'copied' | 'failed';

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

// Web Share with the image when the device supports sharing files; otherwise the image is
// downloaded and the text (with the site link) copied.
export async function shareImageFile(blob: Blob, fileName: string, title: string, text: string): Promise<ShareOutcome> {
  const file = new File([blob], fileName, { type: blob.type || 'image/png' });
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    } catch (error) {
      if (isAbort(error)) return 'cancelled';
      console.warn('Sharing the image failed; downloading it instead', error);
    }
  }
  try {
    downloadBlob(blob, fileName);
  } catch (error) {
    console.error('Downloading the image failed', error);
    return (await copyText(text)) ? 'copied' : 'failed';
  }
  await copyText(text);
  return 'downloaded';
}

// Text-only share (the "share all quotes" button).
export async function shareText(title: string, text: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (error) {
      if (isAbort(error)) return 'cancelled';
      console.error('Error sharing', error);
    }
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}
