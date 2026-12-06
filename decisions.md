# Decisions

## 2026-12-06 Move caption wrapping into sticker.js as wrapText
- Decision: wrapText(width, text, max) is pure, so node:test can check it; app.js passes ctx.measureText.
- Context: The wrapper lived inside app.js where it could not be tested without a canvas.
- Alternatives rejected: Test with a fake canvas (heavy for one function).
- Consequences: app.js is a little smaller; sticker.js gains one export.
