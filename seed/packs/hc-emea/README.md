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

## Knowledge writers

`hc-emea` keeps `fileUpload: false`. Put Logto user `sub` ids in
`orgProfileTemplates.hc-emea.knowledgeWriters` (or the org entry override) so those
users can upload/manage **org-owned** knowledge docs (`user_id` null). Other org
members can read them but cannot delete.

Example:

```json
"knowledgeWriters": ["usr_xxx", "usr_yyy"]
```

### Promote existing HC uploads to org-owned

After deploying writer allowlist support, clear owners so all members can see the
docs and only writers can manage them:

```sql
UPDATE knowledge_documents
SET user_id = NULL
WHERE group_id = 'mxe62zlw1chn'
  AND id NOT LIKE '%::seed-knowledge::%';
```

## Update workflow

1. Edit `persona-docs/<id>/profile.md` and/or fields in `personas.meta.json`.
2. Regenerate JSON: `npm run seed:personas -- --pack hc-emea`
3. Re-seed the org (restart with `LOGTO_SEED_ORG_IDS=mxe62zlw1chn` or trigger org re-seed).

This pack has no `seed-products.json` by design.
