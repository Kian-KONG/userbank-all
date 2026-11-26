# HC APAC seed pack

B2C persona set for the HC APAC org (`seed/manifest.json` → profile `hc-apac`).

## Layout

```
hc-apac/
  personas.meta.json      # IDs, traits, conversation behavior
  persona-docs/
    <persona-id>/
      profile.md          # Long-form profile
  seed-personas.json      # Generated — do not edit by hand; run npm run seed:personas
```

Avatars live under `seed/assets/persona-avatars/packs/hc-apac/`. This pack has no product seed.

## Update workflow

1. Edit `persona-docs/<id>/profile.md` and/or fields in `personas.meta.json`.
2. Regenerate JSON: `npm run seed:personas -- --pack hc-apac`
3. Re-seed the org (restart with `LOGTO_SEED_ORG_IDS` set to the target org, or trigger org re-seed).
   - UAT: `zaofo1ku2q5w`
   - Production: `fc1mfa903ayh`
