---
name: highcharts-react
description: Highcharts React `@highcharts/react` components, series components, modules, TypeScript, bundling, chart instances, and Next.js from the bundled docs.
disable-model-invocation: true
---

# Highcharts React

Use this for the `@highcharts/react` package: component setup, Chart and series-type components, chart elements, modules, data handling, TypeScript, bundling, chart instances, and Next.js integration.

## Workflow

1. Start with `references/docs/index.md` and select every entry that matches the requested React feature.
2. Read the selected docs before coding; the docs step is complete when every component, module, wrapper API, framework integration, or chart instance behavior you plan to use is covered by docs or named as an API/declaration lookup.
3. Use local TypeScript declarations or the API reference only for exact signatures and options not covered by the docs.
4. Prefer the documented component-based API over imperative chart mutation, except where the docs require chart instance APIs.

## Boundaries

- For core Highcharts JS concepts such as axes, series behavior, styling, accessibility, exporting, and non-React chart setup, use the `highcharts-js` skill.
- For Stock, Maps, Gantt, or Morningstar domain behavior, use the `highcharts-stock`, `highcharts-maps`, `highcharts-gantt`, or `highcharts-morningstar` skill in addition to React wrapper docs.
- For Next.js or SSR, read `references/docs/react/nextjs.md` before coding and keep Highcharts rendering inside a client component.

## References

- Live docs: https://www.highcharts.com/docs/react/
