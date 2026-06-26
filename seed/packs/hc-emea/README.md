# HC EMEA seed pack

B2C persona set for the HC EMEA org (`seed/manifest.json` → profile `hc-emea`).

## Layout

```
hc-emea/
  personas.meta.json      # IDs, traits, conversation behavior (source of truth for metadata)
  persona-docs/
    <persona-id>/
      profile.md          # Long-form profile (seeded as persona knowledge + used to build detailProfile)
  seed-personas.json      # Generated — do not edit by hand; run npm run seed:personas
```

Avatars live under `seed/assets/persona-avatars/packs/hc-emea/`.

## Update workflow

1. Edit `persona-docs/<id>/profile.md` and/or fields in `personas.meta.json`.
2. Regenerate JSON: `npm run seed:personas -- --pack hc-emea`
3. Re-seed the org (restart with `LOGTO_SEED_ORG_IDS=mxe62zlw1chn` or trigger org re-seed).

This pack has no `seed-products.json` by design.
