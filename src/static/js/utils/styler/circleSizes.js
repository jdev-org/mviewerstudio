import { DEFAULT_SYMBOL } from "./constants.js";

/**
 * Scale circle areas between minimum and maximum sizes using class midpoints.
 * Constant series use the maximum diameter; empty rules produce no sizes.
 * @param {Object[]} rules Classes containing numeric min and max boundaries.
 * @param {number} maxSize Diameter of the largest circle in pixels.
 * @param {number} [minSize=DEFAULT_SYMBOL.minSize] Smallest diameter, capped at maxSize.
 * @returns {number[]} One diameter per class, in the original order.
 */
export const calculateCircleSizes = (
  rules,
  maxSize,
  minSize = DEFAULT_SYMBOL.minSize
) => {
  if (rules.length === 0) return [];
  const values = rules.map((rule) => rule.min / 2 + rule.max / 2);
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const range = maximum - minimum;
  if (range === 0) return values.map(() => maxSize);
  const minimumDiameter = Math.min(minSize, maxSize);
  return values.map((value) => {
    const ratio = (value - minimum) / range;
    return Math.sqrt(
      minimumDiameter ** 2 + ratio * (maxSize ** 2 - minimumDiameter ** 2)
    );
  });
};

/**
 * Calculate default cluster diameters from the midpoint of each count interval.
 * Normalize class midpoints so the first and last classes span the full radius range.
 * @param {Object[]} rules Positive count intervals with numeric min and max.
 * @param {number} minRadius Minimum radius in pixels.
 * @param {number} maxRadius Maximum radius in pixels.
 * @returns {number[]} Diameters matching the editor and GeoStyler conversion convention.
 */
export const calculateClusterSizes = (rules, minRadius, maxRadius) => {
  if (rules.length === 0) return [];
  const midpoints = rules.map((rule) => rule.min / 2 + rule.max / 2);
  const minimum = Math.min(...midpoints);
  const maximum = Math.max(...midpoints);
  const range = maximum - minimum;
  return midpoints.map((effectif) => {
    let ratio = 0;
    if (range > 0) ratio = (effectif - minimum) / range;
    const radius = minRadius + Math.sqrt(ratio) * (maxRadius - minRadius);
    return radius * 2;
  });
};
