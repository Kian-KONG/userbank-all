# PersonaForm Segment-Aware Color Treatment — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the B2B / B2C choice visually obvious in `PersonaForm.tsx` by reusing `INTERVIEW_THEME` (B2B blue `#0096e8`, B2C green `#419e98`) for the segment selector buttons and the segment-fields section accent.

**Architecture:** All colors flow from a single source of truth — `INTERVIEW_THEME` in `src/lib/interview-style.ts`. The form derives the theme once per render via the existing `segmentToInterviewStyle` helper and applies it via inline `style` props to two existing UI elements. No new components, no new tokens, no new translations.

**Tech Stack:** React 19, TypeScript, Tailwind utility classes, inline `CSSProperties` for runtime-derived colors, i18next (no new keys).

**Spec:** `docs/superpowers/specs/2026-06-15-persona-segment-color-design.md`

**Note on tests:** The spec states this component has no existing test infrastructure. The change is purely cosmetic; verification is manual via the dev server. Do not add new test files.

---

## File Structure

Files touched (one file only):

- **Modify:** `src/features/persona/components/PersonaForm.tsx`
  - Add 2 imports: `CSSProperties` (type-only from `react`), `INTERVIEW_THEME` + `segmentToInterviewStyle` (values from `@/lib/interview-style`).
  - Derive `segmentStyle` and `theme` once at the top of the component body.
  - Update the segment-selector `<button>` block (lines ~243–259) to apply `soft16` background + `solid` border/text inline when selected.
  - Update the segment-fields section wrapper (lines ~344–398) to add a 2px `solid` left border and a colored dot next to the section title.

No new files. No deletions. No other modules modified.

---

### Task 1: Wire `INTERVIEW_THEME` into the form and re-color the segment selector

**Files:**
- Modify: `src/features/persona/components/PersonaForm.tsx` (imports at top, derived values near the other `useMemo` blocks, JSX for the two-button selector)

- [ ] **Step 1: Add the new imports**

In `src/features/persona/components/PersonaForm.tsx`, edit the existing import on line 1 to also pull in `CSSProperties` (type-only):

```tsx
import { useEffect, useState, useRef, useMemo, type CSSProperties, type FormEvent } from 'react';
```

Then add a new import line near the other `lib` imports (after `import { cn } from '@/lib/utils';` on line 21):

```tsx
import { INTERVIEW_THEME, segmentToInterviewStyle } from '@/lib/interview-style';
```

- [ ] **Step 2: (Intentionally skipped — see Task 2)**

The `theme` and `segmentStyle` derivations that were originally listed here
are now introduced in Task 2, where `theme` is actually consumed by the
segment-fields section wrapper. Task 1 only needs the new import line and
the new button JSX (per-button `segTheme` lookup).

- [ ] **Step 3: Update the two-button selector to use segment colors**

Find the current block (lines ~243–259):

```tsx
<div className="grid grid-cols-2 gap-2">
  {(['B2C', 'B2B'] as const).map((seg) => (
    <button
      key={seg}
      type="button"
      onClick={() => setSegment(seg)}
      className={cn(
        'rounded-sm border px-3 py-2 text-sm font-medium transition-colors',
        segment === seg
          ? 'border-primary bg-primary/10 text-primary'
          : 'border-border text-muted-foreground hover:text-foreground',
      )}
    >
      {t(`persona.form.segment${seg}`)}
    </button>
  ))}
</div>
```

Replace it with:

```tsx
<div className="grid grid-cols-2 gap-2">
  {(['B2C', 'B2B'] as const).map((seg) => {
    const segTheme = INTERVIEW_THEME[segmentToInterviewStyle(seg) ?? 'interview_b2b'];
    const isSelected = segment === seg;
    return (
      <button
        key={seg}
        type="button"
        onClick={() => setSegment(seg)}
        aria-pressed={isSelected}
        className={cn(
          'rounded-sm border px-3 py-2 text-sm font-medium transition-colors',
          isSelected
            ? 'border-transparent'
            : 'border-border text-muted-foreground hover:text-foreground',
        )}
        style={isSelected
          ? { backgroundColor: segTheme.soft16, borderColor: segTheme.solid, color: segTheme.solid }
          : undefined}
      >
        {t(`persona.form.segment${seg}`)}
      </button>
    );
  })}
</div>
```

Notes for the engineer:
- `border-transparent` + inline `borderColor` keeps the selected button at 1px border width, matching the unselected `border-border`. The `border-primary` Tailwind class is removed because we no longer want a generic primary tint — the segment color replaces it.
- `aria-pressed` is added for accessibility (segment selector behaves like a toggle group).
- `segTheme` is resolved per-button so even the *unselected* button has a known theme to fall back on if anything in the future reads it; it is not currently used in the unselected branch.

- [ ] **Step 4: Type-check**

Run from `userbank-web/`:

```bash
npx tsc --noEmit
```

Expected: no errors. (Project has `tsconfig.app.json`; if `tsc` complains about scope, use `npx tsc -p tsconfig.app.json --noEmit` instead.)

- [ ] **Step 5: Commit**

```bash
git add src/features/persona/components/PersonaForm.tsx
git -c user.email=opencode@local -c user.name=opencode commit -m "feat(persona-form): tint segment selector with INTERVIEW_THEME colors"
```

---

### Task 2: Add the segment-fields section accent (left border + colored dot)

**Files:**
- Modify: `src/features/persona/components/PersonaForm.tsx` (segment-fields section JSX, lines ~344–398)

- [ ] **Step 1: Add the accent to the section wrapper**

First, add the `theme` and `segmentStyle` derivations to the component body.
Immediately after the existing `const segmentFields = useMemo(...)` line,
insert:

