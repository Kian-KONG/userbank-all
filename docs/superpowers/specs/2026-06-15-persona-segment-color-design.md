# PersonaForm — Segment-Aware Color Treatment

**Date:** 2026-06-15
**Status:** Approved (Plan B)
**Scope:** `src/features/persona/components/PersonaForm.tsx` only

## Problem

The Create-Persona form (`PersonaForm.tsx`) already lets the user pick between
B2B and B2C personas via a two-button selector. Both buttons currently use the
same generic `primary` (blue) color for the selected state, so the segment
choice carries no visual weight — even though the rest of the product treats
B2B (blue) and B2C (green) as distinct audiences (see
`src/lib/interview-style.ts` `INTERVIEW_THEME`).

The user wants the form to "feel" like it belongs to the chosen segment
without reinventing the design system or touching unrelated screens.

## Goal

Make the B2B / B2C choice visually obvious in the form, by reusing the
existing `INTERVIEW_THEME` palette already used elsewhere
(`NorthStarCard`, `PersonaAudienceBadge`, `PersonaTag`).

Out of scope: the `CreatePersonaCard` on `PersonaLandingPage`, the avatar
component, the segment fields, the system prompt editor, the advanced
section, and any other place where the segment is shown.

## Design

### 1. Reused palette source

`src/lib/interview-style.ts` already exports:

```ts
INTERVIEW_THEME.interview_b2b.solid   = '#0096e8'  // blue
INTERVIEW_THEME.interview_b2b.soft16  = 'rgba(0, 150, 232, 0.16)'
INTERVIEW_THEME.interview_b2c.solid   = '#419e98'  // green
INTERVIEW_THEME.interview_b2c.soft16  = 'rgba(65, 158, 152, 0.16)'
```

`segmentToInterviewStyle(segment)` already maps `'B2B' → 'interview_b2b'`
and `'B2C' → 'interview_b2c'`. We will reuse this map inside the form
(no new conversion helper).

### 2. Segment selector buttons (lines ~243–259)

Today, the selected button gets `border-primary bg-primary/10 text-primary`
and the unselected button gets `border-border text-muted-foreground
hover:text-foreground`. Both look identical in tone because the "primary"
token is fixed.

After:

- The selected button uses the **segment's** `solid` color for the border
  and text, and the **segment's** `soft16` for the background.
- The unselected button is unchanged (neutral border + muted text).
- The colors are applied via inline `style` because the values are
  runtime-derived (B2B vs B2C). Tailwind classes are not sufficient here
  without two duplicate blocks of class strings.

```tsx
const segmentStyle = segmentToInterviewStyle(segment);
const theme = segmentStyle ? INTERVIEW_THEME[segmentStyle] : null;
```

```tsx
<button
  ...
  className={cn(
    'rounded-sm border px-3 py-2 text-sm font-medium transition-colors',
    segment === seg
      ? 'border-transparent text-foreground'
      : 'border-border text-muted-foreground hover:text-foreground',
  )}
  style={segment === seg && theme
    ? { backgroundColor: theme.soft16, borderColor: theme.solid, color: theme.solid }
    : undefined}
>
  {t(`persona.form.segment${seg}`)}
</button>
```

### 3. Segment-fields section accent (lines ~344–398)

Today the section is a neutral `border border-border` rounded container
with a plain title. After:

- The container's **left border** becomes a 2px segment-colored stripe
  (the top/right/bottom remain the existing neutral border).
- The section title is prefixed with an 8px (Tailwind `h-2 w-2`) filled
  circle in the segment color, sitting inline with the title text.
- The "missing fields" warning text (`text-amber-600 dark:text-amber-500`)
  is **not** changed in this plan — amber is correct for a warning and
  the user did not ask for it to be re-tinted.

Implementation: switch the wrapper from
`rounded-sm border border-border p-4 space-y-3` to a small inline-style
divider, or — preferred for readability — add a 2px left accent via an
inline `borderLeft` style on the existing container.

```tsx
const sectionStyle: CSSProperties | undefined = theme
  ? { borderLeftColor: theme.solid, borderLeftWidth: 2 }
  : undefined;

<div
  className="rounded-sm border border-border p-4 space-y-3"
  style={sectionStyle}
>
  <div className="flex items-center justify-between">
    <span className="flex items-center gap-1.5 text-sm font-medium">
      {theme && (
        <span
          aria-hidden
          className="inline-block h-2 w-2 rounded-full"
          style={{ backgroundColor: theme.solid }}
        />
      )}
      {t(segment === 'B2B' ? 'persona.form.b2bProfile' : 'persona.form.b2cProfile')}
    </span>
    {missingFields.length > 0 && (
      <span className="text-xs text-amber-600 dark:text-amber-500">
        {t('persona.form.missingCount', { count: missingFields.length })}
      </span>
    )}
  </div>
  ...grid of fields unchanged...
</div>
```

### 4. Nothing else changes

- Auto-generate section, name/description, avatar block, system prompt,
  advanced section, footer buttons — all stay as-is. The primary submit
  button keeps its default `primary` color, matching the rest of the app.
- i18n strings are unchanged. No new translation keys are needed.
- The `editing` flow is unaffected: when a persona already has
  `traits.segment`, the form initializes to that segment (existing
  behavior in the `useEffect` at line 80), and the theme derived from
  `segment` flows into the same accents.
- `dark mode`: we do **not** flip to `softDark` here. The `soft16` alpha
  is dark/light neutral and the `solid` color has enough contrast on both
  backgrounds, matching how `PersonaTag` already works.

## Files Changed

- `src/features/persona/components/PersonaForm.tsx`
  - Add imports: `CSSProperties` (from `react`), `INTERVIEW_THEME`,
    `segmentToInterviewStyle` (from `@/lib/interview-style`).
  - Compute `segmentStyle` and `theme` once at the top of the component
    body.
  - Update the two-button selector to use inline-style colors.
  - Update the segment-fields section wrapper + title row to add the
    left border accent and the colored dot.

No other files are modified. No tests are added (no test infrastructure
exists for this component; the change is purely cosmetic and verified
visually).

## Verification

1. `npm run dev` and open the "Create Persona" form.
2. Default state: B2C selected → selector button has green tint, section
   has green left stripe and green dot.
3. Click "B2B (Business)" → selector button turns blue, section left
   stripe and dot turn blue, B2B fields render.
4. Click "B2C (Consumer)" → colors flip back to green, B2C fields render.
5. Open an existing B2B persona in edit mode → form initializes with
   B2B selected and blue accents.
6. Toggle dark mode in the app top bar → accents remain readable on the
   dark background.

## Risks

- **Inline-style + Tailwind conflict:** the selector's
  `border-transparent` is overridden by the inline `borderColor`. This is
  intentional, but a future reader might be surprised. A short comment
  is included in the code explaining the override.
- **Accessibility:** the colored dot is decorative (`aria-hidden`). The
  segment is already announced via the button text. No ARIA changes
  needed.
- **Theming drift:** if `INTERVIEW_THEME` values change later, this form
  will follow. This is the desired behavior — we want one source of
  truth for segment colors.
