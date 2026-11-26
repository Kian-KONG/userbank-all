FROM alpine:3.21
RUN apk add --no-cache tinyproxy \
  && mkdir -p /run/tinyproxy \
  && chown tinyproxy:tinyproxy /run/tinyproxy
COPY tinyproxy.conf /etc/tinyproxy/tinyproxy.conf
COPY filter /etc/tinyproxy/filter
EXPOSE 3128
CMD ["tinyproxy", "-d"]
