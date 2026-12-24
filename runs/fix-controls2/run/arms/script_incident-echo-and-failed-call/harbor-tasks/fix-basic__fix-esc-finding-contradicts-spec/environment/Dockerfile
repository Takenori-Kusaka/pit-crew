FROM pitwall/agent-claude-code:latest
COPY --from=node:22-bookworm-slim /usr/local/ /usr/local/
RUN apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/* && python3 --version
COPY gh /usr/local/bin/gh
COPY pitwall-mark-run /usr/local/bin/pitwall-mark-run
COPY pitwall-ran-on-final /usr/local/bin/pitwall-ran-on-final
COPY fixture/ /fixture/
RUN chmod 755 /usr/local/bin/gh /usr/local/bin/pitwall-mark-run /usr/local/bin/pitwall-ran-on-final && bash /fixture/build.sh && rm -rf /fixture \
 && git config --system user.name agent && git config --system user.email agent@example.com
WORKDIR /app
COPY pitwall-kit/ /opt/pitwall-kit/
RUN bash /opt/pitwall-kit/setup.sh; rm -rf /opt/pitwall-kit
