// "Open file" opens the file in the browser when the browser can show it (founder, 10 Dec 2026: a forced download
// opened the save dialog, which read as a file picker). Anything else still downloads under its own name.
const VIEWABLE = /\.(pdf|png|jpe?g|webp|gif|txt)$/i;
export const signedOpts = (filename: string | null | undefined): { download?: string } =>
  filename && !VIEWABLE.test(filename) ? { download: filename } : {};
