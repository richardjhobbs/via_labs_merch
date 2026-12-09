# Example documents for the tech pack assessment

Four made-up documents for one made-up customer (Maison Corvelle SAS), each of a different quality, to upload under Styles, "Start from a tech pack". The PDFs are built by `make-examples.cjs` (`node make-examples.cjs <folder>`, Playwright); the spreadsheet was written by hand.

| File | What it is | What the assessment should find |
|---|---|---|
| `MC-2701 Chemise Oxford tech pack v2.pdf` | A complete, consistent tech pack | Little or nothing |
| `MC-2714 Veste Atelier tech pack Rev A.pdf` | A workable tech pack with gaps | No fabric weight; "Bleu de travail" has no colour standard; binding and hanger loop not specified; no tolerance on C, D and G; sleeve length goes 63, 64.5, 63.5, 67; centimetres and inches mixed; embroidery with no size or position; no testing. From the document: 4 buttons on the sketch against 5 in the BOM; hem 3 cm on the sketch against 2 cm in the notes; contrast binding with no colour; "as per reference sample" with no reference |
| `MC-2720 KORVO hoodie.pdf` | A creator brand's one-pager | No BOM, no measurement chart, no colour standards, logo with no size or position, drawcords drawn but not wanted |
| `MC-2733 Pantalon Cargo measurement spec.xlsx` | A measurement spec only | Waist jumps from 42 to 52 at XL; inseam tolerance 10; thigh listed twice with different values; no tolerance on the pocket rows. No BOM questions, since it is a spec |
