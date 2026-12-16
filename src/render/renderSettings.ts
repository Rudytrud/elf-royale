// Process-wide render-detail knobs set by the active quality profile (read by asset loaders/materials).
export const renderSettings = { anisotropy: 8, lodScale: 2 };
export function applyRenderSettings(o: { anisotropy: number; lodScale: number }) { renderSettings.anisotropy = o.anisotropy; renderSettings.lodScale = o.lodScale; }
