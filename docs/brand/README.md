# GREA Portal branding for documents

**Rule (Jeff, 2026-12-16): brand everything we produce** — specs, guides,
one-pagers, PDFs, email attachments — with the GREA Portal lockup below.

## The lockup

Matches the portal's own header (`src/components/AppHeader.tsx`): a navy band
(`#1a2744`) with the **white GREA logo**, a thin divider, then **GREA Portal**
in bold and **CROSS-OFFICE COLLABORATION TOOL** in small spaced capitals.

- `grea-logo-white.svg` — for navy backgrounds (the header band). Same file as
  `public/grea-logo.svg`.
- `grea-logo-navy.svg` — for white backgrounds. Same file as
  `public/grea-logo-navy.svg`.
- `brand.css` + `header.html` — drop-in HTML/CSS for documents. Inline the
  logo as a `data:` URI so a document renders on its own and prints to PDF.

Palette (from `src/app/globals.css`): navy `#1a2744`, gold `#c9a84c`, greys
`#f8f9fa` / `#e9ecef` / `#868e96` / `#495057`. Body font: the system sans
stack the portal uses.

## Making a branded PDF

Write the document as HTML using `brand.css` and the header, then:

```bash
scripts/build_branded_doc.py docs/client/<file>.html <output.pdf>
```

The script inlines the logo and images and prints with headless Chromium.

## Writing for GREA

- No em dashes in anything external. Use colons, commas or full stops.
- Don't take blame on GREA's behalf; state what changed and why.
- Client-facing documents never carry internal notes: no file paths, no
  database detail, no pricing strategy.
