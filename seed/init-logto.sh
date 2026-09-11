#!/bin/bash
set -euo pipefail

# Logto dev initializer — idempotent.
# Usage: npm run init:logto
#
# Requires docker compose infra stack (postgres-logto + logto).
# Creates schema (via `logto db seed`), dev OAuth app, and API resource.
#
# Optional env overrides:
#   LOGTO_DB_PASSWORD   (default: postgres)
#   LOGTO_APP_ID        (default: userbank-web-dev)
#   LOGTO_RESOURCE_ID   (default: userbank-api-dev)
#   LOGTO_RESOURCE      (default: http://localhost:3000)
#   LOGTO_REDIRECT_URI  (default: http://localhost:5173/callback)
#   LOGTO_POST_LOGOUT   (default: http://localhost:5173)
#   LOGTO_CORS_ORIGIN   (default: http://localhost:5173)
#   LOGTO_TENANT_ID     (default: default — OSS Experience/OIDC tenant; admin console uses admin)
#   LOGTO_APP_TYPE      (default: SPA — browser frontend uses PKCE without client_secret)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

LOGTO_DB_PASSWORD="${LOGTO_DB_PASSWORD:-${DB_PASSWORD:-postgres}}"
LOGTO_DB_URL="postgresql://postgres:${LOGTO_DB_PASSWORD}@postgres-logto:5432/logto"
LOGTO_IMAGE="${LOGTO_IMAGE_REF:-ghcr.io/logto-io/logto:1.29.0}"
LOGTO_POSTGRES_IMAGE="${POSTGRES_LOGTO_IMAGE_REF:-${POSTGRES_IMAGE_REF:-docker.io/postgres:17.5-alpine}}"

# Self-hosted auth.userbank.tech resolves to the default tenant, not admin.
TENANT_ID="${LOGTO_TENANT_ID:-default}"
APP_ID="${LOGTO_APP_ID:-userbank-web-dev}"
APP_NAME="${LOGTO_APP_NAME:-UserBank Web}"
RESOURCE_ID="${LOGTO_RESOURCE_ID:-userbank-api-dev}"
RESOURCE_NAME="${LOGTO_RESOURCE_NAME:-UserBank API}"
RESOURCE_INDICATOR="${LOGTO_RESOURCE:-http://localhost:3000}"
REDIRECT_URI="${LOGTO_REDIRECT_URI:-http://localhost:5173/callback}"
POST_LOGOUT_URI="${LOGTO_POST_LOGOUT:-http://localhost:5173}"
CORS_ORIGIN="${LOGTO_CORS_ORIGIN:-http://localhost:5173}"
APP_TYPE="${LOGTO_APP_TYPE:-SPA}"

resolve_logto_network() {
  local container_id network
  container_id="$(docker ps -q -f name=postgres-logto | head -1)"
  if [[ -z "$container_id" ]]; then
    echo "Cannot find postgres-logto container. Start infra first:" >&2
    echo "  docker compose -f $PROJECT_DIR/docker-compose.infra.yml up -d" >&2
    exit 1
  fi

  network="$(docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}' "$container_id" | awk '{print $1}')"
  if [[ -z "$network" ]]; then
    echo "Cannot detect docker network for postgres-logto." >&2
    exit 1
  fi
  echo "$network"
}

run_psql_query() {
  docker run --rm --network "$LOGTO_NETWORK" \
    --entrypoint sh \
    "$LOGTO_POSTGRES_IMAGE" \
    -c "PGPASSWORD=$LOGTO_DB_PASSWORD psql -h postgres-logto -U postgres -d logto -t -A -c \"$1\""
}

run_psql_script() {
  docker run --rm -i --network "$LOGTO_NETWORK" \
    --entrypoint sh \
    "$LOGTO_POSTGRES_IMAGE" \
    -c "PGPASSWORD=$LOGTO_DB_PASSWORD psql -h postgres-logto -U postgres -d logto -t -A"
}

