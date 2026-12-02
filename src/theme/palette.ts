import { paletteBaseTheme, registerPalette, type PaletteVariant } from "@tatious/ui";

/**
 * Glaze Library's own palette for the shared design system, built from the
 * app's original clay / terracotta / sage scheme: clay-brown ink on warm
 * cream stock, terracotta as the action colour, sage as the selection, and
 * butter as the small "pop" (new, highlights). Dark mode keeps the warm earth
 * board with a sage selection slab, so the brightest mark is what's chosen.
 */
export const GLAZE_PALETTE: PaletteVariant = {
  id: "glaze-library",
  label: "Clay & sage",
  family: "glaze-library",
  light: {
    paper: "#fbf6ee",
    raised: "#ffffff",
    ink: "#3a281d",
    accent: "#f9825a",
    onAccent: "#2c1408",
    selection: "#4b5c39",
    onSelection: "#fbf6ee",
    pop: "#fde68a",
    onPop: "#3a281d",
    // Fields, hovers and the panels' second sheet are tinted from the sage
    // (sage-400), not the terracotta, which mixes toward a salmon pink.
    tint: "#8a9a6f",
  },
  dark: {
    paper: "#1c1814",
    raised: "#27211b",
    ink: "#f6ecdd",
    accent: "#ff9670",
    onAccent: "#2c1408",
    selection: "#c2cdaa",
    onSelection: "#1c1814",
    pop: "#fcd34d",
    onPop: "#2c1408",
    tint: "#8a9a6f",
  },
};

registerPalette(GLAZE_PALETTE);

export const GLAZE_THEME = paletteBaseTheme(GLAZE_PALETTE);
export const APPEARANCE_STORAGE_KEY = "glazelibrary";
