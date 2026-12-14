# Test behavior

Use when tests are in scope or a reviewed behavior has a concrete failure mode that tests may miss.

- Match assertions to the behavior they claim to protect. Check whether mocks preserve the relevant production shape, timing, and errors.
- Look for a specific branch or failure scenario that a current test would pass despite broken behavior. Name the assertion or fixture that would expose it.
- Check order dependence, timing assumptions, and brittle selectors only when they create a plausible failure or blind spot.

The absence of a test by itself is not a finding. Return candidates using [_shared.md](_shared.md).
