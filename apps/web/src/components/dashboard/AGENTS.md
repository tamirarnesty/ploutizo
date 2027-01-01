# Dashboard

## Charts

Charts use [TanStack Charts](https://tanstack.com/charts/latest)
(`@tanstack/charts`) through `DashboardChart` in
`apps/web/src/components/dashboard/chart`. The server draws every chart in full,
and nothing may move when the browser takes over.

The server can't know a card's size, so geometry follows its box instead of being
measured:

| Concern | How |
| ------- | --- |
| Plot | `margin: 0` and `guides: false`. Lines use `renderStretchedSvg`; bars use `renderProportionalSvg`, which keeps corners and patterns unstretched |
| Axis labels | HTML placed by percentage (`xLabels`, `yAxis`), never SVG text, which would stretch |
| Label density | Container queries (`bucketLabelVisibility`, `amountLabelVisibility`), never a measurement |
| Bar thickness | Shares of the row (`categoryBarLayout`), not pixels |
| Definition | Built from props alone in `useMemo`: no `window`, clock or random values |

Product rules:

| Concern | How |
| ------- | --- |
| Tooltip | The library's `tooltip` with `portal` and structured `content`; `DashboardChart` draws it with `ChartTooltipCard`. `content` is also what a screen reader hears |
| Pointer and keyboard targets | One mark owns interaction, one point per bucket or row; wrap the others in `decorative` |
| Legend | `legend` on `DashboardChart`, only when there is a prior period. When each row has its own colour it explains the treatment (solid vs faded neutral), not a hue |
| Prior period | The current series' colour, faded (`fadedColour` in `dashboardChartColour.ts`), plus dashed (`6 4`, butt caps) for lines |
| In-progress buckets | The same fade, dotted (`0 5`, round caps) so it never reads as prior; one `FADED_OPACITY` for every de-emphasised mark |
| Missing values | `null` in data, not `0`: the line breaks, and the tooltip leaves the series out |
| Amounts and dates | Numeric in data; format in axis labels, tooltip `content` and `table` with the same formatter |
| Exact values | `table` on `DashboardChart` is required: the same figures for screen readers |
| Loading / refetch | No spinner. `placeholderData` keeps the previous chart, dimmed, until new data arrives; a skeleton only when there is none; empty state only after the fetch settles. Reference: `DashboardOverviewMetricCard` |
