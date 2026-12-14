# User interface

Use for in-scope interactive UI, visual state, or localized user-facing content.

- Trace the user action and resulting state, including keyboard and focus behavior, accessible names, and error feedback.
- Check translation keys, interpolation, date/number formatting, and layout assumptions against the project's actual localization setup.
- Ground a finding in the rendered or reachable behavior when available. If static source cannot establish a visual or accessibility outcome, give the precise observation needed.

For an execution-authorized review of a changed table or grid, render representative content and run the [layout check](../scripts/layout/check.mjs) against an HTML file or a review URL. From any directory:

```sh
layout="$HOME/.agents/skills/review-all/scripts/layout"
node "$layout/check.mjs" path/to/rendered.html '.table-wrapper'
```

Pass the CSS selector for the visible scrolling container when the component should contain its own overflow. Omit the selector to check only the document. Use a rendered fixture for signed-in or asynchronous states unless the URL reliably serves the intended content. The helper runs in a fresh Chrome session at 320, 390, and 1024 CSS pixels and prints document and container widths. Exit 0 means the measured layout fits, 1 identifies overflow or clipped container content, and 2 means the check could not complete. Compare the same content and widths across revisions when attributing a regression.

The helper uses installed Chrome, or a Chromium executable supplied through `CHROME_PATH`. If its driver is missing, install the pinned dependency with `npm ci --prefix "$layout" --ignore-scripts`.

Return candidates using [_shared.md](_shared.md).
