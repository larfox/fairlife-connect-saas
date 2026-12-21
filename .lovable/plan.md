# Purple contrast for pages and fields

## Current styling

The shared light theme uses white for the page, cards, and popovers, with very pale gray borders. Inputs, textareas, and select fields also use the page background, so their boundaries can blend into surrounding content. The left navigation is almost white as well.

## Visual direction

- Introduce a coordinated purple palette through the existing design tokens: deep purple for primary actions and active navigation, pale lavender for supporting surfaces, and light neutral cards and fields.
- Give the signed-in workspace a subtle lavender page background, a dark purple left navigation, and a lighter contrasting top bar.
- Make cards easier to separate with clearer borders and restrained shadows while retaining the compact spacing.
- Make inputs, textareas, select fields, and popovers visually distinct with light surfaces, stronger purple-gray borders, readable placeholders, and a clear purple focus ring.
- Strengthen table headings, row hover/selected states, tabs, and outline buttons so users can identify sections and interactive elements.
- Preserve existing red, yellow, green, and blue clinical/status colors for warnings, waiting, completion, and service states; do not recolor every element purple.
- Provide equivalent contrast in the existing dark color scheme, without adding a theme toggle or changing any workflow, data, or report logic.
- Use semantic tokens and existing component variants rather than introducing fixed purple utility classes throughout pages.

## Implementation steps

1. Update the light and dark color tokens in `src/index.css`, including primary, accent, muted, border/input, ring, popover, and sidebar roles.
2. Update the shared field controls (`input`, `textarea`, and `select`) so their backgrounds, borders, hover/focus states, and dropdown highlights use the new contrast consistently.
3. Update shared cards, tables, tabs, and relevant button variants for clearer grouping and selected states.
4. Adjust the app shell and sidebar to use the dark/light purple hierarchy; replace fixed foreground colors only in the elements touched by this styling change.
5. Check text and control contrast, keyboard focus visibility, compact desktop layouts, and phone layouts. Run the existing navigation and offline tests and confirm the public page has no layout regression.
6. Record any signed-in visual checks that remain unavailable because this project's external sign-in cannot be automated.

## Technical notes

- Styling remains in Tailwind CSS v3 and the existing shadcn-style components.
- Color definitions stay as HSL channel values in `src/index.css`; any genuinely new color role will also be registered in `tailwind.config.ts`.
- No database, authentication, offline-sync, reporting, or form-submission changes are needed.
