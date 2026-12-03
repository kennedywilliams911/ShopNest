/**
 * Optional scroll-world (oso95/scroll-world) flight.
 *
 * scroll-world is an agent skill that GENERATES scroll-scrubbed camera videos with
 * paid services (Higgsfield + Monid). Those clips can't be made from the repo alone,
 * so this ships disabled. After you run the skill and place its output in
 * /public/world, replace `null` with a config like the example below and the landing
 * page will use it instead of the built-in 3D market flight.
 */
export type WorldConfig = Record<string, unknown>;

export const worldConfig: WorldConfig | null = null;

/* Example:
export const worldConfig: WorldConfig = {
  hint: "scroll to enter the market",
  nav: false,
  diveScroll: 1.3,
  connScroll: 0.9,
  sections: [
    { id: "phones", label: "Phones", still: "/world/phones.webp", clip: "/world/phones.mp4",
      accent: "#F7B500", title: "Phones and tablets", body: "Unlocked, warrantied, delivered." },
    { id: "fashion", label: "Fashion", still: "/world/fashion.webp", clip: "/world/fashion.mp4",
      accent: "#C2274B", title: "Fashion", body: "Everyday wear and accessories.",
      cta: { primary: { label: "Shop now", href: "/products" } } },
  ],
  connectors: ["/world/phones-to-fashion.mp4"],
};
*/
