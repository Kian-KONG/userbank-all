# userbank-edge-hk

Hong Kong **edge-only** host. Apps stay on **Hangzhou (HZ)** ECS (UserBank + EffortTracking same machine).  
Inbound: Cloudflare Tunnel + WireGuard. Chat web_search uses SearXNG on this host (Bing). All other HZ traffic stays on Hangzhou public net.

```text
Internet → Cloudflare Edge
  ├─ UB tunnel  → WG → HZ 10.66.0.2:80
  ├─ ET tunnel  → WG → HZ 10.66.0.2:8090
  └─ UB tunnel  → WG → HZ 10.66.0.2:8092  (uxbrief.userbank.tech)

HK  10.66.0.1   (this repo: cloudflared + WG + searxng :8888)
HZ  10.66.0.2   (apps + WG; run make cutover-hz here)
UL  10.66.0.3   (Ulanqab test spoke; add-peer on HK)

HZ/UL chat web_search → http://10.66.0.1:8888 SearXNG → Bing
```

## What runs where

| Step | Where | Command |
|------|--------|---------|
| Gen keys (once) | HK | `make hk` |
| Gen keys (once) | HZ | `make hz` |
| Gen keys (once) | UL | `make ul` |
| Apply peer conf | HK | `make apply-hk FORCE=1 PEER_PUBLIC_KEY=<hz.pub> ENDPOINT=<hz-ip>` |
| Apply peer conf | HZ | `make apply-hz FORCE=1 PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-ip>` |
| Apply peer conf | UL | `make apply-ul FORCE=1 PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-ip>` |
| Add UL spoke | HK | `make add-peer NAME=ul PEER_PUBLIC_KEY=<ul.pub> ALLOWED_IPS=10.66.0.3/32` |
| Origin probe | HK | `make check-origin` / `make diagnose ROLE=hk` |
| Start tunnels | HK | `make env` → edit `.env` → `make up` |
| SearXNG | HK | started with `make up` (`10.66.0.1:8888`, Bing JSON) |
| CF Dashboard | browser | Service URL → `http://10.66.0.2:80` / `:8090` / `:8092` |
| Stop local tunnels | **HZ** | `make cutover-hz` |
| Smoke | anywhere | `make verify STAGE=public` |

## Quick start

### 1) WireGuard (HK ↔ HZ)

Keys and apply are **separate**. `make apply-*` **never** regenerates keys. `make hk` / `make hz` reuse `wireguard/generated/` if present.

```bash
# both hosts
sudo apt update && sudo apt install -y wireguard
# clone / pull the monorepo on BOTH machines, then enter apps/edge-hk

# --- generate once per host (prints PublicKey + public IP / Endpoint) ---
# on HK:
make hk
# on HZ:
make hz

# --- exchange PublicKey + Endpoint, then apply (stable keys) ---
# on HZ (use values printed by make hk):
make apply-hz FORCE=1 PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-public-ip>:51820
# on HK (use values printed by make hz):
make apply-hk FORCE=1 PEER_PUBLIC_KEY=<hz.pub> ENDPOINT=<hz-public-ip>:51820

# re-apply peer only (still no new keys):
# make apply-hk FORCE=1 PEER_PUBLIC_KEY=<hz.pub> ENDPOINT=<hz-ip>
```

Do **not** use `FORCE=1 make hk` unless you intentionally rotate; then the other host must update Peer PublicKey.

Security groups: **UDP 51820** both ways.

### 1b) Add Ulanqab test spoke (UL)

HK is the hub. UL is `10.66.0.3` and only peers with HK. **Do not** run `make hz` / `make apply-hk` on UL (that would steal `10.66.0.2`). **Do not** re-run `make apply-hk` on HK after UL is added — that rewrites a single-peer conf and drops UL; use `make add-peer` instead.

```bash
# on UL
sudo apt update && sudo apt install -y wireguard
# clone / pull this repo
make ul
# copy PublicKey printed above

# on HK (hot-reload — HZ stays up):
make add-peer NAME=ul PEER_PUBLIC_KEY=<ul.pub> ALLOWED_IPS=10.66.0.3/32

# on UL (use values from make hk / sudo wg show wg0 public-key):
make apply-ul FORCE=1 PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-public-ip>:51820

# check
# HK:  ping -c 3 10.66.0.3
# UL:  ping -c 3 10.66.0.1
#      make diagnose ROLE=ul
```

UL does not peer with HZ. Production tunnels stay on `10.66.0.2`.

### 2) Tunnels on HK

```bash
make env
# CF_TUNNEL_TOKEN_USERBANK=…   # from HZ monorepo apps/api/.env.prod
# CF_TUNNEL_TOKEN_EFFORT=…     # from HZ EffortTracking .env
# ORIGIN_WG_IP=10.66.0.2
make up
make verify STAGE=tunnel
```

