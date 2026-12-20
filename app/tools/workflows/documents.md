---
title: Review documents and OCR scans
summary: Extract text and inspect the delivered page
category: Documents
tools: node
optional: pdftotext pdftoppm tesseract python3 pdfinfo
example: node studio.mjs utility documents pdf input.pdf
technical: docs-first delivery-quality reproducible-work
keywords: PDF DOCX OCR Polish scan extraction page proof diacritics
---
1. Start with the received document and keep an intact copy. Use `utility documents pdf INPUT.pdf` for the text layer and `utility documents docx INPUT.docx` for paragraphs in the main Word document. Redirect standard output to a new UTF-8 text file if you need an editable extract.
2. An empty or unusable PDF text layer calls for a page image. Run `utility documents pdf-page INPUT.pdf 1 PAGE.png` and inspect the resulting 144 DPI image. For small or blurred type use the installed Poppler tool with a higher DPI and an explicit page range.
3. Run `utility documents ocr PAGE.png pol` for Polish and `eng+pol` for a mixed scan. Check `tesseract --list-langs` first. The route reports missing language data. Set `TESSDATA_PREFIX` to an existing tessdata directory with the needed files when available.
4. Compare the extract with the rendered page, especially names, dates, Polish diacritics, hyphenation, table cells and reading order. Record the source page number beside any text you quote. Word headers, comments and embedded images need separate review.

For a zine or exhibit, keep one review image per spread and reuse the verified text as the basis for searchable captions or accessible descriptions.