run_psql_exec() {
  docker run --rm -i --network "$LOGTO_NETWORK" \
    --entrypoint sh \
    "$LOGTO_POSTGRES_IMAGE" \
    -c "PGPASSWORD=$LOGTO_DB_PASSWORD psql -h postgres-logto -U postgres -d logto"
}

generate_secret() {
  if command -v openssl &>/dev/null; then
    openssl rand -hex 24
  elif command -v node &>/dev/null; then
    node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
  else
    echo "Need openssl or node to generate application secret." >&2
    exit 1
  fi
}

LOGTO_NETWORK="$(resolve_logto_network)"

echo ""
echo "── Logto Dev Initializer ──────────────────────────────"
echo "  network: $LOGTO_NETWORK"
echo ""

echo "  - Waiting for postgres-logto readiness..."
for i in {1..30}; do
  if run_psql_query "SELECT 1" &>/dev/null; then
    echo "    postgres-logto is reachable."
    break
  fi

  if [[ "$i" -eq 30 ]]; then
    echo "Cannot reach postgres-logto database after retries." >&2
    echo "Hint: ensure LOGTO_DB_PASSWORD or DB_PASSWORD matches postgres-logto password." >&2
    exit 1
  fi

  sleep 2
done

echo "  - Checking if database is seeded..."
DB_SEEDED="$(run_psql_query "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'systems');")"
if [[ "$DB_SEEDED" == "t" ]]; then
  echo "    Database already seeded, skipping."
else
  echo "    Running logto db seed..."
  docker run --rm --network "$LOGTO_NETWORK" \
    -e DB_URL="$LOGTO_DB_URL" \
    --entrypoint sh \
    "$LOGTO_IMAGE" \
    -c "cd /etc/logto && npx logto db seed"
  echo "    Seed complete."
fi

echo "  - Enabling RLS on Logto tables..."
run_psql_exec <<-'SQL'
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END;
$$;
SQL
echo "    RLS enabled."

APP_SECRET="$(generate_secret)"
APP_CREATED=false

sync_public_app_secrets() {
  if [[ "$APP_TYPE" == "SPA" || "$APP_TYPE" == "Native" ]]; then
    run_psql_exec <<SQL
DELETE FROM application_secrets WHERE application_id = '$APP_ID';
SQL
  fi
}

echo "  - Creating $APP_TYPE application..."
if run_psql_query "SELECT 1 FROM applications WHERE tenant_id = '$TENANT_ID' AND id = '$APP_ID'" | grep -q 1; then
  echo "    App already exists: $APP_ID (updating type + OAuth metadata)"
  run_psql_exec <<SQL
UPDATE applications
SET
  type = '$APP_TYPE'::application_type,
  oidc_client_metadata = jsonb_build_object(
    'redirectUris', jsonb_build_array('$REDIRECT_URI'),
    'postLogoutRedirectUris', jsonb_build_array('$POST_LOGOUT_URI')
  ),
  custom_client_metadata = jsonb_build_object(
    'corsAllowedOrigins', jsonb_build_array('$CORS_ORIGIN'),
    'alwaysIssueRefreshToken', true
  )
WHERE tenant_id = '$TENANT_ID' AND id = '$APP_ID';
SQL
  sync_public_app_secrets
elif run_psql_query "SELECT 1 FROM applications WHERE id = '$APP_ID' AND tenant_id <> '$TENANT_ID'" | grep -q 1; then
  echo "    App $APP_ID exists under wrong tenant — moving to $TENANT_ID"
  run_psql_exec <<SQL
UPDATE applications
SET
  tenant_id = '$TENANT_ID',
  type = '$APP_TYPE'::application_type,
  oidc_client_metadata = jsonb_build_object(
    'redirectUris', jsonb_build_array('$REDIRECT_URI'),
    'postLogoutRedirectUris', jsonb_build_array('$POST_LOGOUT_URI')
  ),
  custom_client_metadata = jsonb_build_object(
    'corsAllowedOrigins', jsonb_build_array('$CORS_ORIGIN'),
    'alwaysIssueRefreshToken', true
  )
