import { renderChartSvg } from '@tanstack/charts';
import type { ChartSvgRenderer } from '@tanstack/charts';

/**
 * The server can't know a card's size, so it draws at a guessed one. These renderers make the drawing follow its
 * box, so the first paint already has the geometry the browser draws once it has measured the box. Both need a
 * chart with no margin: axis labels are HTML around the plot (see `DashboardChart`), as text must not stretch.
 */

/** For lines: the drawing stretches to its box, while strokes and dashes keep their size. */
export const renderStretchedSvg: ChartSvgRenderer = (scene, options) =>
  renderChartSvg(scene, options).replace(
    '<svg ',
    '<svg preserveAspectRatio="none" '
  );

const POSITION_ATTRIBUTE = / (x|x1|x2|width|y|y1|y2|height)="(-?[\d.]+)"/g;

/** For bars: positions are shares of the box, so corner radii and pattern fills are never stretched. */
export const renderProportionalSvg: ChartSvgRenderer = (scene, options) =>
  renderChartSvg(scene, options)
    .replace(/ viewBox="[^"]*"/, '')
    .replace(POSITION_ATTRIBUTE, (_match, name: string, value: string) => {
      const size =
        name.startsWith('x') || name === 'width' ? scene.width : scene.height;
      return ` ${name}="${(Number(value) / size) * 100}%"`;
    });
