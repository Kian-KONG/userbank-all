FROM rust:1.85-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
RUN cargo build --release -p userbank-rag

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libgomp1 \
  && rm -rf /var/lib/apt/lists/*
COPY --from=builder /app/target/release/userbank-rag /usr/local/bin/userbank-rag
ENV HOST=0.0.0.0 PORT=8760 EMBED_BACKEND=mock EMBED_DEVICE=cpu
EXPOSE 8760
CMD ["userbank-rag"]
