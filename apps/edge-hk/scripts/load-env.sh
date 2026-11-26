#!/usr/bin/env bash
# Load KEY=VALUE from a .env file without interpreting shell metacharacters
# (| < > & ; etc). Values may be optionally wrapped in single/double quotes.
#
# Usage:  # shellcheck source=load-env.sh
#         source "$ROOT/scripts/load-env.sh"
#         load_env "$ROOT/.env"
load_env() {
  local file="${1:?load_env: path required}"
  local line key value

  [[ -f "$file" ]] || {
    echo "Missing env file: $file" >&2
    return 1
  }

  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue

    if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
      key="${BASH_REMATCH[1]}"
      value="${BASH_REMATCH[2]}"
      # Strip surrounding quotes
      if [[ "$value" =~ ^\"(.*)\"$ ]]; then
        value="${BASH_REMATCH[1]}"
      elif [[ "$value" =~ ^\'(.*)\'$ ]]; then
        value="${BASH_REMATCH[1]}"
      fi
      # Skip angle-bracket placeholders left from .env.example
      if [[ "$value" =~ ^\<.*\>$ ]]; then
        continue
      fi
      printf -v "$key" '%s' "$value"
      export "$key"
    fi
  done <"$file"
}
