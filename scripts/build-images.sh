#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORKSPACE="$(dirname "$SCRIPT_DIR")"
API_DIR="${WORKSPACE}"
WEB_DIR="${WORKSPACE}/../userbank-web"
K8S_ACK="${API_DIR}/k8s/overlays/ack"
KUSTOMIZATION="${K8S_ACK}/kustomization.yaml"

DATE_TAG=$(date +%Y%m%d)
API_COMMIT=$(git -C "${API_DIR}" rev-parse --short=7 HEAD 2>/dev/null || echo "nogit")
WEB_COMMIT=$(git -C "${WEB_DIR}" rev-parse --short=7 HEAD 2>/dev/null || echo "nogit")

API_TAG="${DATE_TAG}-${API_COMMIT}"
WEB_TAG="${DATE_TAG}-${WEB_COMMIT}"

REGISTRY="${DOCKER_REGISTRY:-registry.cn-hangzhou.aliyuncs.com/usebank}"
BASE_REGISTRY="${BASE_REGISTRY:-docker.io}"
API_IMAGE="${REGISTRY}/api:${API_TAG}"
WEB_IMAGE="${REGISTRY}/web:${WEB_TAG}"

echo "=== Building images ==="
echo "Push target: ${REGISTRY}"
echo "Base mirror: ${BASE_REGISTRY}"
echo "API:         ${API_IMAGE}"
echo "Web:         ${WEB_IMAGE}"
echo ""

echo ">>> Building userbank-api ..."
docker build \
  --build-arg BASE_REGISTRY="${BASE_REGISTRY}" \
  -t "${API_IMAGE}" -f "${API_DIR}/Dockerfile" "${API_DIR}"

echo ">>> Building userbank-web ..."
docker build \
  --build-arg BASE_REGISTRY="${BASE_REGISTRY}" \
  -t "${WEB_IMAGE}" -f "${WEB_DIR}/Dockerfile" "${WEB_DIR}"

if [ "${SKIP_PUSH:-0}" != "1" ]; then
  echo ">>> Pushing userbank-api ..."
  docker push "${API_IMAGE}"
  echo ">>> Pushing userbank-web ..."
  docker push "${WEB_IMAGE}"
fi

echo ""
echo ">>> Updating ${KUSTOMIZATION} ..."
if [ -f "${KUSTOMIZATION}" ]; then
  sed -i "s|newTag: .*# api-tag|newTag: ${API_TAG}  # api-tag|" "${KUSTOMIZATION}"
  sed -i "s|newTag: .*# web-tag|newTag: ${WEB_TAG}  # web-tag|" "${KUSTOMIZATION}"
  sed -i "s|newName: .*# api-image|newName: ${API_IMAGE%:*}  # api-image|" "${KUSTOMIZATION}"
  sed -i "s|newName: .*# web-image|newName: ${WEB_IMAGE%:*}  # web-image|" "${KUSTOMIZATION}"
  echo "Updated image names and tags in kustomization.yaml"
fi

echo ""
echo "=== Done ==="
echo "API:  ${API_IMAGE}"
echo "Web:  ${WEB_IMAGE}"