`make up` also starts **SearXNG** on `10.66.0.1:8888`. JSON is WG-bind only (not `0.0.0.0`). Hangzhou / Ulanqab API sets `SEARXNG_URL=http://10.66.0.1:8888` for chat `web_search`. Do not set global `HTTP_PROXY`.

From HZ (host or API container):

```bash
# direct = Hangzhou public IP (Bosch / OSS / SMTP stay on this path)
curl -s https://ifconfig.me
# Chat search (from HZ or UL over WG)
curl -sS 'http://10.66.0.1:8888/search?q=bosch&format=json&engines=bing' | head
```

If the proxy CONNECT works from the HZ host but fails from the API container, check Docker `FORWARD` / `ufw` on HZ. Do not set HZ WireGuard `AllowedIPs = 0.0.0.0/0`.

### 3) Cloudflare Zero Trust

Keep two tunnels. Change Service URLs only:

| Hostname | URL |
|----------|-----|
| www / auth / admin `.userbank.tech` | `http://10.66.0.2:80` |
| `uxbrief.userbank.tech` | `http://10.66.0.2:8092` |
| `efforttracking.online` | `http://10.66.0.2:8090` |

### 4) Cutover on HZ (stop colocated cloudflared)

```bash
# on HZ, in apps/edge-hk — does NOT rebuild API
make cutover-hz
# or: USERBANK_DIR=/opt/userbank/apps/api EFFORT_DIR=/opt/EffortTracking make cutover-hz
# dry-run: DRY_RUN=1 make cutover-hz
```

## Debug / how to test

**Laptop alone cannot fully simulate** CF Tunnel + real DNS. Prefer **staged online** on real HK + HZ.

When `make check-origin` times out on HTTP but WG handshake looked OK:

```bash
# on HK / HZ — concise checklist (Address, keys, Endpoint, AllowedIPs, handshake, ping)
make diagnose ROLE=hk
make diagnose ROLE=hz
make diagnose ROLE=ul

# full dump
make diagnose ROLE=hk VERBOSE=1
```

`make diagnose` focuses on WG peer wiring. PrivateKeys stay redacted in verbose mode.

Staged cutover:
1. **WG only** (no CF change yet) — zero user impact  
   Both sides up → on HK: `make verify STAGE=wg`  
   Expect: ping `10.66.0.2`, curl `:80/healthz` and `:8090/`.

2. **HK cloudflared up** — still no CF URL change if connectors share the same tunnel token carefully:  
   Prefer: bring HK `make up` **after** or **just before** flipping URLs; avoid two connectors on same token fighting. Safest: briefly stop HZ tunnel (`DRY_RUN=0 make cutover-hz`) **or** stop HZ tunnel container manually, then `make up` on HK, then flip Dashboard URLs.

3. **Flip CF URLs** → `make verify STAGE=public` from laptop.

4. If broken:  
   - `sudo wg show` (handshake age)  
   - `make verify STAGE=wg` on HK  
   - `docker compose logs -f tunnel-userbank` on HK  
   - CF Zero Trust → Tunnel → connector online?  
   - Rollback: Dashboard URL back to `http://nginx:80`; on HZ set `ENABLE_TUNNEL=auto` and start tunnel profile.

**Local Mac**: only useful for reading configs / `DRY_RUN=1 make cutover-hz` path checks. Do not expect WG↔prod CF E2E on localhost.

## Review checklist

- [ ] Topology: one HZ origin IP, two ports; HK only edge  
- [ ] Chat search: HZ/UL `SEARXNG_URL=http://10.66.0.1:8888`; SearXNG binds `10.66.0.1:8888` only  
- [ ] Tokens: UB and ET remain **different**  
- [ ] Cutover lives here (`cutover-hz`), API repo untouched for this move  
- [ ] Apps never move off HZ  
- [ ] UDP 51820 open both SGs  
- [ ] `check-origin` green before flipping public hostnames  

## Rollback

1. CF Service URLs → previous private service names (`http://nginx:80` / frontend).  
2. HZ: `ENABLE_TUNNEL=auto` + compose tunnel profile up.  
3. HK: `make down`.

## Layout

```text
Makefile
docker-compose.yml          # searxng + tunnel-userbank (+ tunnel-effort)
.env.example
scripts/gen-keys.sh | apply-wg.sh | add-peer.sh | bootstrap-wg.sh (thin wrapper)
scripts/setup-wg.sh | check-origin.sh | up.sh | down.sh | verify.sh | diagnose.sh | cutover-hz.sh
searxng/settings.yml        # Bing JSON API (binds 10.66.0.1:8888)
wireguard/hk.conf.example | hz.conf.example | ul.conf.example
wireguard/generated/        # gitignored keys + peer.pub
```
