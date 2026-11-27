# Invoice assets

Used by `../invoice-template.tsx` (the invoice PDF), which rebuilds Inoma's
Illustrator invoice; the same design as `make_invoice.py` in the Vault
(`inoma-digital/invoicing/`).

- `Poppins-400.ttf`, `Poppins-600.ttf`, `Poppins-700.ttf`: Poppins (SIL Open
  Font License, `Poppins-OFL.txt`), Latin subset, converted from the WOFF2
  files of the original template. `../invoice-metrics.ts` holds their
  character widths; regenerate it if these files change.
- `BebasKai.otf`: Bebas Kai, a subset rebuilt from the glyphs embedded in the
  original invoice PDF. It only has the letters of the template's labels
  (` :ABCDEILNOPQRSTUVXYaeilnotu`): INVOICE, DESCRIPTION, QTY, Unit PRICE,
  SUBtotal, SUBTOTAL, DISCOUNT, TAX, Total Due, PAID, VOID. Any other text in
  it renders blank.
- `pattern.png`: the blue pattern, bottom left of the last page.

Traced into the export routes by `outputFileTracingIncludes` in `next.config.ts`.
