#!/usr/bin/env python3
"""
Build a branded GREA Portal PDF from an HTML document.

    scripts/build_branded_doc.py docs/client/<file>.html <output.pdf>

Inlines every local <img src> and the brand stylesheet so the document is
self-contained, writes the inlined HTML next to the PDF, then prints it with
headless Chromium. See docs/brand/README.md.
"""
import base64, mimetypes, pathlib, re, subprocess, sys, glob

src = pathlib.Path(sys.argv[1]).resolve()
out = pathlib.Path(sys.argv[2]).resolve()
html = src.read_text()

def inline_css(m):
    href = (src.parent / m.group(1)).resolve()
    return "<style>\n" + href.read_text() + "\n</style>"

html = re.sub(r'<link rel="stylesheet" href="([^"]+)"\s*/?>', inline_css, html)

def inline_img(m):
    path = m.group(2)
    if path.startswith(("data:", "http:", "https:")):
        return m.group(0)
    f = (src.parent / path).resolve()
    mime = mimetypes.guess_type(str(f))[0] or "application/octet-stream"
    if f.suffix == ".svg":
        mime = "image/svg+xml"
    data = base64.b64encode(f.read_bytes()).decode()
    return f'{m.group(1)}data:{mime};base64,{data}{m.group(3)}'

html = re.sub(r'(<img[^>]*?src=")([^"]+)(")', inline_img, html)

standalone = out.with_suffix(".html")
standalone.write_text(html)

chrome = next(iter(sorted(glob.glob("/opt/pw-browsers/chromium-*/chrome-linux*/chrome"))), None)
if not chrome:
    sys.exit("Chromium not found under /opt/pw-browsers.")
subprocess.run(
    [chrome, "--headless", "--disable-gpu", "--no-sandbox", "--no-pdf-header-footer",
     f"--print-to-pdf={out}", standalone.as_uri()],
    check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
)
print(f"wrote {out}")