```tsx
const segmentStyle = segmentToInterviewStyle(segment);
const theme = segmentStyle ? INTERVIEW_THEME[segmentStyle] : null;
```

Then refactor the per-button JSX in the segment selector (the block Task 1
added) to use this top-level `theme` instead of computing `segTheme` per
iteration. The `.map` callback should collapse from:

```tsx
{(['B2C', 'B2B'] as const).map((seg) => {
  const segTheme = INTERVIEW_THEME[segmentToInterviewStyle(seg) ?? 'interview_b2b'];
  const isSelected = segment === seg;
  return (
    <button
      ...
      style={isSelected
        ? { backgroundColor: segTheme.soft16, borderColor: segTheme.solid, color: segTheme.solid }
        : undefined}
    >
      {t(`persona.form.segment${seg}`)}
    </button>
  );
})}
```

to:

```tsx
{(['B2C', 'B2B'] as const).map((seg) => {
  const isSelected = segment === seg;
  return (
    <button
      ...
      style={isSelected && theme
        ? { backgroundColor: theme.soft16, borderColor: theme.solid, color: theme.solid }
        : undefined}
    >
      {t(`persona.form.segment${seg}`)}
    </button>
  );
})}
```

Rationale: `theme` is already the resolved segment theme; recomputing it
per-button is wasted work. The `?? 'interview_b2b'` fallback is removed
because the runtime input is always `'B2B' | 'B2C'`, never `null`, and we
now have a single, top-level `theme` whose null state we already check.

Finally, add the accent to the section wrapper. Find the section wrapper
div (line ~344):

```tsx
<div className="rounded-sm border border-border p-4 space-y-3">
  <div className="flex items-center justify-between">
    <span className="text-sm font-medium">
      {t(segment === 'B2B' ? 'persona.form.b2bProfile' : 'persona.form.b2cProfile')}
    </span>
    {missingFields.length > 0 && (
      <span className="text-xs text-amber-600 dark:text-amber-500">
        {t('persona.form.missingCount', { count: missingFields.length })}
      </span>
    )}
  </div>
```

Replace it with:

```tsx
<div
  className="rounded-sm border border-border p-4 space-y-3"
  style={theme ? { borderLeftColor: theme.solid, borderLeftWidth: 2 } : undefined}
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
```

Notes for the engineer:
- `borderLeftWidth: 2` overrides only the left edge; the other three sides keep `border-border` from the Tailwind class.
- The dot is decorative (`aria-hidden`); the section is already labeled by the title text.
- When `segment` is somehow neither B2B nor B2C (shouldn't happen in practice — `PersonaSegment` is the union), `theme` is `null` and the wrapper falls back to the original neutral border. The dot is then omitted.

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/features/persona/components/PersonaForm.tsx
git -c user.email=opencode@local -c user.name=opencode commit -m "feat(persona-form): add segment-colored accent to profile section"
```

---

### Task 3: Manual visual verification

**Files:** none (read-only)

- [ ] **Step 1: Start the dev server**

From `userbank-web/`:

```bash
npm run dev
```

Wait for the "Local:" line in the output to know the URL (typically `http://localhost:5173`). Do not kill the server between steps.

- [ ] **Step 2: Verify the default (B2C) state**

Open the app, navigate to the Persona landing page, click the "Create Persona" card (the `+` button). On the form:

- The "B2C (Consumer)" button in the Persona Type section is selected and shows a **green** tint (background + border + text).
- The "B2B (Business)" button is unselected, neutral border, muted text.
- The "B2C Profile" section title has a small green dot to its left, and the section's left border is a thicker green stripe.

If any of these are blue or absent, something regressed — re-read Tasks 1–2.

- [ ] **Step 3: Verify B2B selection**

Click "B2B (Business)":

- The B2B button turns **blue** (background + border + text).
- The B2C button reverts to neutral.
- The section title flips to "B2B Profile", the dot becomes **blue**, the left border becomes **blue**, and the B2B-specific fields render (company name, industry, etc.).

- [ ] **Step 4: Verify the edit flow**

Navigate back to the landing page. (If you have no existing B2B persona, create one quickly and save.) Click into the B2B persona to edit it:

- The form opens with B2B pre-selected (existing `useEffect` behavior on line 80).
- The blue accents render immediately on mount — no flash of green.

- [ ] **Step 5: Verify dark mode**

Use the theme toggle in the app top bar to switch to dark mode. Open or reload the form:

- The green/blue accents remain readable on the dark background. The `soft16` alpha backgrounds have enough contrast on the dark card surface.
- The amber "missing fields" warning is still amber (it was intentionally not re-tinted).

- [ ] **Step 6: Kill the dev server**

Press `Ctrl+C` in the terminal where `npm run dev` is running.

- [ ] **Step 7: Commit (only if you made any visual-only tweaks during verification)**

If you did not modify anything, skip this step. If you did (e.g. a one-pixel padding tweak), commit it on top:

```bash
git add src/features/persona/components/PersonaForm.tsx
git -c user.email=opencode@local -c user.name=opencode commit -m "fix(persona-form): post-verification tweaks"
```

---

## Self-Review Checklist (for the plan author / reviewer)

- [x] All spec requirements covered: selector recolor (Task 1), section left border + dot (Task 2), visual verification including edit flow + dark mode (Task 3).
- [x] No placeholders. Every code block shows the exact replacement.
- [x] Type names match across tasks: `CSSProperties` (imported once, used once), `INTERVIEW_THEME` (imported once, used in both tasks), `segmentToInterviewStyle` (imported once, used in both tasks), `theme` (derived in Task 1, reused in Task 2).
- [x] No TDD steps. The spec explicitly says no test infrastructure exists for this component; verification is manual and listed in Task 3.
- [x] Frequent commits: one per task, all scoped to the single file.