WHERE id = '$APP_ID';
SQL
  sync_public_app_secrets
else
  INSERTED="$(run_psql_script <<SQL
INSERT INTO applications (
  tenant_id, id, name, type, secret, description,
  oidc_client_metadata, custom_client_metadata, custom_data,
  is_third_party, created_at
)
VALUES (
  '$TENANT_ID', '$APP_ID', '$APP_NAME', '$APP_TYPE'::application_type, '$APP_SECRET',
  'UserBank OAuth client',
  jsonb_build_object(
    'redirectUris', jsonb_build_array('$REDIRECT_URI'),
    'postLogoutRedirectUris', jsonb_build_array('$POST_LOGOUT_URI')
  ),
  jsonb_build_object(
    'corsAllowedOrigins', jsonb_build_array('$CORS_ORIGIN'),
    'alwaysIssueRefreshToken', true
  ),
  '{}'::jsonb,
  false,
  now()
)
RETURNING 'inserted';
SQL
)"
  if [[ "${INSERTED:-}" != "inserted" ]]; then
    echo "    Failed to create app: $APP_ID" >&2
    exit 1
  fi
  if [[ "$APP_TYPE" == "Traditional" || "$APP_TYPE" == "MachineToMachine" || "$APP_TYPE" == "Protected" ]]; then
    run_psql_script <<SQL
INSERT INTO application_secrets (tenant_id, application_id, name, value)
SELECT '$TENANT_ID', '$APP_ID', 'default', '$APP_SECRET'
WHERE NOT EXISTS (
  SELECT 1 FROM application_secrets
  WHERE application_id = '$APP_ID' AND name = 'default'
);
SQL
  fi
  APP_CREATED=true
  echo "    Created app: $APP_ID ($APP_TYPE)"
fi

echo "  - Creating API Resource..."
if run_psql_query "SELECT 1 FROM resources WHERE tenant_id = '$TENANT_ID' AND indicator = '$RESOURCE_INDICATOR'" | grep -q 1; then
  echo "    Resource already exists: $RESOURCE_INDICATOR"
elif run_psql_query "SELECT 1 FROM resources WHERE indicator = '$RESOURCE_INDICATOR' AND tenant_id <> '$TENANT_ID'" | grep -q 1; then
  echo "    Resource exists under wrong tenant — moving to $TENANT_ID"
  run_psql_exec <<SQL
UPDATE resources SET tenant_id = '$TENANT_ID' WHERE indicator = '$RESOURCE_INDICATOR';
SQL
else
  INSERTED="$(run_psql_script <<SQL
INSERT INTO resources (tenant_id, id, name, indicator, access_token_ttl)
VALUES ('$TENANT_ID', '$RESOURCE_ID', '$RESOURCE_NAME', '$RESOURCE_INDICATOR', 3600)
RETURNING 'inserted';
SQL
)"
  if [[ "${INSERTED:-}" == "inserted" ]]; then
    echo "    Created resource: $RESOURCE_INDICATOR"
  else
    echo "    Failed to create resource: $RESOURCE_INDICATOR" >&2
    exit 1
  fi
fi

echo "  - Creating organization API scope and member role..."
# SPA calls getAccessToken(resource, organizationId). Logto only puts the API
# resource on the OIDC grant when the user has a non-empty resource scope;
# empty grants are stripped, and the follow-up org token request then 400s.
run_psql_exec <<SQL
INSERT INTO scopes (tenant_id, id, resource_id, name, description)
SELECT '$TENANT_ID', 'userbank-api-all', '$RESOURCE_ID', 'all', 'Full access to UserBank API'
WHERE EXISTS (
  SELECT 1 FROM resources WHERE tenant_id = '$TENANT_ID' AND id = '$RESOURCE_ID'
)
AND NOT EXISTS (
  SELECT 1 FROM scopes
  WHERE tenant_id = '$TENANT_ID' AND resource_id = '$RESOURCE_ID' AND name = 'all'
);

