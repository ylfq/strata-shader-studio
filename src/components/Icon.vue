<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number; stroke?: number }>(), { size: 18, stroke: 1.65 })
const splitPath =
  '<path d="M5.5 12H19M9 12c3.5 0 2.5-7 6.5-7H19M9 12c3.5 0 2.5 7 6.5 7H19"/><rect x="2.5" y="10.5" width="3" height="3" rx=".6"/><g fill="currentColor" stroke="none"><circle cx="20" cy="5" r="1.8"/><circle cx="20" cy="12" r="1.8"/><circle cx="20" cy="19" r="1.8"/></g>'
const paths: Record<string, string> = {
  split: splitPath,
  combine: '<g transform="translate(24 0) scale(-1 1)">' + splitPath + '</g>',
  math: '<path d="M16 4c-2-2-5-1-6 4L8 18c-.5 2.5-2 3-4 2M6 10h8m1 3 5 7m0-7-5 7"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off':
    '<path d="m3 3 18 18M9 5.4a12 12 0 0 1 3-.4c6.5 0 10 7 10 7a18 18 0 0 1-3 3.8M6.6 6.6A20 20 0 0 0 2 12s3.5 7 10 7a12 12 0 0 0 5.4-1.4m-7.6-7.8a3 3 0 0 0 4.4 4.4"/>',
  time: '<circle cx="12" cy="12" r="8.6"/><path d="M12 6v6l4 2"/>',
  value: '<path d="m8 3-2 18m11-18-2 18M3 9h18M2 15h18"/>',
  add: '<path d="M12 4v16M4 12h16"/>',
  subtract: '<path d="M4 12h16"/>',
  product: '<path d="m6 6 12 12M18 6 6 18"/>',
  divide:
    '<path d="M4 12h16"/><g fill="currentColor" stroke="none"><circle cx="12" cy="6" r="1.6"/><circle cx="12" cy="18" r="1.6"/></g>',
  sin: '<path d="M2 12c4-12 6-12 10 0s6 12 10 0"/>',
  cos: '<path d="M2 5c6 0 5 14 10 14s5-14 10-14"/>',
  abs: '<path d="M3 5v14M7 6l5 12 5-12m4-1v14"/>',
  fract: '<path d="m2 17 6-11v12l7-12v12l7-12"/>',
  min: '<path d="m4 7 8 9 8-9M5 20h14"/>',
  max: '<path d="m4 17 8-9 8 9M5 4h14"/>',
  play: '<path d="m7 4 13 8-13 8z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3.3"/>',
  rewind: '<path d="M5 5v14m13-14L8 12l10 7z"/>',
  uv: '<path d="M4 4v16h16M8 4v12h12M4 9h16M13 4v16"/>',
  marble:
    '<path d="M2 9c3 1 4-6 9-6 6 0 6 5 11 2M2 14c5 1 5-8 11-7 4 1 4 4 9 2M2 19c7 1 6-9 12-8 4 1 5 3 8 2M7 21c3-2 3-7 7-6 3 0 4 2 8 1M13 20c3-2 4 1 8-1"/>',
  noise: '<path d="M2 13h3l2-7 4 13 3-15 3 12 2-5h3"/>',
  perlin:
    '<path d="M3 8c4-4 7 4 11 0s4-3 7 0M3 14c3 4 7-4 11 0s4 3 7 0"/><circle cx="7" cy="11" r="1.2" fill="currentColor" stroke="none"/><circle cx="17" cy="11" r="1.2" fill="currentColor" stroke="none"/>',
  simplex: '<path d="m12 3 9 16H3zM7.5 11h9M12 19 7.5 11M12 19l4.5-8"/>',
  ridged: '<path d="m2 18 5-11 4 7 4-9 7 13"/><path d="m6 19 3-5 3 3 3-6 4 8" opacity=".65"/>',
  voronoi: '<path d="m3 5 5-2 5 5-2 5-6 2-3-4zM13 8l6-4 3 5-2 6-6 2-3-4M5 15l2 5 6 1 1-4M20 15l2 5"/>',
  crackle: '<path d="M3 4h18v16H3zM9 4l2 6-5 4m5-4 6 2 4-4m-10 2 1 10m5-8-2 8"/>',
  white:
    '<g fill="currentColor" stroke="none"><rect x="4" y="4" width="3" height="3" rx=".5"/><rect x="11" y="4" width="3" height="3" rx=".5"/><rect x="17" y="6" width="3" height="3" rx=".5"/><rect x="7" y="9" width="3" height="3" rx=".5"/><rect x="14" y="10" width="3" height="3" rx=".5"/><rect x="4" y="14" width="3" height="3" rx=".5"/><rect x="10" y="15" width="3" height="3" rx=".5"/><rect x="17" y="14" width="3" height="3" rx=".5"/><rect x="6" y="18" width="2.5" height="2.5" rx=".5"/><rect x="14" y="18" width="2.5" height="2.5" rx=".5"/></g>',
  wave: '<path d="M2 8c4-7 6 7 10 0s6 7 10 0M2 15c4-7 6 7 10 0s6 7 10 0"/>',
  checker:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/><path d="M4 4h7v7H4zm9 9h7v7h-7z" fill="currentColor" stroke="none"/>',
  ramp: '<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M6 9v6m3-7v8m3-8v8m3-8v8m3-8v8" stroke-dasharray="1 2"/>',
  mix: '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>',
  multiply: '<path d="m6 6 12 12M18 6 6 18"/>',
  output: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
  nodes:
    '<rect x="2.5" y="8.5" width="6" height="6" rx="1.3"/><rect x="16" y="2.5" width="5.5" height="5.5" rx="1.2"/><rect x="16" y="16" width="5.5" height="5.5" rx="1.2"/><path d="M8.5 11.5h2q2 0 2-2V7q0-2 2-2H16M12.5 10v7q0 2 2 2H16"/>',
  library: '<rect x="3" y="4" width="4" height="16" rx="1"/><rect x="9.5" y="4" width="4" height="16" rx="1"/><path d="m16 6 3-1 3 14-3 1z"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  workspace:
    '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  folder:
    '<path d="M3 7V5.5A1.5 1.5 0 0 1 4.5 4H10l2 3h7.5A1.5 1.5 0 0 1 21 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4"/>',
  search: '<circle cx="10" cy="10" r="6.6"/><path d="m15 15 5 5"/>',
  sliders:
    '<path d="M3 6h5m5 0h8M3 12h11m5 0h2M3 18h2m5 0h11"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>',
  pointer: '<path d="m5 3 14 10-7 1.2-3.4 6.3z"/>',
  hand: '<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v5c0 5-2.5 7-7 7-2.4 0-4-1.2-5.5-3L4 13a1.6 1.6 0 0 1 2.4-2z"/>',
  fit: '<path d="M3 9V4h5m8 0h5v5m0 7v5h-5m-8 0H3v-5"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/></g>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  undo: '<path d="M8 4 3 9l5 5M4 9h10a6 6 0 0 1 0 12"/>',
  redo: '<path d="m16 4 5 5-5 5m4-5H10a6 6 0 0 0 0 12"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  export: '<path d="M12 15V3m-4 4 4-4 4 4M4 14v5a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-5"/>',
  screen: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>',
  plane: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 15 15 4"/>',
  sphere:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4.5" ry="9" transform="rotate(-35 12 12)"/><path d="M4 15c5 1 12-3 16-6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.7 2.7 0 0 1 5.4.2c0 2.1-2.7 2.3-2.7 4m0 3h.01"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M5 9h1m2 0h1m2 0h1m2 0h1m2 0h1M5 12h1m2 0h1m2 0h1m2 0h1m2 0h1M8 15h8"/>',
  reset: '<path d="M3.5 10A8.5 8.5 0 1 1 5 17m-1.5-7V4m0 6h6"/>',
  activity: '<path d="M2 12h5l2-6 5 12 2-6h6"/>',
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1"/>',
  link: '<path d="m10 14 4-4m-5 1 3-3m-5 4-2 2a3.5 3.5 0 0 0 5 5l3-3m-2-8 3-3a3.5 3.5 0 0 1 5 5l-2 2"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 3v8m4-8v8"/>',
  book: '<path d="M3 4c4-1 6 0 9 2 3-2 5-3 9-2v14c-4-1-6 0-9 2-3-2-5-3-9-2zM12 6v14"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>',
  terminal: '<path d="m4 7 5 5-5 5m9 0h7"/>',
  expand: '<path d="M14 3h7v7m0-7-8 8M10 21H3v-7m0 7 8-8"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m4 17 5-5 3 3 4-6 5 8"/>',
  json: '<path d="M9 3H7c-2 0-2 2-2 3v3c0 2-1 3-3 3 2 0 3 1 3 3v3c0 2 0 3 2 3h2m6-18h2c2 0 2 2 2 3v3c0 2 1 3 3 3-2 0-3 1-3 3v3c0 2 0 3-2 3h-2"/>',
}
function iconPath(name: string) {
  if (name.startsWith('split.')) return paths.split
  if (/^wgsl\.make[iub]?vec[234]$/.test(name)) return paths.combine
  return paths[name] ?? (name.startsWith('wgsl.') ? paths.math : paths.nodes)
}
</script>
<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="stroke"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    v-html="iconPath(name)"
  />
</template>
