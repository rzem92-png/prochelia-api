FROM debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends clamav clamav-daemon clamav-freshclam python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# Refresh signatures at image build time; Worker disables container runtime Internet.
RUN sed -i -E 's/^[[:space:]]*Example/#Example/; s/^[[:space:]]*NotifyClamd/#NotifyClamd/' /etc/clamav/freshclam.conf \
 && mkdir -p /var/lib/clamav \
 && chown -R clamav:clamav /var/lib/clamav /var/log/clamav \
 && su -s /bin/sh clamav -c 'freshclam --stdout --datadir=/var/lib/clamav'
RUN printf '%s\n' \
  'Foreground yes' \
  'User clamav' \
  'DatabaseDirectory /var/lib/clamav' \
  'LogFile /var/log/clamav/clamd.log' \
  'LogTime yes' \
  'TCPSocket 3310' \
  'TCPAddr 127.0.0.1' \
  'StreamMaxLength 10M' \
  'MaxFileSize 10M' \
  'MaxScanSize 20M' \
  'MaxRecursion 8' \
  'MaxFiles 1000' \
  'MaxScanTime 15000' \
  'ReadTimeout 30' \
  'AlertExceedsMax yes' \
  'AlertEncrypted yes' \
  'AlertEncryptedArchive yes' \
  'AlertEncryptedDoc yes' \
  > /etc/clamav/clamd.conf
WORKDIR /app
COPY server.py /app/server.py
COPY entrypoint.sh /app/entrypoint.sh
RUN chmod 0755 /app/entrypoint.sh \
 && chown -R clamav:clamav /var/lib/clamav /var/log/clamav
EXPOSE 8080
USER root
ENTRYPOINT ["/bin/bash", "/app/entrypoint.sh"]
