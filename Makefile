.PHONY: help hk hz ul keys-hk keys-hz keys-ul apply-wg apply-hk apply-hz apply-ul \
	add-peer \
	setup-wg setup-wg-hk setup-wg-hz setup-wg-ul setup-wg-mainland \
	bootstrap-wg bootstrap-wg-hk bootstrap-wg-hz bootstrap-wg-ul bootstrap-wg-mainland \
	gen-keys wg-up wg-down wg-status check-origin verify diagnose debug cutover-hz up down env

ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
WG_CONF ?= /etc/wireguard/wg0.conf

PEER_PUBLIC_KEY ?=
ENDPOINT ?=
FORCE ?= 0
STAGE ?= all
DRY_RUN ?= 0
ROLE ?=
VERBOSE ?= 0
NAME ?=
ALLOWED_IPS ?=

help:
	@echo "userbank-edge-hk — HK edge + Hangzhou (HZ) ECS + Ulanqab (UL) test"
	@echo ""
	@echo "WireGuard (two steps — keys stable, apply separate):"
	@echo "  make hk | make hz | make ul    # gen keys once + detect public IP; print/copy for peer"
	@echo "  FORCE=1 make hk                # rotate keys (other side must update peer!)"
	@echo "  PUBLIC_IP=x.x.x.x make hk      # override auto public-IP detect"
	@echo "  make apply-hk FORCE=1 PEER_PUBLIC_KEY=<hz.pub> ENDPOINT=<hz-ip>"
	@echo "  make apply-hz FORCE=1 PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-ip>"
	@echo "  make apply-ul FORCE=1 PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-ip>"
	@echo "  make add-peer NAME=ul PEER_PUBLIC_KEY=<ul.pub> ALLOWED_IPS=10.66.0.3/32"
	@echo "  FORCE=1 make apply-hk ...      # rewrite conf only (no new keys; wipes extra peers)"
	@echo "  make wg-up                     # enable + start wg-quick@wg0 (survives reboot)"
	@echo "  make wg-down | wg-status"
	@echo ""
	@echo "Edge:"
	@echo "  make env | check-origin | up | down | verify | diagnose"
	@echo "  make diagnose ROLE=hk|hz|ul   VERBOSE=1 for full dump"
	@echo "  make up also starts tinyproxy :3128, ddg-html :8889, and searxng :8888"
	@echo ""
	@echo "Cutover (HZ): make cutover-hz"

# --- keygen only ---
hk keys-hk:
	@FORCE="$(FORCE)" bash "$(ROOT)/scripts/gen-keys.sh" hk

hz keys-hz:
	@FORCE="$(FORCE)" bash "$(ROOT)/scripts/gen-keys.sh" hz

ul keys-ul:
	@FORCE="$(FORCE)" bash "$(ROOT)/scripts/gen-keys.sh" ul

# --- apply conf (never genkey) ---
apply-wg:
	@test -n "$(ROLE)" || { echo "Set ROLE=hk, ROLE=hz, or ROLE=ul"; exit 1; }
	@FORCE="$(FORCE)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ENDPOINT="$(ENDPOINT)" \
	  bash "$(ROOT)/scripts/apply-wg.sh" "$(ROLE)"

apply-hk:
	@FORCE="$(FORCE)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ENDPOINT="$(ENDPOINT)" \
	  bash "$(ROOT)/scripts/apply-wg.sh" hk

apply-hz:
	@FORCE="$(FORCE)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ENDPOINT="$(ENDPOINT)" \
	  bash "$(ROOT)/scripts/apply-wg.sh" hz

apply-ul:
	@FORCE="$(FORCE)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ENDPOINT="$(ENDPOINT)" \
	  bash "$(ROOT)/scripts/apply-wg.sh" ul

# HK only: append a spoke peer without replacing HZ
add-peer:
	@NAME="$(NAME)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ALLOWED_IPS="$(ALLOWED_IPS)" \
	  ENDPOINT="$(ENDPOINT)" bash "$(ROOT)/scripts/add-peer.sh"

# legacy aliases → apply (keys must already exist, or bootstrap wrapper gens once)
bootstrap-wg:
	@test -n "$(ROLE)" || { echo "Set ROLE=hk, ROLE=hz, or ROLE=ul"; exit 1; }
	@FORCE="$(FORCE)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ENDPOINT="$(ENDPOINT)" \
	  bash "$(ROOT)/scripts/bootstrap-wg.sh" "$(ROLE)"

bootstrap-wg-hk:
	@FORCE="$(FORCE)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ENDPOINT="$(ENDPOINT)" \
	  bash "$(ROOT)/scripts/bootstrap-wg.sh" hk

bootstrap-wg-hz:
	@FORCE="$(FORCE)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ENDPOINT="$(ENDPOINT)" \
	  bash "$(ROOT)/scripts/bootstrap-wg.sh" hz

bootstrap-wg-ul:
	@FORCE="$(FORCE)" PEER_PUBLIC_KEY="$(PEER_PUBLIC_KEY)" ENDPOINT="$(ENDPOINT)" \
	  bash "$(ROOT)/scripts/bootstrap-wg.sh" ul

bootstrap-wg-mainland: bootstrap-wg-hz

setup-wg:
	@test -n "$(ROLE)" || { echo "Set ROLE=hk, ROLE=hz, or ROLE=ul"; exit 1; }
	@bash "$(ROOT)/scripts/setup-wg.sh" "$(ROLE)"

setup-wg-hk:
	@bash "$(ROOT)/scripts/setup-wg.sh" hk

setup-wg-hz:
	@bash "$(ROOT)/scripts/setup-wg.sh" hz

setup-wg-ul:
	@bash "$(ROOT)/scripts/setup-wg.sh" ul

setup-wg-mainland: setup-wg-hz

gen-keys:
	@echo "Use: make hk   or   make hz   or   make ul   (stable keys in wireguard/generated/)" >&2
	@exit 1

wg-up:
	@sudo systemctl enable --now wg-quick@wg0
	@sudo wg show

wg-down:
	@sudo systemctl stop wg-quick@wg0

wg-status:
	@sudo wg show

env:
	@test -f "$(ROOT)/.env" || cp "$(ROOT)/.env.example" "$(ROOT)/.env"
	@echo "Edit $(ROOT)/.env — CF_TUNNEL_TOKEN_* / ORIGIN_WG_IP / USERBANK_DIR / EFFORT_DIR"

check-origin:
	@bash "$(ROOT)/scripts/check-origin.sh"

verify:
	@STAGE="$(STAGE)" bash "$(ROOT)/scripts/verify.sh"

diagnose:
	@ROLE="$(ROLE)" VERBOSE="$(VERBOSE)" bash "$(ROOT)/scripts/diagnose.sh" "$(if $(ROLE),$(ROLE),auto)" $(if $(filter 1,$(VERBOSE)),--verbose,)

debug: diagnose

cutover-hz:
	@DRY_RUN="$(DRY_RUN)" bash "$(ROOT)/scripts/cutover-hz.sh"

up: env wg-up
	@bash "$(ROOT)/scripts/up.sh"

down:
	@bash "$(ROOT)/scripts/down.sh"