INSERT INTO organization_roles (tenant_id, id, name, description, type)
SELECT '$TENANT_ID', 'member', 'member', 'Default organization member', 'User'::role_type
WHERE NOT EXISTS (
  SELECT 1 FROM organization_roles WHERE tenant_id = '$TENANT_ID' AND name = 'member'
);

INSERT INTO organization_role_resource_scope_relations (tenant_id, organization_role_id, scope_id)
SELECT '$TENANT_ID', r.id, s.id
FROM organization_roles r
JOIN scopes s ON s.tenant_id = r.tenant_id
JOIN resources res ON res.id = s.resource_id AND res.tenant_id = s.tenant_id
WHERE r.tenant_id = '$TENANT_ID' AND r.name = 'member'
  AND s.name = 'all' AND res.id = '$RESOURCE_ID'
ON CONFLICT DO NOTHING;

INSERT INTO organization_role_user_relations (tenant_id, organization_id, organization_role_id, user_id)
SELECT ur.tenant_id, ur.organization_id, r.id, ur.user_id
FROM organization_user_relations ur
JOIN organization_roles r ON r.tenant_id = ur.tenant_id AND r.name = 'member'
WHERE ur.tenant_id = '$TENANT_ID'
ON CONFLICT DO NOTHING;

INSERT INTO organization_jit_roles (tenant_id, organization_id, organization_role_id)
SELECT o.tenant_id, o.id, r.id
FROM organizations o
JOIN organization_roles r ON r.tenant_id = o.tenant_id AND r.name = 'member'
WHERE o.tenant_id = '$TENANT_ID'
ON CONFLICT DO NOTHING;
SQL
echo "    Ensured API scope 'all' + org role 'member' (assigned to current members, JIT for new ones)."
echo "    SPA must request scope 'all' (userbank-web logtoApiScope) or org API tokens will 400."

# Unknown-session URL must stay empty. Pointing it at the SPA (www) makes
# Firefox's 303-before-Set-Cookie follow bounce into a second OIDC start.
# Do not merge SPA custom_client_metadata: rotateRefreshToken leftover in
# localStorage 400s the authorization_code grant after cookie-only logout.
echo "  - Pinning SPA metadata and unknown-session redirect..."
run_psql_exec <<SQL
UPDATE sign_in_experiences
SET unknown_session_redirect_url = NULL
WHERE unknown_session_redirect_url IS NOT NULL;
SQL

M2M_APP_ID="${LOGTO_M2M_APP_ID:-userbank-m2m}"
M2M_APP_NAME="${LOGTO_M2M_APP_NAME:-UserBank Management API}"
M2M_CREATED=false
M2M_SECRET=""

echo "  - Creating Management API M2M application..."
MGMT_ROLE_ID="$(run_psql_query "
SELECT r.id
FROM roles r
JOIN roles_scopes rs ON rs.role_id = r.id AND rs.tenant_id = r.tenant_id
JOIN scopes s ON s.id = rs.scope_id AND s.tenant_id = r.tenant_id
JOIN resources res ON res.id = s.resource_id
WHERE r.tenant_id = '$TENANT_ID'
  AND r.type = 'MachineToMachine'
  AND res.indicator = 'https://default.logto.app/api'
  AND s.name = 'all'
LIMIT 1;
")"
if [[ -z "${MGMT_ROLE_ID:-}" ]]; then
  MGMT_ROLE_ID="$(run_psql_query "
SELECT r.id
FROM roles r
JOIN roles_scopes rs ON rs.role_id = r.id AND rs.tenant_id = r.tenant_id
JOIN scopes s ON s.id = rs.scope_id AND s.tenant_id = r.tenant_id
JOIN resources res ON res.id = s.resource_id
WHERE r.tenant_id = '$TENANT_ID'
  AND res.indicator = 'https://default.logto.app/api'
  AND s.name = 'all'
LIMIT 1;
")"
fi
if run_psql_query "SELECT 1 FROM applications WHERE tenant_id = '$TENANT_ID' AND id = '$M2M_APP_ID'" | grep -q 1; then
  echo "    M2M app already exists: $M2M_APP_ID"
