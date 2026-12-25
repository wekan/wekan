FROM ubuntu:24.04
LABEL maintainer="wekan"
LABEL org.opencontainers.image.ref.name="ubuntu"
LABEL org.opencontainers.image.version="24.04"
LABEL org.opencontainers.image.source="https://github.com/wekan/wekan"

ARG DEBIAN_FRONTEND=noninteractive

ENV \
    DEBUG=false \
    WITH_API=true \
    RESULTS_PER_PAGE="" \
    DEFAULT_BOARD_ID="" \
    ACCOUNTS_LOCKOUT_KNOWN_USERS_FAILURES_BEFORE=3 \
    ACCOUNTS_LOCKOUT_KNOWN_USERS_PERIOD=60 \
    ACCOUNTS_LOCKOUT_KNOWN_USERS_FAILURE_WINDOW=15 \
    ACCOUNTS_LOCKOUT_UNKNOWN_USERS_FAILURES_BERORE=3 \
    ACCOUNTS_LOCKOUT_UNKNOWN_USERS_LOCKOUT_PERIOD=60 \
    ACCOUNTS_LOCKOUT_UNKNOWN_USERS_FAILURE_WINDOW=15 \
    ACCOUNTS_COMMON_LOGIN_EXPIRATION_IN_DAYS=90 \
    ATTACHMENTS_UPLOAD_EXTERNAL_PROGRAM="" \
    ATTACHMENTS_UPLOAD_MIME_TYPES="" \
    ATTACHMENTS_UPLOAD_MAX_SIZE=0 \
    AVATARS_UPLOAD_EXTERNAL_PROGRAM="" \
    AVATARS_UPLOAD_MIME_TYPES="" \
    AVATARS_UPLOAD_MAX_SIZE=0 \
    CARD_OPENED_WEBHOOK_ENABLED=false \
    MAX_IMAGE_PIXEL="" \
    IMAGE_COMPRESS_RATIO="" \
    NOTIFICATION_TRAY_AFTER_READ_DAYS_BEFORE_REMOVE="" \
    BIGEVENTS_PATTERN=NONE \
    NOTIFY_DUE_DAYS_BEFORE_AND_AFTER="" \
    NOTIFY_DUE_AT_HOUR_OF_DAY="" \
    EMAIL_NOTIFICATION_TIMEOUT=30000 \
    MATOMO_ADDRESS="" \
    MATOMO_SITE_ID="" \
    MATOMO_DO_NOT_TRACK=true \
    MATOMO_WITH_USERNAME=false \
    METRICS_ALLOWED_IP_ADDRESSES="" \
    BROWSER_POLICY_ENABLED=true \
    TRUSTED_URL="" \
    WEBHOOKS_ATTRIBUTES="" \
    OAUTH2_ENABLED=false \
    OIDC_REDIRECTION_ENABLED=false \
    OAUTH2_CA_CERT="" \
    OAUTH2_ADFS_ENABLED=false \
    OAUTH2_B2C_ENABLED=false \
    OAUTH2_LOGIN_STYLE=redirect \
    OAUTH2_CLIENT_ID="" \
    OAUTH2_SECRET="" \
    OAUTH2_SERVER_URL="" \
    OAUTH2_AUTH_ENDPOINT="" \
    OAUTH2_USERINFO_ENDPOINT="" \
    OAUTH2_TOKEN_ENDPOINT="" \
    OAUTH2_ID_MAP="" \
    OAUTH2_USERNAME_MAP="" \
    OAUTH2_FULLNAME_MAP="" \
    OAUTH2_ID_TOKEN_WHITELIST_FIELDS="" \
    OAUTH2_REQUEST_PERMISSIONS='openid profile email' \
    OAUTH2_EMAIL_MAP="" \
    LDAP_ENABLE=false \
    LDAP_PORT=389 \
    LDAP_HOST="" \
    LDAP_AD_SIMPLE_AUTH="" \
    LDAP_USER_AUTHENTICATION=false \
    LDAP_USER_AUTHENTICATION_FIELD=uid \
    LDAP_BASEDN="" \
    LDAP_LOGIN_FALLBACK=false \
    LDAP_RECONNECT=true \
    LDAP_TIMEOUT=10000 \
    LDAP_IDLE_TIMEOUT=10000 \
    LDAP_CONNECT_TIMEOUT=10000 \
    LDAP_AUTHENTIFICATION=false \
    LDAP_AUTHENTIFICATION_USERDN="" \
    LDAP_AUTHENTIFICATION_PASSWORD="" \
    LDAP_LOG_ENABLED=false \
    LDAP_BACKGROUND_SYNC=false \
    LDAP_BACKGROUND_SYNC_INTERVAL="" \
    LDAP_BACKGROUND_SYNC_KEEP_EXISTANT_USERS_UPDATED=false \
    LDAP_BACKGROUND_SYNC_IMPORT_NEW_USERS=false \
    LDAP_ENCRYPTION=false \
    LDAP_CA_CERT="" \
    LDAP_REJECT_UNAUTHORIZED=true \
    LDAP_USER_SEARCH_FILTER="" \
    LDAP_USER_SEARCH_SCOPE="" \
    LDAP_USER_SEARCH_FIELD="" \
    LDAP_SEARCH_PAGE_SIZE=0 \
    LDAP_SEARCH_SIZE_LIMIT=0 \
    LDAP_GROUP_FILTER_ENABLE=false \
    LDAP_GROUP_FILTER_OBJECTCLASS="" \
    LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE="" \
    LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE="" \
    LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT="" \
    LDAP_GROUP_FILTER_NESTED=false \
    LDAP_BACKGROUND_SYNC_DISABLE_NONEXISTANT_USERS="" \
    LDAP_MIGRATION_ALLOW_PASSWORD_LOGIN="" \
    LDAP_USER_ATTRIBUTES="" \
    LDAP_GROUP_BASEDN="" \
    LDAP_SYNC_ORGANIZATIONS="" \
    LDAP_SYNC_ORGANIZATIONS_GROUPS="" \
    LDAP_SYNC_TEAMS="" \
    LDAP_SYNC_TEAMS_GROUPS="" \
    OAUTH2_LOGOUT_ENDPOINT="" \
    OAUTH2_AVATAR_MAP="" \
    OAUTH2_MERGE_EXISTING_USERS="" \
    OAUTH2_AUTO_REGISTRATION="" \
    OAUTH2_ADMIN_GROUPS="" \
    OAUTH2_ALLOWED_EMAIL_DOMAINS="" \
    PROPAGATE_OIDC_DATA="" \
    OAUTH2_SECRET_JWT_KEY_PATH="" \
    OAUTH2_SECRET_JWT_ISSUER="" \
    OAUTH2_SECRET_JWT_KEY_ID="" \
    OAUTH2_SECRET_JWT_AUDIENCE="" \
    OAUTH2_SECRET_JWT_SUBJECT="" \
    OAUTH2_SECRET_JWT_EXPIRES_IN="" \
    CAS_MERGE_EXISTING_USERS="" \
    LDAP_GROUP_FILTER_GROUP_NAME="" \
    LDAP_UNIQUE_IDENTIFIER_FIELD="" \
    LDAP_UTF8_NAMES_SLUGIFY=true \
    LDAP_USERNAME_FIELD="" \
    LDAP_FULLNAME_FIELD="" \
    LDAP_MERGE_EXISTING_USERS=false \
    LDAP_EMAIL_FIELD="" \
    LDAP_EMAIL_MATCH_ENABLE=false \
    LDAP_EMAIL_MATCH_REQUIRE=false \
    LDAP_EMAIL_MATCH_VERIFIED=false \
    LDAP_SYNC_USER_DATA=false \
    LDAP_SYNC_USER_DATA_FIELDMAP="" \
    LDAP_SYNC_GROUP_ROLES="" \
    LDAP_DEFAULT_DOMAIN="" \
    LDAP_SYNC_ADMIN_STATUS="" \
    LDAP_SYNC_ADMIN_GROUPS="" \
    HEADER_LOGIN_ID="" \
    HEADER_LOGIN_FIRSTNAME="" \
    HEADER_LOGIN_LASTNAME="" \
    HEADER_LOGIN_EMAIL="" \
    HEADER_LOGIN_TRUSTED_IPS="" \
    HEADER_LOGIN_TRUSTED_PROXIES="" \
    LOGOUT_WITH_TIMER=false \
    LOGOUT_IN="" \
    LOGOUT_ON_HOURS="" \
    LOGOUT_ON_MINUTES="" \
    CORS="" \
    CORS_ALLOW_HEADERS="" \
    CORS_EXPOSE_HEADERS="" \
    DEFAULT_AUTHENTICATION_METHOD="" \
    PASSWORD_LOGIN_ENABLED=true \
    CAS_ENABLED=false \
    CAS_BASE_URL="" \
    CAS_LOGIN_URL="" \
    CAS_VALIDATE_URL="" \
    SAML_ENABLED=false \
    SAML_PROVIDER="" \
    SAML_ENTRYPOINT="" \
    SAML_ISSUER="" \
    SAML_CERT="" \
    SAML_IDPSLO_REDIRECTURL="" \
    SAML_PRIVATE_KEYFILE="" \
    SAML_PUBLIC_CERTFILE="" \
    SAML_IDENTIFIER_FORMAT="" \
    SAML_LOCAL_PROFILE_MATCH_ATTRIBUTE="" \
    SAML_ATTRIBUTES="" \
    SAML_MERGE_EXISTING_USERS=false \
    SAML_IDP_PROFILE="" \
    SAML_WANT_RESPONSE_SIGNED="" \
    SAML_WANT_ASSERTIONS_SIGNED="" \
    SAML_LOGIN_FLOW="" \
    OAUTH_GOOGLE_ENABLED=false \
    OAUTH_GOOGLE_CLIENT_ID="" \
    OAUTH_GOOGLE_SECRET="" \
    OAUTH_GOOGLE_SECRET_FILE="" \
    OAUTH_GITHUB_ENABLED=false \
    OAUTH_GITHUB_CLIENT_ID="" \
    OAUTH_GITHUB_SECRET="" \
    OAUTH_GITHUB_SECRET_FILE="" \
    OAUTH_FACEBOOK_ENABLED=false \
    OAUTH_FACEBOOK_APP_ID="" \
    OAUTH_FACEBOOK_SECRET="" \
    OAUTH_FACEBOOK_SECRET_FILE="" \
    OAUTH_TWITTER_ENABLED=false \
    OAUTH_TWITTER_CONSUMER_KEY="" \
    OAUTH_TWITTER_SECRET="" \
    OAUTH_TWITTER_SECRET_FILE="" \
    OAUTH_METEOR_DEVELOPER_ENABLED=false \
    OAUTH_METEOR_DEVELOPER_CLIENT_ID="" \
    OAUTH_METEOR_DEVELOPER_SECRET="" \
    OAUTH_METEOR_DEVELOPER_SECRET_FILE="" \
    OAUTH_WEIBO_ENABLED=false \
    OAUTH_WEIBO_CLIENT_ID="" \
    OAUTH_WEIBO_SECRET="" \
    OAUTH_WEIBO_SECRET_FILE="" \
    OAUTH_MEETUP_ENABLED=false \
    OAUTH_MEETUP_CLIENT_ID="" \
    OAUTH_MEETUP_SECRET="" \
    OAUTH_MEETUP_SECRET_FILE="" \
    OAUTH_PROVIDERS_LOGIN_STYLE="redirect" \
    OAUTH_PROVIDERS_MERGE_EXISTING_USERS=false \
    PASSWORDLESS_ENABLED=false \
    ORACLE_OIM_ENABLED=false \
    WAIT_SPINNER="" \
    WRITABLE_PATH=/data \
    S3=""

