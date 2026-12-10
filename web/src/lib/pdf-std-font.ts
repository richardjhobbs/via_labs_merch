// pdfkit opens every document in Helvetica and loads it from its own package folder, which is missing once
// deployed (found 10 Dec 2026: every PDF failed in production with "Cannot load the standard font"). Registering
// it from an import makes the build carry it. @types/pdfkit does not declare these 0.21 exports yet.
// @ts-expect-error registerStdFonts is exported by pdfkit 0.21 but not typed
import { registerStdFonts } from 'pdfkit';
// @ts-expect-error the standard font data modules carry no types
import Helvetica from 'pdfkit/standard-fonts/Helvetica';

registerStdFonts(Helvetica);
export const STD_FONTS_READY = true;