else
  M2M_SECRET="$(generate_secret)"
  INSERTED="$(run_psql_script <<SQL
INSERT INTO applications (
  tenant_id, id, name, type, secret, description,
  oidc_client_metadata, custom_client_metadata, custom_data,
  is_third_party, created_at
)
VALUES (
  '$TENANT_ID', '$M2M_APP_ID', '$M2M_APP_NAME', 'MachineToMachine'::application_type, '$M2M_SECRET',
  'UserBank backend Management API client',
  '{}'::jsonb,
  '{}'::jsonb,
  '{}'::jsonb,
  false,
  now()
)
RETURNING 'inserted';
SQL
)"
  if [[ "${INSERTED:-}" != "inserted" ]]; then
    echo "    Failed to create M2M app: $M2M_APP_ID" >&2
    exit 1
  fi
  run_psql_script <<SQL
INSERT INTO application_secrets (tenant_id, application_id, name, value)
SELECT '$TENANT_ID', '$M2M_APP_ID', 'default', '$M2M_SECRET'
WHERE NOT EXISTS (
  SELECT 1 FROM application_secrets
  WHERE application_id = '$M2M_APP_ID' AND name = 'default'
);
SQL
  M2M_CREATED=true
  echo "    Created M2M app: $M2M_APP_ID"
fi

if [[ -n "${MGMT_ROLE_ID:-}" ]]; then
  run_psql_exec <<SQL
INSERT INTO applications_roles (tenant_id, id, application_id, role_id)
SELECT '$TENANT_ID', substr(replace(gen_random_uuid()::text, '-', ''), 1, 21), '$M2M_APP_ID', '$MGMT_ROLE_ID'
WHERE NOT EXISTS (
  SELECT 1 FROM applications_roles
  WHERE tenant_id = '$TENANT_ID' AND application_id = '$M2M_APP_ID' AND role_id = '$MGMT_ROLE_ID'
);
SQL
  echo "    Assigned Management API role to $M2M_APP_ID"
else
  echo "    Warning: could not find Logto Management API role; assign it in Admin Console."
fi

echo "  - Disabling HIBP (pwned) password check..."
UPDATED="$(run_psql_query "
UPDATE sign_in_experiences
SET password_policy = jsonb_set(
  COALESCE(password_policy, '{}'::jsonb),
  '{rejects,pwned}',
  'false'::jsonb,
  true
)
WHERE tenant_id IN ('default', 'admin')
  AND COALESCE(password_policy #>> '{rejects,pwned}', 'true') <> 'false'
RETURNING tenant_id;
")"
if [[ -n "${UPDATED:-}" ]]; then
  echo "$UPDATED" | while read -r tenant; do
    [[ -n "$tenant" ]] && echo "    Set rejects.pwned=false for tenant: $tenant"
  done
else
  echo "    rejects.pwned already false (default + admin)."
fi

echo ""
echo "── Configuration ────────────────────────────────────"
echo ""
echo "Frontend (.env.development):"
echo "  VITE_LOGTO_APP_ID=$APP_ID"
echo "  VITE_LOGTO_RESOURCE=$RESOURCE_INDICATOR"
echo ""
echo "Backend (.env):"
echo "  LOGTO_AUDIENCE=$RESOURCE_INDICATOR"
echo "  LOGTO_M2M_APP_ID=$M2M_APP_ID"
echo "  LOGTO_MANAGEMENT_ENDPOINT=http://localhost:3001"
echo ""
if [[ "$APP_CREATED" == true && "$APP_TYPE" != "SPA" && "$APP_TYPE" != "Native" ]]; then
  echo "Application secret (store in a password manager; not needed by the SPA):"
  echo "  $APP_SECRET"
  echo ""
fi
if [[ "$M2M_CREATED" == true ]]; then
  echo "Management API M2M secret (store in backend LOGTO_M2M_APP_SECRET):"
  echo "  $M2M_SECRET"
  echo ""
fi