#   NODE_OPTIONS="--max_old_space_size=4096"

#---------------------------------------------
# == at docker-compose.yml: AUTOLOGIN WITH OIDC/OAUTH2 ====
# https://wekan.fi/docs/Features/Login-Page/autologin/
#- OIDC_REDIRECTION_ENABLED=true
#---------------------------------------------------------------------

ENV PATH=$PATH:/home/wekan/.meteor/

ARG TARGETARCH
COPY Dockerfile /opt/wekan-release/Dockerfile
RUN <<'EOR'
set -eu
apt-get update
apt-get install -y --no-install-recommends ca-certificates curl git python3 build-essential xz-utils
rm -rf /var/lib/apt/lists/*
useradd --create-home --user-group --shell /bin/bash wekan
install -d -o wekan -g wekan /home/wekan/app /data
case "$TARGETARCH" in
  amd64) arch=x64 ;;
  arm64) arch=arm64 ;;
  *) echo "Unsupported Meteor development architecture: $TARGETARCH" >&2; exit 1 ;;
esac
node_version="$(sed -nE 's/.*NODE_VERSION=(v[0-9]+\.[0-9]+\.[0-9]+).*/\1/p' /opt/wekan-release/Dockerfile)"
npm_version="$(sed -nE 's/.*NPM_VERSION=([0-9]+\.[0-9]+\.[0-9]+).*/\1/p' /opt/wekan-release/Dockerfile)"
archive="node-$node_version-linux-$arch.tar.xz"
dist="https://nodejs.org/dist/$node_version"
mkdir -p /opt/wekan-release/download
cd /opt/wekan-release/download
curl -fsSLO "$dist/$archive"
curl -fsSLO "$dist/SHASUMS256.txt"
grep -F "  $archive" SHASUMS256.txt | sha256sum -c -
tar -xJf "$archive" -C /usr/local --strip-components=1
cd /
rm -rf /opt/wekan-release/download
npm install --global "npm@$npm_version"
EOR

COPY --chown=wekan:wekan . /home/wekan/app/
USER wekan

ENV PORT=3000
EXPOSE $PORT

STOPSIGNAL SIGKILL
WORKDIR /home/wekan/app
ENV TMPDIR=/home/wekan/app/.tools/tmp
RUN mkdir -p "$TMPDIR" && npx --yes meteor && npm ci --no-audit

#---------------------------------------------------------------------
# https://github.com/wekan/wekan/issues/3585#issuecomment-1021522132
# Add more Node heap:
#   NODE_OPTIONS="--max_old_space_size=4096"
# Add more stack:
#   bash -c "ulimit -s 65500; exec node --stack-size=65500 main.js"
#---------------------------------------------------------------------
#

CMD ["/home/wekan/.meteor/meteor", "run", "--verbose", "--settings", "settings.json"]
