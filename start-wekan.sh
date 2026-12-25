#!/bin/bash

# If you want to restart even on crash, uncomment while and done lines.
#while true; do
    #-------------------- LOCAL MONGODB SETTINGS (RUN SEPARATELY) --------------------
    # This script starts only Wekan app. Start local mongod with these settings:
    # mongod --storageEngine wiredTiger --wiredTigerCacheSizeGB 32 \
    #   --timeZoneInfo /usr/share/zoneinfo \
    #   --setParameter logicalSessionRefreshMillis=900000 \
    #   --setParameter localLogicalSessionTimeoutMinutes=45 \
    #   --oplogSize 20480 --replSet rs0 --bind_ip 127.0.0.1 --port 27017
    #-------------------------------------------------------------------------------
      #-------------------- INITIALIZE REPLICA SET IF NEEDED --------------------
      # Change Streams require MongoDB to run as a replica set.
      # This checks if the replica set is already initialized, and if not, initializes it.
      # MongoDB must already be running at 127.0.0.1:27017.
      # Replica-set init/readiness use db-eval (Node.js + the `mongodb` driver from
      # node_modules) instead of mongosh, so no mongosh binary is required.
      SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
      NODE_BIN="$(command -v node || true)"
      DB_EVAL_JS="$SCRIPT_DIR/snap-src/bin/db-eval.mjs"
      RS_URL="mongodb://127.0.0.1:27017/?directConnection=true"
      db_eval() { NODE_PATH="$SCRIPT_DIR/node_modules" "$NODE_BIN" "$DB_EVAL_JS" "$@"; }
      if [ -n "$NODE_BIN" ] && [ -f "$DB_EVAL_JS" ]; then
          echo "Checking MongoDB replica set status..."
          if db_eval rs-conf-host "$RS_URL" 2>/dev/null | grep -q "^OK:"; then
              echo "Replica set already initialized."
          else
              echo "Initializing replica set rs0..."
              db_eval rs-initiate "$RS_URL" "127.0.0.1:27017" || true
              sleep 3
              echo "Replica set rs0 initialized."
          fi
          USE_CHANGE_STREAMS=true
      else
          echo "node/db-eval not found. Skipping replica set initialization. Using polling."
          USE_CHANGE_STREAMS=false
      fi
      #----------------------------------------------------------------------
      #-------------------- WAIT FOR MONGODB TO BE READY --------------------
      # Do not start WeKan until MongoDB is reachable and a primary is elected,
      # otherwise the first index creation crashes with "Topology is closed".
      # After WEKAN_DB_WAIT_TIMEOUT seconds (default 120) the upgrade guidance
      # below is printed once (English only); WeKan keeps retrying after that.
      if [ -n "$NODE_BIN" ] && [ -f "$DB_EVAL_JS" ]; then
          WEKAN_DB_WAIT_TIMEOUT=${WEKAN_DB_WAIT_TIMEOUT:-120}
          db_waited=0
          db_hint_shown=false
          echo "Waiting for MongoDB to be ready at 127.0.0.1:27017..."
          until db_eval primary "$RS_URL" > /dev/null 2>&1; do
              if [ "$db_hint_shown" != "true" ] && [ "$db_waited" -ge "$WEKAN_DB_WAIT_TIMEOUT" ]; then
                  echo ""
                  echo "========================================================================"
                  echo "WeKan: still cannot connect to MongoDB."
                  echo ""
                  echo "If you just upgraded WeKan or MongoDB, the existing database may have"
                  echo "been created by an OLDER MongoDB version that the new MongoDB cannot"
                  echo "open, so MongoDB never finishes starting and WeKan keeps waiting here."
                  echo ""
                  echo "Upgrade the database (dump with the old version, restore with the new):"
                  echo "  1. Start the OLD, previously-working MongoDB version."
                  echo "  2. Back up:   mongodump --archive=wekan.archive --gzip"
                  echo "  3. Stop old MongoDB. Start the NEW MongoDB on an EMPTY data dir."
                  echo "  4. Restore:   mongorestore --archive=wekan.archive --gzip --drop"
                  echo "  5. Start WeKan again."
                  echo ""
                  echo "Attachments and avatars are stored ON DISK under WRITABLE_PATH, NOT"
                  echo "in MongoDB, so when moving to a new server ALSO copy that whole"
                  echo "directory (it contains 'files', 'attachments' and 'avatars'):"
                  echo "  - Snap:   /var/snap/wekan/common/files"
                  echo "  - Docker: the 'wekan-files' volume mounted at /data"
                  echo "  - Source: the WRITABLE_PATH configured in start-wekan.sh"
                  echo ""
                  echo "Also check the MongoDB log for the real reason (incompatible"
                  echo "featureCompatibilityVersion, wrong mongod version, or an unclean"
                  echo "shutdown needing 'mongod --repair'). WeKan keeps retrying every 5s."
                  echo "========================================================================"
                  echo ""
                  db_hint_shown=true
              fi
              echo "MongoDB not ready yet, retrying in 5 seconds..."
              sleep 5
              db_waited=$((db_waited + 5))
          done
          echo "MongoDB is ready."
      fi
      #----------------------------------------------------------------------
      cd .build/bundle
      #-------------------- USING MONGODB CHANGE STREAMS WITH REPLICA SETS AT CURRENT DATABASE --------------------
      # If you would not like to use Change Streams and replica set for improving speed, change to use polling:
      #export METEOR_REACTIVITY_ORDER=polling
      # https://forums.meteor.com/t/meteor-3-5-beta-change-streams-performance-improvements/64461#change-streams-setup-3
      # https://github.com/meteor/meteor/blob/release-3.5/v3-docs/docs/performance/change-streams-observer-driver.md#choosing-the-reactivity-driver-order
      # Keep oplog/polling fallback available for deployments that cannot use Change Streams:
      # https://github.com/wekan/wekan/issues/6307#issuecomment-4299349231
      # Later change to: METEOR_REACTIVITY_ORDER=changeStreams,oplog,polling
      if [ "$USE_CHANGE_STREAMS" = "true" ]; then
          export METEOR_REACTIVITY_ORDER=changeStreams,oplog,polling
          # sockjs is the only transport WeKan ships: no bundle carries
          # uWebSockets.js, and uws is coerced to sockjs at startup.
          export DDP_TRANSPORT=sockjs
      else
          export METEOR_REACTIVITY_ORDER=polling
      fi
      #-------------------- REQUIRED SETTINGS START --------------------
      # WRITEABLE PATH REQUIRED TO EXISTS AND BE WRITABLE FOR ATTACHMENTS TO WORK
      export WRITABLE_PATH=..
      #-----------------------------------------------------------------
      # MongoDB database URL required
      export MONGO_URL=mongodb://127.0.0.1:27017/wekan
      # MONGO_URL_FILE : a file holding the whole MongoDB URL, password included
      # (Docker secrets). Comment out MONGO_URL above to use it.
      # example : export MONGO_URL_FILE=/run/secrets/mongo_url
      #export MONGO_URL_FILE=
      #-----------------------------------------------------------------
      # MONGO_OPLOG_URL: MongoDB oplog connection for real-time reactivity
      # Required for Change Streams and OpLog tailing to work.
      # For local MongoDB replica set named 'rs0':
      if [ "$USE_CHANGE_STREAMS" = "true" ]; then
          export MONGO_OPLOG_URL=mongodb://127.0.0.1:27017/local?replicaSet=rs0
      fi
      # For production with credentials and remote MongoDB:
      #   export MONGO_OPLOG_URL=mongodb://<user>:<password>@<host>:<port>/local?authSource=admin&replicaSet=rsWekan
      #-----------------------------------------------------------------
      # If port is 80, must change ROOT_URL to: http://YOUR-WEKAN-SERVER-IPv4-ADDRESS , like http://192.168.0.100
      # If port is not 80, must change ROOT_URL to: http://YOUR-WEKAN-SERVER-IPv4-ADDRESS:YOUR-PORT-NUMBER , like http://192.168.0.100:2000
      # If ROOT_URL is not correct, these do not work: translations, uploading attachments.
      export ROOT_URL=${ROOT_URL:-http://localhost:2000}
      # If at public Internet, required different SSL/TLS settings:
      # - https://wekan.fi/docs/Platforms/Webserver/Settings/
      # - Also at wiki: SSL/TLS config for Caddy/Nginx/Apache
      #-----------------------------------------------------------------
      # Must change to YOUR-PORT-NUMBER:
      export PORT=2000
      #-------------------- REQUIRED SETTINGS END ----------------------
      #
      #-------------------- OPTIONAL SETTINGS START --------------------
      # If at public Internet, required different settings:
      # - For ROOT_URL: https://wekan.fi/docs/Platforms/Webserver/Settings/
      # - For SSL/TLS, also at above wiki right menu: config for Caddy/Nginx/Apache
      #-----------------------------------------------------------------
      # Debug OIDC OAuth2 etc.
      #export DEBUG=true
      #-----------------------------------------------------------------
      # ==== AWS S3 FOR FILES ====
      # Any region. For example:
      #   us-standard,us-west-1,us-west-2,
      #   eu-west-1,eu-central-1,
      #   ap-southeast-1,ap-northeast-1,sa-east-1
      #
      #export S3='{"s3":{"key": "xxx", "secret": "xxx", "bucket": "xxx", "region": "xxx"}}'
      # S3_SECRET_KEY_FILE : a file holding S3_SECRET_KEY, the S3 secret access key (Docker secrets)
      # example : export S3_SECRET_KEY_FILE=/run/secrets/s3_secret_key
      #export S3_SECRET_KEY_FILE=
      #-----------------------------------------------------------------
      # https://wekan.fi/docs/Features/Email/Troubleshooting-Mail/
      # https://github.com/wekan/wekan-mongodb/blob/master/docker-compose.yml
      # In Admin Panel / People / Email, enable "Enable below email settings"
      # to reveal additional email sending options below the checkbox.
      export MAIL_URL=smtp://user:pass@mailserver.example.com:25/
      export MAIL_FROM='Wekan Boards <info@example.com>'
      # Currently MAIL_SERVICE is not in use.
      #export MAIL_SERVICE=Outlook365
      #export MAIL_SERVICE_USER=firstname.lastname@hotmail.com
      #export MAIL_SERVICE_PASSWORD=SecretPassword
      # MAIL_URL_FILE : a file holding the whole MAIL_URL, password included (Docker secrets)
      # example : export MAIL_URL_FILE=/run/secrets/mail_url
      #export MAIL_URL_FILE=
      #---------------------------------------------
      #export KADIRA_OPTIONS_ENDPOINT=http://127.0.0.1:11011
      #---------------------------------------------
      #---------------------------------------------
      # ==== NUMBER OF SEARCH RESULTS PER PAGE BY DEFAULT ====
      #export RESULTS_PER_PAGE=20
      #---------------------------------------------
      # Wekan Export Board works when WITH_API=true.
      # If you disable Wekan API with false, Export Board does not work.
      export WITH_API=true
      #---------------------------------------------------------------
      # ==== AFTER OIDC LOGIN, ADD USERS AUTOMATICALLY TO THIS BOARD ID ====
      # https://github.com/wekan/wekan/pull/5098
      #- DEFAULT_BOARD_ID=abcd1234
      #---------------------------------------------------------------
      # ==== PASSWORD BRUTE FORCE PROTECTION ====
      #https://atmospherejs.com/lucasantoniassi/accounts-lockout
      #Defaults below. Uncomment to change. wekan/server/accounts-lockout.js
      #export ACCOUNTS_LOCKOUT_KNOWN_USERS_FAILURES_BEFORE=3
      #export ACCOUNTS_LOCKOUT_KNOWN_USERS_PERIOD=60
      #export ACCOUNTS_LOCKOUT_KNOWN_USERS_FAILURE_WINDOW=15
      #export ACCOUNTS_LOCKOUT_UNKNOWN_USERS_FAILURES_BERORE=3
      #export ACCOUNTS_LOCKOUT_UNKNOWN_USERS_LOCKOUT_PERIOD=60
      #export ACCOUNTS_LOCKOUT_UNKNOWN_USERS_FAILURE_WINDOW=15
      #---------------------------------------------------------------
      # ==== ACCOUNT OPTIONS ====
      # https://docs.meteor.com/api/accounts-multi.html#AccountsCommon-config
      # Defaults below. Uncomment to change. wekan/server/accounts-common.js
      # - ACCOUNTS_COMMON_LOGIN_EXPIRATION_IN_DAYS=90
      # Disable accounts unused for this many days (admins never). Unset or 0 = off.
      #export USERS_DISABLE_INACTIVE_AFTER_DAYS=180
      # LOGOUT_IDLE_MINUTES : Sign a browser session out after this many minutes without a key press, click,
      # touch or scroll. Empty or 0 = off (default). REST API tokens are not affected.
      #export LOGOUT_IDLE_MINUTES=30
      # REQUIRE_2FA : Compulsory two-factor authentication for accounts that sign in with a WeKan password:
      # off (default), admins or all. They must set it up right after signing in.
      #export REQUIRE_2FA=admins
      # PASSWORD_MIN_LENGTH : Minimum password length, in characters. Default 8. A sign-in with a shorter
      # password is listed in Admin Panel / Problems / Password length; nothing is refused unless enforced:
      #export PASSWORD_MIN_LENGTH=12
      # PASSWORD_MIN_LENGTH_ENFORCE : true = refuse a shorter new password, and make an account that
      # signs in with a shorter one change it; the change signs every session out. Off by default.
      #export PASSWORD_MIN_LENGTH_ENFORCE=true
      # PASSWORD_CHECK_PWNED : true = refuse a new password found in a known data breach. Off by default.
      # Only 5 hex digits of its SHA-1 are sent to api.pwnedpasswords.com.
      #export PASSWORD_CHECK_PWNED=true
      # HSTS_MAX_AGE : Strict-Transport-Security max-age in seconds, sent only when ROOT_URL is https.
      # Default 15552000 (180 days). 0 = do not send it.
      #export HSTS_MAX_AGE=31536000
      # HSTS_INCLUDE_SUBDOMAINS : true = HSTS covers every subdomain too. Only when ALL of them have HTTPS.
      #export HSTS_INCLUDE_SUBDOMAINS=false
      # HSTS_PRELOAD : true = add the preload token (needs includeSubDomains and max-age >= 31536000).
      #export HSTS_PRELOAD=false
      # Keep Admin Panel filesystem backups this many days (newest always kept).
      # Unset or 0 = all. Admin Panel / Attachments / Backup can set it too.
      #export BACKUP_KEEP_DAYS=7
      # ACCOUNTS_COOKIE_REFRESH_RATE_LIMIT: Login-cookie refreshes allowed per 10 seconds from one address (Meteor default 30); raise it behind a reverse proxy that is not trusted for the client address. Admin Panel / People / Login overrides it; applies from the next start.
      #export ACCOUNTS_COOKIE_REFRESH_RATE_LIMIT=100
      # INBOUND_IMAP_POLL_SECONDS: Email to card: how often IMAP mailboxes are read, in seconds (default 60, at least 15).
      #export INBOUND_IMAP_POLL_SECONDS=60
      # INBOUND_EMAIL_PER_ADDRESS_PER_HOUR: Email to card: cards one sender address can make per hour (default 60).
      #export INBOUND_EMAIL_PER_ADDRESS_PER_HOUR=60
      # INBOUND_EMAIL_WEBHOOK_SECRET: Email to card: the secret the mail provider must send with each webhook POST, if not set in Admin Panel / People / Notification Settings / Email to card.
      #export INBOUND_EMAIL_WEBHOOK_SECRET=long-random-value
      # INBOUND_EMAIL_MAX_BYTES: Email to card: largest message in bytes (default 31457280, 30 MB).
      #export INBOUND_EMAIL_MAX_BYTES=31457280
      # INBOUND_EMAIL_MAX_ATTACHMENT_BYTES: Email to card: largest attachment in bytes (default 26214400, 25 MB).
      #export INBOUND_EMAIL_MAX_ATTACHMENT_BYTES=26214400
      # EMAIL_VIEW_SENDS_PER_HOUR: Emails one user can send from the email view per hour (default 50).
      #export EMAIL_VIEW_SENDS_PER_HOUR=50
      # INBOUND_IMAP_DISABLED: true stops THIS server process from reading IMAP mailboxes - for a multi-pod deployment where one pod should read them. Environment only: an Admin Panel value would be shared by every pod.
      #export INBOUND_IMAP_DISABLED=true
      # WEKAN_DISK_MONITOR: false turns off the disk-usage monitor of this server (Admin Panel / Problems / Disk usage). Default on.
      #export WEKAN_DISK_MONITOR=false
      # WEKAN_DISK_WATCH_PATHS: Comma-separated paths on this server whose disk usage is watched, instead of the data and files directories.
      #export WEKAN_DISK_WATCH_PATHS=/data,/var/lib/wekan
      # WEKAN_RAM_MONITOR: false turns off the memory monitor of this server (Admin Panel / Problems / Memory usage). Default on.
      #export WEKAN_RAM_MONITOR=false
      # CLOUD: The Cloud Admin container's own domain, e.g. cloud.wekan.fi: only then is there a Cloud Panel (Admin Panel / Cloud), and only at that address. Empty: none. Never set from the browser.
      #export CLOUD=cloud.example.com
      # WEKAN_IMPORT_RUN_STALE_MS: Milliseconds after which an import with no progress counts as interrupted and can be resumed or discarded (at least 60000).
      #export WEKAN_IMPORT_RUN_STALE_MS=600000
      # EVENTLOG_RETENTION_DAYS: Days after which an Admin Panel / Problems event is deleted by the daily sweep, so resolved problems age out; a recurring problem keeps a recent date and stays. Default 90, 0 = keep forever.
      #export EVENTLOG_RETENTION_DAYS=90
      # LOGIN_ADDRESS_RETENTION_DAYS: Days a sign-in address is kept on the account, in loginAddresses and in shortPasswordLogins after its last use. Default 365; 0 keeps them.
      #export LOGIN_ADDRESS_RETENTION_DAYS=365
      # LOGIN_ADDRESS_RECORDED: false records no sign-in address at all: not on the account, not in the login reports. The lockout still counts failed sign-ins per address.
      #export LOGIN_ADDRESS_RECORDED=true
      # USERS_ANONYMIZE_INACTIVE_AFTER_DAYS: Days after an account was disabled for inactivity (USERS_DISABLE_INACTIVE_AFTER_DAYS) that it is anonymised, as Member Settings / Anonymize does. Off unless set; administrators are never anonymised.
      #export USERS_ANONYMIZE_INACTIVE_AFTER_DAYS=
      # REGISTRATION_MINIMUM_AGE: Ask "I am at least N years old" on the sign-up form and refuse a password sign-up without it (GDPR Art. 8: 16, or 13-16 where a country lowers it; COPPA: 13). Off unless set; no birth date is stored.
      #export REGISTRATION_MINIMUM_AGE=16
      # BACKUP_PASSPHRASE: Encrypt every Admin Panel backup with this passphrase (AES-256-GCM, at least 16 characters), on disk and in cloud storage; restoring one needs the same passphrase. Keep it somewhere other than the backups.
      #export BACKUP_PASSPHRASE=
      # ATTACHMENTS_PASSPHRASE: Lets Admin Panel / Attachments / Encrypt encrypt the attachments on this server's disk (at least 16 characters); their addresses stay the same. Without it, encrypted attachments cannot be read: keep it somewhere other than the server.
      #export ATTACHMENTS_PASSPHRASE=
      # ADMIN_AUDIT_RETENTION_DAYS: Days the administrators' audit log (Admin Panel / People / Audit log) is kept. Default 365; 0 keeps it; a HIPAA deployment sets 2190 or more.
      #export ADMIN_AUDIT_RETENTION_DAYS=365
      # AUDIT_LOG_STDOUT: Write every audit log row, security problem and data access also to standard output as one JSON line, for a SIEM. Off unless set to json.
      #export AUDIT_LOG_STDOUT=json
      # ACTIVITIES_RETENTION_DAYS: Days board activity rows are kept; off unless set. The change history of cards is never removed.
      #export ACTIVITIES_RETENTION_DAYS=
      # WORKLOAD_ABSENCE_RETENTION_DAYS: Days after its end a workload absence is kept; off unless set. Absences can be health data.
      #export WORKLOAD_ABSENCE_RETENTION_DAYS=
      # WORKLOAD_ABSENCE_TYPE_RECORDED: false stores every new workload absence as "other", so no sick leave is recorded.
      #export WORKLOAD_ABSENCE_TYPE_RECORDED=
      # Attachment retention, off unless set (docs/Features/Cards/Attachments/README.md):
      #export ATTACHMENTS_RETENTION_DAYS=730
      #export ATTACHMENTS_RETENTION_MODE=uploaded
      #export ATTACHMENTS_PURGE_DELETED_AFTER_DAYS=30
      #export ATTACHMENTS_RETENTION_DRY_RUN=true
      #export ATTACHMENTS_RETENTION_MAX_PER_RUN=1000
      #---------------------------------------------------------------
      # ==== Allow configuration to validate uploaded attachments ====
      #export ATTACHMENTS_UPLOAD_EXTERNAL_PROGRAM="/usr/local/bin/avscan {file}"
      #export ATTACHMENTS_UPLOAD_MIME_TYPES="image/*,text/*"
      #export ATTACHMENTS_UPLOAD_MAX_SIZE=5000000
      #---------------------------------------------------------------
      # ==== Allow configuration to validate uploaded avatars ====
      #export AVATARS_UPLOAD_EXTERNAL_PROGRAM="/usr/local/bin/avscan {file}"
      #export AVATARS_UPLOAD_MIME_TYPES="image/*"
      #export AVATARS_UPLOAD_MAX_SIZE=500000
      # DEFAULT_AVATAR_URL : avatar of users who have not set one, a URL with {username},
      # {userId}, {emailMd5} or {emailSha256} replaced. Example: http://192.168.1.200/avatars/{username}.png
      #export DEFAULT_AVATAR_URL=
      #---------------------------------------------------------------
      #---------------------------------------------------------------
      # ==== CARD OPENED, SEND WEBHOOK MESSAGE ====
      export CARD_OPENED_WEBHOOK_ENABLED=false
      #---------------------------------------------------------------
      # ==== Allow to shrink attached/pasted image ====
      # https://github.com/wekan/wekan/pull/2544
      #export MAX_IMAGE_PIXEL=1024
      #export IMAGE_COMPRESS_RATIO=80
      #---------------------------------------------------------------
      # ==== NOTIFICATION TRAY AFTER READ DAYS BEFORE REMOVE =====
      # Number of days after a notification is read before we remove it.
      # Default: 2
      #- NOTIFICATION_TRAY_AFTER_READ_DAYS_BEFORE_REMOVE=2
      #---------------------------------------------------------------
      # ==== BIGEVENTS DUE ETC NOTIFICATIONS =====
      # https://github.com/wekan/wekan/pull/2541
      # Introduced a system env var BIGEVENTS_PATTERN default as "NONE",
      # so any activityType matches the pattern, system will send out
      # notifications to all board members no matter they are watching
      # or tracking the board or not. Owner of the wekan server can
      # disable the feature by setting this variable to "NONE" or
      # change the pattern to any valid regex. i.e. '|' delimited
      # activityType names.
      # a) Example
      #export BIGEVENTS_PATTERN=due
      # b) All
      #export BIGEVENTS_PATTERN=received|start|due|end
      # c) Disabled
      export BIGEVENTS_PATTERN=NONE
      #---------------------------------------------------------------
      # ==== NOTIFY ON ASSIGN =====
      # Notify the user directly when they are added as a card member or
      # assignee. Set false to disable.
      #export NOTIFY_ON_ASSIGN=true
      #---------------------------------------------------------------
      # ==== EMAIL DUE DATE NOTIFICATION =====
      # https://github.com/wekan/wekan/pull/2536
      # System timelines will be showing any user modification for
      # dueat startat endat receivedat, also notification to
      # the watchers and if any card is due, about due or past due.
      #
      # Notify due days, default is None.
      #export NOTIFY_DUE_DAYS_BEFORE_AND_AFTER=2,0
      # it will notify user 2 days before due day and on the due day
      #
      # Notify due at hour of day. Default every morning at 8am. Can be 0-23.
      # If env variable has parsing error, use default. Notification sent to watchers.
      #export NOTIFY_DUE_AT_HOUR_OF_DAY=8
      #-----------------------------------------------------------------
      # ==== EMAIL NOTIFICATION TIMEOUT, ms =====
      # Defaut: 30000 ms = 30s
      #export EMAIL_NOTIFICATION_TIMEOUT=30000
      #-----------------------------------------------------------------
      # CORS: Set Access-Control-Allow-Origin header. Example: *
      #export CORS=*
      # To enable the Set Access-Control-Allow-Headers header. "Authorization,Content-Type" is required for cross-origin use of the API.
      #export CORS_ALLOW_HEADERS=Authorization,Content-Type
      # To enable the Set Access-Control-Expose-Headers header.  This is not needed for typical CORS situations. Example: *
      #export CORS_EXPOSE_HEADERS=*
      #---------------------------------------------
      ## Optional: Integration with Matomo https://matomo.org that is installed to your server
      ## The address of the server where Matomo is hosted:
      ##export MATOMO_ADDRESS=https://example.com/matomo
      #export MATOMO_ADDRESS=
      ## The value of the site ID given in Matomo server for Wekan
      # Example: export MATOMO_SITE_ID=123456789
      #export MATOMO_SITE_ID=''
      ## The option do not track which enables users to not be tracked by matomo"
      #Example: export MATOMO_DO_NOT_TRACK=false
      #export MATOMO_DO_NOT_TRACK=true
      ## The option that allows matomo to retrieve the username:
      # Example: export MATOMO_WITH_USERNAME=true
      #export MATOMO_WITH_USERNAME='false'
      #---------------------------------------------
      # ==== METRICS ALLOWED IP ADDRESSES ====
      # https://wekan.fi/docs/Features/Metrics/
      #export METRICS_ALLOWED_IP_ADDRESSES=192.168.0.100,192.168.0.200
      #---------------------------------------------
      # ==== ADMIN PANEL ALLOWED IP ADDRESSES ====
      # https://wekan.fi/docs/Features/Admin-Panel/Admin-Panel-Allowed-Addresses/
      # The IPv4 and IPv6 addresses and CIDR ranges the Admin Panel and the admin
      # REST API can be used from. Set here, it wins over the Admin Panel list.
      # any = no restriction, the way back in after a list that locked you out.
      #export ADMIN_PANEL_ALLOWED_IP_ADDRESSES=192.168.0.0/24,2001:db8::/32
      #-----------------------------------------------------------------
      # Enable browser policy and allow one trusted URL that can have iframe that has Wekan embedded inside.
      # Setting this to false is not recommended, it also disables all other browser policy protections
      # and allows all iframing etc. See wekan/server/policy.js
      # Default value: true
      export BROWSER_POLICY_ENABLED=true
      # When browser policy is enabled, HTML code at this Trusted URL can have iframe that embeds Wekan inside.
      # Example: export TRUSTED_URL=http://example.com
      export TRUSTED_URL=''
      # What to send to Outgoing Webhook, or leave out. Example, that includes all that are default: cardId,listId,oldListId,boardId,comment,user,card,commentId .
      # Example: export WEBHOOKS_ATTRIBUTES=cardId,listId,oldListId,boardId,comment,user,card,commentId
      export WEBHOOKS_ATTRIBUTES=''
      #---------------------------------------------
      # ==== AUTOLOGIN WITH OIDC/OAUTH2 ====
      # https://wekan.fi/docs/Features/Login-Page/autologin/
      #export OIDC_REDIRECTION_ENABLED=true
      # OIDC RP-initiated logout endpoint (end_session_endpoint). When set, "Log Out"
      # ends the identity provider session and returns the user to Wekan (ROOT_URL)
      # via post_logout_redirect_uri, instead of landing on the provider home page
      # (which errors for non-admin users). See https://github.com/wekan/wekan/issues/6158
      # Keycloak example:
      #export OAUTH2_LOGOUT_ENDPOINT=/realms/<keycloak realm>/protocol/openid-connect/logout
      #---------------------------------------------
      # OAUTH2 ORACLE on premise identity manager OIM
      #export ORACLE_OIM_ENABLED=true
      #---------------------------------------------
      # ==== OAUTH2 AZURE ====
      # https://wekan.fi/docs/Features/Login-Page/Azure/
      # 1) Register the application with Azure. Make sure you capture
      #    the application ID as well as generate a secret key.
      # 2) Configure the environment variables. This differs slightly
      #     by installation type, but make sure you have the following:
      #export OAUTH2_ENABLED=true
      #
      # Optional OAuth2 CA Cert, see https://github.com/wekan/wekan/issues/3299
      #export OAUTH2_CA_CERT=ABCD1234
      #
      # Use OAuth2 ADFS additional changes. Also needs OAUTH2_ENABLED=true setting.
      #export OAUTH2_ADFS_ENABLED=false
      #
      # Azure AD B2C. https://github.com/wekan/wekan/issues/5242
      #export OAUTH2_B2C_ENABLED=false
      #
      # SECURITY (GHSA-mp7g-hj5q-gxhq): Link an OIDC login to a pre-existing
      # Wekan account (password/LDAP) that has the same email address. OFF by
      # default. When false, an OIDC login whose email already belongs to
      # another account is rejected instead of merged, preventing account
      # takeover via spoofed email claims. Only enable if you fully trust your
      # OIDC provider's email claims; even then the provider must send
      # email_verified=true for the merge to happen.
      #export OAUTH2_MERGE_EXISTING_USERS=false
      #
      # When false, OAuth2/OIDC login is refused for users that do not already
      # have a Wekan account (matched by verified email).
      #export OAUTH2_AUTO_REGISTRATION=true
      #
      # Comma/space separated OAuth2/OIDC group names whose members become Wekan
      # admins. Empty = off.
      #export OAUTH2_ADMIN_GROUPS=
      #
      # OAuth2 docs: https://wekan.fi/docs/Features/Login-Page/OAuth2/
      # OAuth2 login style: redirect (default) or popup.
      #export OAUTH2_LOGIN_STYLE=redirect
      #
      # Application GUID captured during app registration:
      #export OAUTH2_CLIENT_ID=xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxx
      #
      # Secret key generated during app registration:
      #export OAUTH2_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
      # OAUTH2_SECRET_FILE : Secret key file for OAuth2 (Docker secrets)
      # example : export OAUTH2_SECRET_FILE=/run/secrets/oauth2_secret
      #export OAUTH2_SECRET_FILE=
      #export OAUTH2_SERVER_URL=https://login.microsoftonline.com/
      #export OAUTH2_AUTH_ENDPOINT=/oauth2/v2.0/authorize
      #export OAUTH2_USERINFO_ENDPOINT=https://graph.microsoft.com/oidc/userinfo
      #export OAUTH2_TOKEN_ENDPOINT=/oauth2/v2.0/token
      #
      # The claim name you want to map to the unique ID field:
      #export OAUTH2_ID_MAP=email
      #
      # The claim name you want to map to the username field:
      #export OAUTH2_USERNAME_MAP=email
      #
      # The claim name you want to map to the full name field:
      #export OAUTH2_FULLNAME_MAP=name
      #
      # The claim name you want to map to the email field:
      #export OAUTH2_EMAIL_MAP=email
      #-----------------------------------------------------------------
      # ==== OAUTH2 KEYCLOAK ====
      # https://wekan.fi/docs/Features/Login-Page/Keycloak/  <== MAPPING INFO, REQUIRED
      #export OAUTH2_ENABLED=true
      # OAuth2 login style: redirect (default) or popup.
      #export OAUTH2_LOGIN_STYLE=redirect
      #export OAUTH2_CLIENT_ID=<Keycloak create Client ID>
      #export OAUTH2_SERVER_URL=<Keycloak server URL - https://keycloak.example.com>
      #export OAUTH2_AUTH_ENDPOINT=/realms/<keycloak realm>/protocol/openid-connect/auth
      #export OAUTH2_USERINFO_ENDPOINT=/realms/<keycloak realm>/protocol/openid-connect/userinfo
      #export OAUTH2_TOKEN_ENDPOINT=/realms/<keycloak realm>/protocol/openid-connect/token
      #export OAUTH2_SECRET=<keycloak client secret>
      #export OAUTH2_ID_MAP=sub
      #export OAUTH2_USERNAME_MAP=preferred_username
      #export OAUTH2_EMAIL_MAP=email
      #export OAUTH2_FULLNAME_MAP=name
      #-----------------------------------------------------------------
      # ==== OAUTH2 DOORKEEPER ====
      # OAuth2 docs: https://wekan.fi/docs/Features/Login-Page/OAuth2/
      # https://github.com/wekan/wekan/issues/1874
      # https://wekan.fi/docs/Features/Login-Page/OAuth2/
      # Enable the OAuth2 connection
      #export OAUTH2_ENABLED=true
      #
      # OAuth2 login style: redirect (default) or popup.
      #export OAUTH2_LOGIN_STYLE=redirect
      #
      # OAuth2 Client ID.
      #export OAUTH2_CLIENT_ID=abcde12345
      #
      # OAuth2 Secret.
      #export OAUTH2_SECRET=54321abcde
      #
      # OAuth2 Server URL.
      #export OAUTH2_SERVER_URL=https://chat.example.com
      #
      # OAuth2 Authorization Endpoint.
      #export OAUTH2_AUTH_ENDPOINT=/oauth/authorize
      #
      # OAuth2 Userinfo Endpoint.
      #export OAUTH2_USERINFO_ENDPOINT=/oauth/userinfo
      #
      # OAuth2 Token Endpoint.
      #export OAUTH2_TOKEN_ENDPOINT=/oauth/token
      #
      # OAUTH2 ID Token Whitelist Fields.
      #export OAUTH2_ID_TOKEN_WHITELIST_FIELDS=[]
      #
      # OAUTH2 Request Permissions.
      #export OAUTH2_REQUEST_PERMISSIONS=openid profile email
      #
      # OAuth2 ID Mapping
      #export OAUTH2_ID_MAP=
      #
      # OAuth2 Username Mapping
      #export OAUTH2_USERNAME_MAP=
      #
      # OAuth2 Fullname Mapping
      #export OAUTH2_FULLNAME_MAP=
      #
      # OAuth2 Email Mapping
      #export OAUTH2_EMAIL_MAP=
      #---------------------------------------------
      # LDAP_ENABLE : Enable or not the connection by the LDAP
      # example :  export LDAP_ENABLE=true
      #export LDAP_ENABLE=false
      #
      # LDAP_PORT : The port of the LDAP server
      # example :  export LDAP_PORT=389
      #export LDAP_PORT=389
      #
      # LDAP_HOST : The host server for the LDAP server
      # example :  export LDAP_HOST=localhost
      #export LDAP_HOST=
      #
      #-----------------------------------------------------------------
      # ==== LDAP AD Simple Auth ====
      #
      # Set to true, if you want to connect with Active Directory by Simple Authentication.
      # When using AD Simple Auth, LDAP_BASEDN is not needed.
      #
      # Example:
      #export LDAP_AD_SIMPLE_AUTH=true
      #
      # === LDAP User Authentication ===
      #
      # a) Option to login to the LDAP server with the user's own username and password, instead of
      #    an administrator key. Default: false (use administrator key).
      #
      # b) When using AD Simple Auth, set to true, when login user is used for binding,
      #    and LDAP_BASEDN is not needed.
      #
      # Example:
      #export LDAP_USER_AUTHENTICATION=true
      #
      # Which field is used to find the user for the user authentication. Default: uid.
      #export LDAP_USER_AUTHENTICATION_FIELD=uid
      #
      # === LDAP Default Domain ===
      #
      # a) In case AD SimpleAuth is configured, the default domain is appended to the given
      #    loginname for creating the correct username for the bind request to AD.
      #
      # b) The default domain of the ldap it is used to create email if the field is not map
      #     correctly with the LDAP_SYNC_USER_DATA_FIELDMAP
      #
      # Example :
      #export LDAP_DEFAULT_DOMAIN=mydomain.com
      #
      #-----------------------------------------------------------------
      # ==== LDAP BASEDN Auth ====
      #
      # LDAP_BASEDN : The base DN for the LDAP Tree
      # example :  export LDAP_BASEDN=ou=user,dc=example,dc=org
      #export LDAP_BASEDN=
      #
      #---------------------------------------------
      # LDAP_LOGIN_FALLBACK : Fallback on the default authentication method
      # example :  export LDAP_LOGIN_FALLBACK=true
      #export LDAP_LOGIN_FALLBACK=false
      #
      # LDAP_RECONNECT : Reconnect to the server if the connection is lost
      # example :  export LDAP_RECONNECT=false
      #export LDAP_RECONNECT=true
      #
      # LDAP_TIMEOUT : Overall timeout, in milliseconds
      # example :  export LDAP_TIMEOUT=12345
      #export LDAP_TIMEOUT=10000
      #
      # LDAP_IDLE_TIMEOUT : Specifies the timeout for idle LDAP connections in milliseconds
      # example :  export LDAP_IDLE_TIMEOUT=12345
      #export LDAP_IDLE_TIMEOUT=10000
      #
      # LDAP_CONNECT_TIMEOUT : Connection timeout, in milliseconds
      # example :  export LDAP_CONNECT_TIMEOUT=12345
      #export LDAP_CONNECT_TIMEOUT=10000
      #
      # LDAP_AUTHENTIFICATION : If the LDAP needs a user account to search
      # example :  export LDAP_AUTHENTIFICATION=true
      #export LDAP_AUTHENTIFICATION=false
      #
      # LDAP_AUTHENTIFICATION_USERDN : The search user DN
      # example :  export LDAP_AUTHENTIFICATION_USERDN=cn=admin,dc=example,dc=org
      #----------------------------------------------------------------------------
      # The search user DN - You need quotes when you have spaces in parameters
      # 2 examples:
      #export LDAP_AUTHENTIFICATION_USERDN="CN=ldap admin,CN=users,DC=domainmatter,DC=lan"
      #export LDAP_AUTHENTIFICATION_USERDN="CN=wekan_adm,OU=serviceaccounts,OU=admin,OU=prod,DC=mydomain,DC=com"
      #---------------------------------------------------------------------------
      # LDAP_AUTHENTIFICATION_PASSWORD : The password for the search user
      # example : AUTHENTIFICATION_PASSWORD=admin
      #export LDAP_AUTHENTIFICATION_PASSWORD=
      # LDAP_AUTHENTIFICATION_PASSWORD_FILE : The password file for the search user (Docker secrets)
      # example : export LDAP_AUTHENTIFICATION_PASSWORD_FILE=/run/secrets/ldap_auth_password
      #export LDAP_AUTHENTIFICATION_PASSWORD_FILE=
      #
      # LDAP_LOG_ENABLED : Enable logs for the module
      # example :  export LDAP_LOG_ENABLED=true
      #export LDAP_LOG_ENABLED=false
      #
      # LDAP_BACKGROUND_SYNC : If the sync of the users should be done in the background
      # example :  export LDAP_BACKGROUND_SYNC=true
      #export LDAP_BACKGROUND_SYNC=false
      #
      # LDAP_BACKGROUND_SYNC_INTERVAL : At which interval does the background task sync in milliseconds
      # The format must be as specified in:
      # https://bunkat.github.io/later/parsers.html#text
      #export LDAP_BACKGROUND_SYNC_INTERVAL=every 1 hours
      # At which interval does the background task sync in milliseconds.
      # Leave this unset, so it uses default, and does not crash.
      # https://github.com/wekan/wekan/issues/2354#issuecomment-515305722
      export LDAP_BACKGROUND_SYNC_INTERVAL=''
      #
      # LDAP_BACKGROUND_SYNC_KEEP_EXISTANT_USERS_UPDATED :
      # example :  export LDAP_BACKGROUND_SYNC_KEEP_EXISTANT_USERS_UPDATED=true
      #export LDAP_BACKGROUND_SYNC_KEEP_EXISTANT_USERS_UPDATED=false
      #
      # LDAP_BACKGROUND_SYNC_IMPORT_NEW_USERS :
      # example :  export LDAP_BACKGROUND_SYNC_IMPORT_NEW_USERS=true
      #export LDAP_BACKGROUND_SYNC_IMPORT_NEW_USERS=false
      #
      # LDAP_BACKGROUND_SYNC_DISABLE_NONEXISTANT_USERS : When true, the LDAP
      # background sync disables users no longer present in LDAP (and re-enables
      # them when they reappear).
      #export LDAP_BACKGROUND_SYNC_DISABLE_NONEXISTANT_USERS=false
      #
      # LDAP_ENCRYPTION : If using LDAPS
      # example :  export LDAP_ENCRYPTION=ssl
      #export LDAP_ENCRYPTION=false
      #
      # LDAP_CA_CERT : The certification for the LDAPS server. Certificate needs to be included in this docker-compose.yml file.
      # example :  export LDAP_CA_CERT=-----BEGIN CERTIFICATE-----MIIE+zCCA+OgAwIBAgIkAhwR/6TVLmdRY6hHxvUFWc0+Enmu/Hu6cj+G2FIdAgIC...-----END CERTIFICATE-----
      #export LDAP_CA_CERT=
      #
      # LDAP_REJECT_UNAUTHORIZED : Reject Unauthorized Certificate
      # example :  export LDAP_REJECT_UNAUTHORIZED=true
      #export LDAP_REJECT_UNAUTHORIZED=false
      #
      # LDAP_USER_SEARCH_FILTER : Optional extra LDAP filters. Don't forget the outmost enclosing parentheses if needed
      # example :  export LDAP_USER_SEARCH_FILTER=
      #export LDAP_USER_SEARCH_FILTER=
      #
      # LDAP_USER_SEARCH_SCOPE : base (search only in the provided DN), one (search only in the provided DN and one level deep), or sub (search the whole subtree)
      # example :  export LDAP_USER_SEARCH_SCOPE=one
      #export LDAP_USER_SEARCH_SCOPE=
      #
      # LDAP_USER_SEARCH_FIELD : Which field is used to find the user
      # example :  export LDAP_USER_SEARCH_FIELD=uid
      #export LDAP_USER_SEARCH_FIELD=
      #
      # LDAP_SEARCH_PAGE_SIZE : Used for pagination (0=unlimited)
      # example :  export LDAP_SEARCH_PAGE_SIZE=12345
      #export LDAP_SEARCH_PAGE_SIZE=0
      #
      # LDAP_SEARCH_SIZE_LIMIT : The limit number of entries (0=unlimited)
      # example :  export LDAP_SEARCH_SIZE_LIMIT=12345
      #export LDAP_SEARCH_SIZE_LIMIT=0
      #
      # LDAP_GROUP_FILTER_ENABLE : Enable the login restriction group filter.
      # When true, only members of LDAP_GROUP_FILTER_GROUP_NAME are allowed to log in.
      # NOTE: This flag ONLY controls the login restriction. Admin status sync
      # (LDAP_SYNC_ADMIN_STATUS / LDAP_SYNC_ADMIN_GROUPS) and group->role sync
      # (LDAP_SYNC_GROUP_ROLES) query LDAP groups independently and do NOT require
      # this flag to be true. The group filter metadata below
      # (LDAP_GROUP_FILTER_OBJECTCLASS, LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE,
      # LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT, LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE)
      # must still be configured for any group search to work.
      # example :  export LDAP_GROUP_FILTER_ENABLE=true
      #export LDAP_GROUP_FILTER_ENABLE=false
      #
      # LDAP_GROUP_FILTER_OBJECTCLASS : The object class for filtering
      # example :  export LDAP_GROUP_FILTER_OBJECTCLASS=group
      #export LDAP_GROUP_FILTER_OBJECTCLASS=
      #
      # LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE :
      # example :
      #export LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE=
      #
      # LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE :
      # example :
      #export LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE=
      #
      # LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT :
      # example :
      #export LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT=
      #
      # LDAP_GROUP_FILTER_NESTED : Active Directory nested groups (#6744). When true, a user who is a member of
      # LDAP_GROUP_FILTER_GROUP_NAME through another group (team group -> access
      # group) is a member too: the group searches use AD's
      # LDAP_MATCHING_RULE_IN_CHAIN (1.2.840.113556.1.4.1941). Needs a DN-valued
      # member attribute (member, with LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT=dn).
      # Also applies to admin status, group->role and org/team sync. Default: false.
      # example :  export LDAP_GROUP_FILTER_NESTED=true
      #export LDAP_GROUP_FILTER_NESTED=false
      #
      # LDAP_MIGRATION_ALLOW_PASSWORD_LOGIN : Let users moved from local password login to LDAP still log in with their old local password (true). Default: false
      #export LDAP_MIGRATION_ALLOW_PASSWORD_LOGIN=
      #
      # LDAP_USER_ATTRIBUTES : Comma separated LDAP attributes to read for a user. Empty: all attributes. Example: uid,cn,mail
      #export LDAP_USER_ATTRIBUTES=
      #
      # LDAP_GROUP_BASEDN : Where the LDAP groups are, when they are not under LDAP_BASEDN. Empty: LDAP_BASEDN. Example: ou=groups,dc=example,dc=org
      #export LDAP_GROUP_BASEDN=
      #
      # OAUTH2_AVATAR_MAP : The OIDC user info claim that holds the avatar URL. Default: picture
      #export OAUTH2_AVATAR_MAP=
      #
      # OAUTH2_ALLOWED_EMAIL_DOMAINS : Comma separated e-mail domains allowed to log in with OAuth2/OIDC. Empty: every domain. Example: example.com,example.org
      #export OAUTH2_ALLOWED_EMAIL_DOMAINS=
      # OAUTH2_DEFAULT_ORGANIZATION : an existing organization (short name, display name or id) that every account created by an OAuth2/OIDC login joins.
      #export OAUTH2_DEFAULT_ORGANIZATION=
      #
      # PROPAGATE_OIDC_DATA : Update groups, admin status, e-mail, full name and username from the OIDC provider at every login (true). Default: false
      #export PROPAGATE_OIDC_DATA=
      #
      # OAUTH2_SECRET_JWT_KEY_PATH : Sign in with Apple: path to the private key (.p8) that signs the client secret JWT. Empty: OAUTH2_SECRET is used
      #export OAUTH2_SECRET_JWT_KEY_PATH=
      #
      # OAUTH2_SECRET_JWT_ISSUER : Sign in with Apple: the Team ID, issuer of the client secret JWT
      #export OAUTH2_SECRET_JWT_ISSUER=
      #
      # OAUTH2_SECRET_JWT_KEY_ID : Sign in with Apple: the Key ID of the private key
      #export OAUTH2_SECRET_JWT_KEY_ID=
      #
      # OAUTH2_SECRET_JWT_AUDIENCE : Audience of the client secret JWT. Default: https://appleid.apple.com
      #export OAUTH2_SECRET_JWT_AUDIENCE=
      #
      # OAUTH2_SECRET_JWT_SUBJECT : Subject of the client secret JWT. Default: OAUTH2_CLIENT_ID
      #export OAUTH2_SECRET_JWT_SUBJECT=
      #
      # OAUTH2_SECRET_JWT_EXPIRES_IN : Lifetime of the client secret JWT in seconds. Default: 300
      #export OAUTH2_SECRET_JWT_EXPIRES_IN=
      #
      # CAS_MERGE_EXISTING_USERS : Let a CAS login take over an existing local account with the same username (true). Default: false
      #export CAS_MERGE_EXISTING_USERS=
      #
      # LDAP_GROUP_FILTER_GROUP_NAME :
      # example :
      #export LDAP_GROUP_FILTER_GROUP_NAME=
      #
      # LDAP_UNIQUE_IDENTIFIER_FIELD : This field is sometimes class GUID (Globally Unique Identifier)
      # example :  export LDAP_UNIQUE_IDENTIFIER_FIELD=guid
      #export LDAP_UNIQUE_IDENTIFIER_FIELD=
      #
      # LDAP_UTF8_NAMES_SLUGIFY : Convert the username to utf8
      # example :  export LDAP_UTF8_NAMES_SLUGIFY=false
      #export LDAP_UTF8_NAMES_SLUGIFY=true
      #
      # LDAP_USERNAME_FIELD : Which field contains the ldap username
      # example :  export LDAP_USERNAME_FIELD=username
      #export LDAP_USERNAME_FIELD=
      #
      # LDAP_FULLNAME_FIELD : Which field contains the ldap fullname
      # example :  export LDAP_FULLNAME_FIELD=fullname
      #export LDAP_FULLNAME_FIELD=
      #
      # LDAP_MERGE_EXISTING_USERS :
      # example :  export LDAP_MERGE_EXISTING_USERS=true
      #export LDAP_MERGE_EXISTING_USERS=false
      #
      # LDAP_EMAIL_MATCH_ENABLE : allow existing account matching by e-mail address when username does not match
      # example: LDAP_EMAIL_MATCH_ENABLE=true
      #export LDAP_EMAIL_MATCH_ENABLE=false
      #
      # LDAP_EMAIL_MATCH_REQUIRE : require existing account matching by e-mail address when username does match
      # example: LDAP_EMAIL_MATCH_REQUIRE=true
      #export LDAP_EMAIL_MATCH_REQUIRE=false
      #
      # LDAP_EMAIL_MATCH_VERIFIED : require existing account email address to be verified for matching
      # example: LDAP_EMAIL_MATCH_VERIFIED=true
      #export LDAP_EMAIL_MATCH_VERIFIED=false
      #
      # LDAP_EMAIL_FIELD : which field contains the LDAP e-mail address
      # example: LDAP_EMAIL_FIELD=mail
      #export LDAP_EMAIL_FIELD=
      #
      # LDAP_SYNC_USER_DATA :
      # example :  export LDAP_SYNC_USER_DATA=true
      #export LDAP_SYNC_USER_DATA=false
      #
      # LDAP_SYNC_USER_DATA_FIELDMAP :
      # example :  export LDAP_SYNC_USER_DATA_FIELDMAP={"cn":"name", "mail":"email"}
      #export LDAP_SYNC_USER_DATA_FIELDMAP=
      #
      # The default domain of the ldap it is used to create email if the field is not map correctly
      # with the LDAP_SYNC_USER_DATA_FIELDMAP is defined in setting LDAP_DEFAULT_DOMAIN above.
      #
      # LDAP_SYNC_GROUP_ROLES :
      # example :
      #export LDAP_SYNC_GROUP_ROLES=
      #
      # Enable/Disable syncing of admin status based on ldap groups:
      # NOTE: Admin status sync and group->role sync (LDAP_SYNC_GROUP_ROLES) query
      # LDAP groups on their own. They no longer require LDAP_GROUP_FILTER_ENABLE=true,
      # which only controls the login restriction filter. The group filter metadata
      # (LDAP_GROUP_FILTER_OBJECTCLASS, LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE,
      # LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT, LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE)
      # must still be configured for the group search to work.
      #export LDAP_SYNC_ADMIN_STATUS=true
      #
      # Comma separated list of admin group names to sync.
      #export LDAP_SYNC_ADMIN_GROUPS=group1,group2
      #
      # LDAP_SYNC_ORGANIZATIONS : When true, sync a user's LDAP groups as Wekan Organizations.
      #export LDAP_SYNC_ORGANIZATIONS=false
      #
      # LDAP_SYNC_ORGANIZATIONS_GROUPS : Comma separated allowlist of LDAP group
      # names to sync as Organizations. Empty = all of the user's groups.
      #export LDAP_SYNC_ORGANIZATIONS_GROUPS=
      #
      # LDAP_SYNC_TEAMS : When true, sync a user's LDAP groups as Wekan Teams.
      #export LDAP_SYNC_TEAMS=false
      #
      # LDAP_SYNC_TEAMS_GROUPS : Comma separated allowlist of LDAP group names to
      # sync as Teams. Empty = all of the user's groups.
      #export LDAP_SYNC_TEAMS_GROUPS=
      #---------------------------------------------------------------------
      # Login to LDAP automatically with HTTP header.
      # In below example for siteminder, at right side of = is header name.
      #export HEADER_LOGIN_ID=HEADERUID
      #export HEADER_LOGIN_FIRSTNAME=HEADERFIRSTNAME
      #export HEADER_LOGIN_LASTNAME=HEADERLASTNAME
      #export HEADER_LOGIN_EMAIL=HEADEREMAILADDRESS
      # SECURITY (GHSA-jggc-qvfc-jr6x): comma-separated allowlist of source IPs
      # allowed to use header login. The source IP is the real TCP peer of the
      # connection (your reverse proxy), NOT the spoofable X-Forwarded-For header.
      # REQUIRED when header login is enabled: if empty/unset, header login fails
      # CLOSED and authenticates no one.
      #export HEADER_LOGIN_TRUSTED_IPS=127.0.0.1,10.0.0.2
      # Optional: if WeKan is behind MULTIPLE proxy hops, list the intermediate
      # proxy IPs here. X-Forwarded-For is then honored ONLY when the immediate
      # TCP peer is one of these trusted proxies, and the right-most hop that is
      # not itself a trusted proxy (the real client) is matched against
      # HEADER_LOGIN_TRUSTED_IPS above.
      #export HEADER_LOGIN_TRUSTED_PROXIES=10.0.0.1,10.0.0.2
      #---------------------------------------------------------------------
      # LOGOUT_WITH_TIMER : Enables or not the option logout with timer
      # example : LOGOUT_WITH_TIMER=true
      #export LOGOUT_WITH_TIMER=
      # LOGOUT_IN : The number of days
      # example : LOGOUT_IN=1
      #export LOGOUT_IN=
      #export LOGOUT_ON_HOURS=
      # LOGOUT_ON_MINUTES : The number of minutes
      # example : LOGOUT_ON_MINUTES=55
      #export LOGOUT_ON_MINUTES=
      #---------------------------------------------------------------------
      # PASSWORD_LOGIN_ENABLED : Enable or not the password login form.
      #export PASSWORD_LOGIN_ENABLED=true
      #---------------------------------------------------------------------
      # DEFAULT_AUTHENTICATION_METHOD : default authentication method used when a
      # user does not exist, to create and authenticate. Can be set as ldap.
      # (Set properly in the Admin Panel; changing this does not remove the
      # Password login option.)
      #export DEFAULT_AUTHENTICATION_METHOD=ldap
      #---------------------------------------------------------------------
      #export CAS_ENABLED=true
      #export CAS_BASE_URL=https://cas.example.com/cas
      #export CAS_LOGIN_URL=https://cas.example.com/login
      #export CAS_VALIDATE_URL=https://cas.example.com/cas/p3/serviceValidate
      #---------------------------------------------------------------------
      #export SAML_ENABLED=true
      #export SAML_PROVIDER=
      #export SAML_ENTRYPOINT=
      #export SAML_ISSUER=
      #export SAML_CERT=
      #export SAML_IDPSLO_REDIRECTURL=
      #export SAML_PRIVATE_KEYFILE=
      #export SAML_PUBLIC_CERTFILE=
      #export SAML_IDENTIFIER_FORMAT=
      #export SAML_LOCAL_PROFILE_MATCH_ATTRIBUTE=
      #export SAML_ATTRIBUTES=
      #export SAML_MERGE_EXISTING_USERS=false
      #export SAML_IDP_PROFILE=standard
      #export SAML_WANT_RESPONSE_SIGNED=
      #export SAML_WANT_ASSERTIONS_SIGNED=
      #export SAML_LOGIN_FLOW=
      #---------------------------------------------------------------------
      # Login with Meteor accounts providers, see docs/Features/Login-Page/OAuth-Providers.md
      # and docs/Features/Login-Page/Passwordless.md. Every one of these can be overridden
      # in Admin Panel / People / Login; a value set there wins over the environment
      # variable. Register this callback URL at the provider:
      #   <ROOT_URL>/_oauth/<service>  where service is google, github, facebook,
      #   twitter, meteor-developer, weibo or meetup.
      # ==== Google ==== create the app at https://console.cloud.google.com/apis/credentials
      # callback URL: <ROOT_URL>/_oauth/google
      #export OAUTH_GOOGLE_ENABLED=true
      #export OAUTH_GOOGLE_CLIENT_ID=
      #export OAUTH_GOOGLE_SECRET=
      # OAUTH_GOOGLE_SECRET_FILE : read the secret from a file (Docker secrets) instead
      #export OAUTH_GOOGLE_SECRET_FILE=/run/secrets/oauth_google_secret
      # ==== GitHub ==== create the app at https://github.com/settings/developers
      # callback URL: <ROOT_URL>/_oauth/github
      #export OAUTH_GITHUB_ENABLED=true
      #export OAUTH_GITHUB_CLIENT_ID=
      #export OAUTH_GITHUB_SECRET=
      # OAUTH_GITHUB_SECRET_FILE : read the secret from a file (Docker secrets) instead
      #export OAUTH_GITHUB_SECRET_FILE=/run/secrets/oauth_github_secret
      # ==== Facebook ==== create the app at https://developers.facebook.com/apps/
      # callback URL: <ROOT_URL>/_oauth/facebook
      #export OAUTH_FACEBOOK_ENABLED=true
      #export OAUTH_FACEBOOK_APP_ID=
      #export OAUTH_FACEBOOK_SECRET=
      # OAUTH_FACEBOOK_SECRET_FILE : read the secret from a file (Docker secrets) instead
      #export OAUTH_FACEBOOK_SECRET_FILE=/run/secrets/oauth_facebook_secret
      # ==== Twitter / X ==== create the app at https://developer.x.com/en/portal/dashboard
      # callback URL: <ROOT_URL>/_oauth/twitter
      #export OAUTH_TWITTER_ENABLED=true
      #export OAUTH_TWITTER_CONSUMER_KEY=
      #export OAUTH_TWITTER_SECRET=
      # OAUTH_TWITTER_SECRET_FILE : read the secret from a file (Docker secrets) instead
      #export OAUTH_TWITTER_SECRET_FILE=/run/secrets/oauth_twitter_secret
      # ==== Meteor Developer ==== create the app at https://www.meteor.com/
      # callback URL: <ROOT_URL>/_oauth/meteor-developer
      #export OAUTH_METEOR_DEVELOPER_ENABLED=true
      #export OAUTH_METEOR_DEVELOPER_CLIENT_ID=
      #export OAUTH_METEOR_DEVELOPER_SECRET=
      # OAUTH_METEOR_DEVELOPER_SECRET_FILE : read the secret from a file (Docker secrets) instead
      #export OAUTH_METEOR_DEVELOPER_SECRET_FILE=/run/secrets/oauth_meteor_developer_secret
      # ==== Weibo ==== create the app at https://open.weibo.com/
      # callback URL: <ROOT_URL>/_oauth/weibo
      #export OAUTH_WEIBO_ENABLED=true
      #export OAUTH_WEIBO_CLIENT_ID=
      #export OAUTH_WEIBO_SECRET=
      # OAUTH_WEIBO_SECRET_FILE : read the secret from a file (Docker secrets) instead
      #export OAUTH_WEIBO_SECRET_FILE=/run/secrets/oauth_weibo_secret
      # ==== Meetup ==== create the app at https://www.meetup.com/api/oauth/list/
      # callback URL: <ROOT_URL>/_oauth/meetup
      #export OAUTH_MEETUP_ENABLED=true
      #export OAUTH_MEETUP_CLIENT_ID=
      #export OAUTH_MEETUP_SECRET=
      # OAUTH_MEETUP_SECRET_FILE : read the secret from a file (Docker secrets) instead
      #export OAUTH_MEETUP_SECRET_FILE=/run/secrets/oauth_meetup_secret
      # OAUTH_PROVIDERS_LOGIN_STYLE : redirect or popup, for all providers above. Default: redirect
      #export OAUTH_PROVIDERS_LOGIN_STYLE=redirect
      # OAUTH_PROVIDERS_MERGE_EXISTING_USERS : link a provider login to an existing WeKan
      # account with the same email. Default: false = the login is refused, not merged,
      # like OAUTH2_MERGE_EXISTING_USERS. Enable only if you trust the provider's emails.
      #export OAUTH_PROVIDERS_MERGE_EXISTING_USERS=false
      # OAUTH_PROVIDERS_ALLOWED_EMAIL_DOMAINS : only these email domains may sign in with
      # the providers above, comma separated, like OAUTH2_ALLOWED_EMAIL_DOMAINS. Empty: all.
      #export OAUTH_PROVIDERS_ALLOWED_EMAIL_DOMAINS=example.com
      # PASSWORDLESS_ENABLED : email a one-time sign-in code instead of asking a
      # password. Needs MAIL_URL. Also switchable in Admin Panel / People / Login.
      #export PASSWORDLESS_ENABLED=true
      #---------------------------------------------------------------------
      # Wait spinner to use
      #export WAIT_SPINNER=Bounce
      #---------------------------------------------------------------------
      # https://github.com/wekan/wekan/issues/3585#issuecomment-1021522132
      # Add more Node heap:
      #export NODE_OPTIONS="--max_old_space_size=4096"
      # Add more stack:
      #bash -c "ulimit -s 65500; exec node --stack-size=65500 --trace-deprecation main.js"
      #bash -c "ulimit -s 65500; exec node --stack-size=65500 main.js"
      #-------------------- OPTIONAL SETTINGS END ----------------------
      #bash -c "ulimit -s 65500; exec node --stack-size=65500 --max-old-space-size=8192 main.js"
      if [ -z "${NODE_OPTIONS:-}" ]; then
        _memory_mb=$(awk '/^MemTotal:/{print int($2/1024)}' /proc/meminfo 2>/dev/null || true)
        # macOS and the BSDs have no /proc; hw.memsize (macOS), hw.physmem64 (NetBSD)
        # and hw.physmem (BSD) are bytes. Only a number counts: OpenBSD answers a name
        # it does not have with nothing and exit status 0, so an `||` chain stopped at
        # hw.memsize and $(( / 1048576)) killed the script.
        [ -n "$_memory_mb" ] || for _k in hw.memsize hw.physmem64 hw.physmem; do _b=$(sysctl -n "$_k" 2>/dev/null || true); case "$_b" in ''|*[!0-9]*) continue;; esac; _memory_mb=$((_b/1048576)); break; done
        [ "$_memory_mb" -gt 0 ] 2>/dev/null || _memory_mb=2048
        for _f in /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory/memory.limit_in_bytes; do [ -r "$_f" ] || continue; _b=$(cat "$_f" 2>/dev/null || true); case "$_b" in ''|max|*[!0-9]*) continue;; esac; _m=$((_b/1048576)); [ "$_m" -gt 0 ] && [ "$_m" -lt "$_memory_mb" ] && _memory_mb=$_m; break; done
        _heap_mb=$((_memory_mb*3/5)); [ "$_heap_mb" -gt 4096 ] && _heap_mb=4096
        export NODE_OPTIONS="--max-old-space-size=$_heap_mb"
      fi
      # MONGO_URL_FILE (#5724): a file holding the whole MongoDB URL, password
      # included (Docker / Kubernetes secrets). Read here because Meteor connects
      # with MONGO_URL before any WeKan code runs. MONGO_URL wins when both are set.
      if [ -z "${MONGO_URL:-}" ] && [ -n "${MONGO_URL_FILE:-}" ]; then
        if [ ! -r "$MONGO_URL_FILE" ]; then
          echo "ERROR: MONGO_URL_FILE=$MONGO_URL_FILE cannot be read." >&2
          exit 1
        fi
        MONGO_URL="$(cat "$MONGO_URL_FILE")"
        if [ -z "$MONGO_URL" ]; then
          echo "ERROR: MONGO_URL_FILE=$MONGO_URL_FILE is empty." >&2
          exit 1
        fi
        export MONGO_URL
        echo "Using MONGO_URL from MONGO_URL_FILE"
      fi
      bash -c "ulimit -s 65500; exec node main.js"
      #node main.js
      #---------------------------------------------------------------------
      # & >> ../../wekan.log
      cd ../..
#done
