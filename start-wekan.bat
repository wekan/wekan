@ECHO OFF

REM # If port is 80, must change ROOT_URL to: http://YOUR-WEKAN-SERVER-IPv4-ADDRESS , like http://192.168.0.100
REM # If ROOT_URL is not correct, these do not work: translations, uploading attachments.
SET ROOT_URL=http://localhost

REM # PORT Where WeKan Node.js running:
SET PORT=80


REM # wget -c https://downloads.mongodb.com/compass/mongosh-2.8.3-win32-x64.zip
REM # 7z x mongosh-2.8.3-win32-x64.zip
REM # move mongodb-database-tools-windows-x86_64-100.17.0\bin\*.exe .
REM # wget -c https://fastdl.mongodb.org/tools/db/mongodb-database-tools-windows-x86_64-100.17.0.zip
REM #7z x mongodb-database-tools-windows-x86_64-100.17.0.zip
REM # move mongodb-database-tools-windows-x86_64-100.17.0\bin\mongosh.exe .
REM # ------------------- HOWTO ---------------------
REM # https://wekan.fi/docs/Platforms/Propietary/OS/Windows/Offline/
REM # ------------------- LOCAL MONGODB SETTINGS (RUN SEPARATELY) -------------------
REM # This script starts only Wekan app. Start local mongod with these settings:
REM # mongod --storageEngine wiredTiger --wiredTigerCacheSizeGB 32 ^
REM #   --timeZoneInfo /usr/share/zoneinfo ^
REM #   --setParameter logicalSessionRefreshMillis=900000 ^
REM #   --setParameter localLogicalSessionTimeoutMinutes=45 ^
REM #   --oplogSize 20480 --replSet rs0 --bind_ip 127.0.0.1 --port 27017
REM # ------------------------------------------------------------------------------

REM #-------------------- INITIALIZE REPLICA SET IF NEEDED --------------------
REM # Change Streams require MongoDB to run as a replica set.
REM # This checks if the replica set is already initialized, and if not, initializes it.
REM # MongoDB must already be running at 127.0.0.1:27017.
REM # where mongosh >NUL 2>NUL
REM #IF %ERRORLEVEL% NEQ 0 (
REM #   ECHO mongosh not found. Skipping replica set initialization. Using polling.
REM #   SET USE_CHANGE_STREAMS=false
REM # ) ELSE (

SET USE_CHANGE_STREAMS=false

ECHO Checking MongoDB replica set status...
REM Replica-set init/readiness use db-eval (Node.js + the bundled `mongodb`
REM driver) instead of mongosh, so no mongosh binary is required.
SET "DB_EVAL_JS=%~dp0snap-src\bin\db-eval.mjs"
SET "RS_URL=mongodb://127.0.0.1:27017/?directConnection=true"
SET "NODE_PATH=%~dp0node_modules"
node "%DB_EVAL_JS%" rs-conf-host "%RS_URL%" 2>NUL | find "OK:" >NUL
IF %ERRORLEVEL% NEQ 0 (
   ECHO Initializing replica set rs0...
   node "%DB_EVAL_JS%" rs-initiate "%RS_URL%" "127.0.0.1:27017" >NUL 2>NUL
   timeout /t 3 /nobreak >NUL
)

node "%DB_EVAL_JS%" rs-conf-host "%RS_URL%" 2>NUL | find "OK:" >NUL
IF %ERRORLEVEL% EQU 0 (
   ECHO Replica set rs0 is ready. Using oplog.
   SET USE_CHANGE_STREAMS=true
) ELSE (
   ECHO WARNING: Replica set not ready. Falling back to polling mode.
   SET USE_CHANGE_STREAMS=false
)
REM  #SET USE_CHANGE_STREAMS=true
REM # )
REM #----------------------------------------------------------------------

REM #-------------------- REQUIRED SETTINGS START --------------------

REM #-------------------- USING MONGODB CHANGE STREAMS WITH REPLICA SETS AT CURRENT DATABASE --------------------
REM # If you would not like to use Change Streams and replica set for improving speed, change to use polling:
REM # https://forums.meteor.com/t/meteor-3-5-beta-change-streams-performance-improvements/64461#change-streams-setup-3
REM # https://github.com/meteor/meteor/blob/release-3.5/v3-docs/docs/performance/change-streams-observer-driver.md#choosing-the-reactivity-driver-order
REM # https://github.com/wekan/wekan/issues/6307#issuecomment-4299349231
REM # SET METEOR_REACTIVITY_ORDER=changeStreams,oplog,polling
IF /I "%USE_CHANGE_STREAMS%"=="true" (
   SET METEOR_REACTIVITY_ORDER=changeStreams,oplog,polling
) ELSE (
   SET METEOR_REACTIVITY_ORDER=polling
)
REM # sockjs is the only transport WeKan ships: no bundle carries
REM # uWebSockets.js, and uws is coerced to sockjs at startup.
SET DDP_TRANSPORT=sockjs

REM # Writable path required to exist and be writable for attachments to migrate and work correctly
SET WRITABLE_PATH=..

REM # MongoDB database URL required
SET MONGO_URL=mongodb://127.0.0.1:27017/wekan
REM # MONGO_URL_FILE : a file holding the whole MongoDB URL, password included
REM # (Docker secrets). Comment out MONGO_URL above to use it.
REM # example : SET MONGO_URL_FILE=C:\secrets\mongo_url.txt
REM SET MONGO_URL_FILE=

REM # MONGO_OPLOG_URL: MongoDB oplog connection for real-time reactivity
REM # Required for Change Streams and OpLog tailing to work.
REM # For local MongoDB replica set named 'rs0':
IF /I "%USE_CHANGE_STREAMS%"=="true" (
   SET MONGO_OPLOG_URL=mongodb://127.0.0.1:27017/local?replicaSet=rs0
) ELSE (
   SET MONGO_OPLOG_URL=
)
REM # For production with credentials and remote MongoDB:
REM # SET MONGO_OPLOG_URL=mongodb://127.0.0.1:27017/local?authSource=admin&replicaSet=rsWekan


REM #------------------- REQUIRED SETTINGS END ----------------------

REM #-------------------- OPTIONAL SETTINGS START -------------------
REM # If at public Internet, required different settings:
REM # - For ROOT_URL: https://wekan.fi/docs/Platforms/Webserver/Settings/
REM # - For SSL/TLS, also at above wiki right menu: config for Caddy/Nginx/Apache

REM ------------------------------------------------------------

REM # Debug OIDC OAuth2 etc.
REM SET DEBUG=true

REM ------------------------------------------------------------

REM # ==== AWS S3 FOR FILES ====
REM # Any region. For example:
REM #   us-standard,us-west-1,us-west-2,
REM #   eu-west-1,eu-central-1,
REM #   ap-southeast-1,ap-northeast-1,sa-east-1
REM #
REM SET S3='{"s3":{"key": "xxx", "secret": "xxx", "bucket": "xxx", "region": "eu-west-1"}}'
REM # S3_SECRET_KEY_FILE : a file holding S3_SECRET_KEY, the S3 secret access key (Docker secrets)
REM # example : SET S3_SECRET_KEY_FILE=C:\secrets\s3_secret_key.txt
REM SET S3_SECRET_KEY_FILE=

REM # https://wekan.fi/docs/Features/Email/Troubleshooting-Mail/
REM # In Admin Panel / People / Email, enable "Enable below email settings"
REM # to reveal additional email sending options below the checkbox.
REM SET MAIL_URL=smtps://username:password@email-smtp.eu-west-1.amazonaws.com:587/
REM SET MAIL_FROM="Wekan Boards <info@example.com>"
REM # Currently MAIL_SERVICE is not in use.
REM SET MAIL_SERVICE=Outlook365
REM SET MAIL_SERVICE_USER=firstname.lastname@hotmail.com
REM SET MAIL_SERVICE_PASSWORD=SecretPassword
REM # MAIL_URL_FILE : a file holding the whole MAIL_URL, password included (Docker secrets)
REM # example : SET MAIL_URL_FILE=C:\secrets\mail_url.txt
REM SET MAIL_URL_FILE=

REM # ==== NUMBER OF SEARCH RESULTS PER PAGE BY DEFAULT ====
REM SET RESULTS_PER_PAGE=20

REM # If you disable Wekan API with false, Export Board does not work.
SET WITH_API=true

REM # ==== AFTER OIDC LOGIN, ADD USERS AUTOMATICALLY TO THIS BOARD ID ====
REM # https://github.com/wekan/wekan/pull/5098
REM SET DEFAULT_BOARD_ID=abcd1234


REM # ==== CARD OPENED, SEND WEBHOOK MESSAGE ====
SET CARD_OPENED_WEBHOOK_ENABLED=false

REM # ==== Allow to shrink attached/pasted image ====
REM # https://github.com/wekan/wekan/pull/2544
REM SET MAX_IMAGE_PIXEL=1024
REM SET IMAGE_COMPRESS_RATIO=80

REM # ==== PASSWORD BRUTE FORCE PROTECTION ====
REM #https://atmospherejs.com/lucasantoniassi/accounts-lockout
REM #Defaults below. Uncomment to change. wekan/server/accounts-lockout.js
REM SET ACCOUNTS_LOCKOUT_KNOWN_USERS_FAILURES_BEFORE=3
REM SET ACCOUNTS_LOCKOUT_KNOWN_USERS_PERIOD=60
REM SET ACCOUNTS_LOCKOUT_KNOWN_USERS_FAILURE_WINDOW=15
REM SET ACCOUNTS_LOCKOUT_UNKNOWN_USERS_FAILURES_BERORE=3
REM SET ACCOUNTS_LOCKOUT_UNKNOWN_USERS_LOCKOUT_PERIOD=60
REM SET ACCOUNTS_LOCKOUT_UNKNOWN_USERS_FAILURE_WINDOW=15

REM # ==== ACCOUNT OPTIONS ====
REM SET ACCOUNTS_COMMON_LOGIN_EXPIRATION_IN_DAYS=90

REM # ==== Allow configuration to validate uploaded attachments ====
REM SET ATTACHMENTS_UPLOAD_EXTERNAL_PROGRAM="avscan {file}"
REM SET ATTACHMENTS_UPLOAD_MIME_TYPES="image/*,text/*"
REM SET ATTACHMENTS_UPLOAD_MAX_SIZE=5000000

REM # ==== Allow configuration to validate uploaded avatars ====
REM SET AVATARS_UPLOAD_EXTERNAL_PROGRAM="avscan {file}"
REM SET AVATARS_UPLOAD_MIME_TYPES="image/*"
REM SET AVATARS_UPLOAD_MAX_SIZE=500000
REM # DEFAULT_AVATAR_URL : avatar of users who have not set one, a URL with {username},
REM # {userId}, {emailMd5} or {emailSha256} replaced. Example: http://192.168.1.200/avatars/{username}.png
REM SET DEFAULT_AVATAR_URL=

REM # ==== NOTIFICATION TRAY AFTER READ DAYS BEFORE REMOVE =====
REM # Number of days after a notification is read before we remove it.
REM # Default: 2
REM SET NOTIFICATION_TRAY_AFTER_READ_DAYS_BEFORE_REMOVE=2

REM # ==== BIGEVENTS DUE ETC NOTIFICATIONS =====
REM # https://github.com/wekan/wekan/pull/2541
REM # Introduced a system env var BIGEVENTS_PATTERN default as "NONE",
REM # so any activityType matches the pattern, system will send out
REM # notifications to all board members no matter they are watching
REM # or tracking the board or not. Owner of the wekan server can
REM # disable the feature by setting this variable to "NONE" or
REM # change the pattern to any valid regex. i.e. '|' delimited
REM # activityType names.
REM # a) Example
REM SET BIGEVENTS_PATTERN=due
REM # b) All
REM SET BIGEVENTS_PATTERN=received|start|due|end
REM # c) Disabled
SET BIGEVENTS_PATTERN=NONE

REM # ==== NOTIFY ON ASSIGN =====
REM # Notify the user directly when they are added as a card member or
REM # assignee. Set false to disable.
REM SET NOTIFY_ON_ASSIGN=true

REM # ==== EMAIL DUE DATE NOTIFICATION =====
REM # https://github.com/wekan/wekan/pull/2536
REM # System timelines will be showing any user modification for
REM # dueat startat endat receivedat, also notification to
REM # the watchers and if any card is due, about due or past due.
REM # Notify due days, default is None.
REM # SET NOTIFY_DUE_DAYS_BEFORE_AND_AFTER=2,0
REM # Notify due at hour of day. Default every morning at 8am. Can be 0-23.
REM # If env variable has parsing error, use default. Notification sent to watchers.
REM SET NOTIFY_DUE_AT_HOUR_OF_DAY=8

REM # ==== EMAIL NOTIFICATION TIMEOUT, ms =====
REM # Defaut: 30000 ms = 30s
REM SET EMAIL_NOTIFICATION_TIMEOUT=30000

REM # CORS: Set Access-Control-Allow-Origin header. Example: *
REM SET CORS=*
REM # To enable the Set Access-Control-Allow-Headers header. "Authorization,Content-Type" is required for cross-origin use of the API.
REM SET CORS_ALLOW_HEADERS=Authorization,Content-Type
REM # To enable the Set Access-Control-Expose-Headers header.  This is not needed for typical CORS situations. Example: *
REM SET CORS_EXPOSE_HEADERS=*

REM # Optional: Integration with Matomo https://matomo.org that is installed to your server
REM # The address of the server where Matomo is hosted.
REM # example: - MATOMO_ADDRESS=https://example.com/matomo
REM SET MATOMO_ADDRESS=

REM # ==== METRICS ALLOWED IP ADDRESSES ====
REM # https://wekan.fi/docs/Features/Metrics/
REM SET METRICS_ALLOWED_IP_ADDRESSES=192.168.0.100,192.168.0.200

REM # ==== ADMIN PANEL ALLOWED IP ADDRESSES ====
REM # https://wekan.fi/docs/Features/Admin-Panel/Admin-Panel-Allowed-Addresses/
REM # The IPv4 and IPv6 addresses and CIDR ranges the Admin Panel and the admin
REM # REST API can be used from. Set here, it wins over the Admin Panel list.
REM # any = no restriction, the way back in after a list that locked you out.
REM SET ADMIN_PANEL_ALLOWED_IP_ADDRESSES=192.168.0.0/24,2001:db8::/32

REM # The value of the site ID given in Matomo server for Wekan
REM # example: - MATOMO_SITE_ID=12345
REM SET MATOMO_SITE_ID=

REM # The option do not track which enables users to not be tracked by matomo
REM # example:  - MATOMO_DO_NOT_TRACK=false
REM SET MATOMO_DO_NOT_TRACK=

REM # The option that allows matomo to retrieve the username:
REM # example: MATOMO_WITH_USERNAME=true
REM SET MATOMO_WITH_USERNAME=false

REM # Enable browser policy and allow one trusted URL that can have iframe that has Wekan embedded inside.
REM # Setting this to false is not recommended, it also disables all other browser policy protections
REM # and allows all iframing etc. See wekan/server/policy.js
SET BROWSER_POLICY_ENABLED=true

REM # When browser policy is enabled, HTML code at this Trusted URL can have iframe that embeds Wekan inside.
REM SET TRUSTED_URL=

REM # What to send to Outgoing Webhook, or leave out. Example, that includes all that are default: cardId,listId,oldListId,boardId,comment,user,card,commentId .
REM # example: WEBHOOKS_ATTRIBUTES=cardId,listId,oldListId,boardId,comment,user,card,commentId
REM SET WEBHOOKS_ATTRIBUTES=

REM ------------------------------------------------------------

REM ## ==== AUTOLOGIN WITH OIDC/OAUTH2 ====
REM ## https://wekan.fi/docs/Features/Login-Page/autologin/
REM # SET OIDC_REDIRECTION_ENABLED=true
REM ## OIDC RP-initiated logout endpoint (end_session_endpoint). When set, "Log Out"
REM ## ends the identity provider session and returns the user to Wekan (ROOT_URL)
REM ## via post_logout_redirect_uri, instead of landing on the provider home page
REM ## (which errors for non-admin users). See https://github.com/wekan/wekan/issues/6158
REM ## Keycloak example:
REM # SET OAUTH2_LOGOUT_ENDPOINT=/realms/<keycloak realm>/protocol/openid-connect/logout

REM ------------------------------------------------------------

REM # OAUTH2 ORACLE on premise identity manager OIM
REM SET ORACLE_OIM_ENABLED=true

REM ------------------------------------------------------------

REM ## ==== OAUTH2 AZURE ====
REM ## https://wekan.fi/docs/Features/Login-Page/Azure/
REM ## 1) Register the application with Azure. Make sure you capture
REM ##    the application ID as well as generate a secret key.
REM ## 2) Configure the environment variables. This differs slightly
REM ##     by installation type, but make sure you have the following:
REM SET OAUTH2_ENABLED=true
REM ## Optional OAuth2 CA Cert, see https://github.com/wekan/wekan/issues/3299
REM # SET OAUTH2_CA_CERT=ABCD1234
REM ## Use OAuth2 ADFS additional changes. Also needs OAUTH2_ENABLED=true setting.
REM # SET OAUTH2_ADFS_ENABLED=false
REM ## Azure AD B2C. https://github.com/wekan/wekan/issues/5242
REM # SET OAUTH2_B2C_ENABLED=false
REM ## SECURITY (GHSA-mp7g-hj5q-gxhq): Link an OIDC login to a pre-existing
REM ## Wekan account with the same email. OFF by default; when false an OIDC
REM ## login whose email already exists is rejected instead of merged,
REM ## preventing account takeover via spoofed email claims. Only enable if you
REM ## fully trust your OIDC provider's email claims, and even then the provider
REM ## must send email_verified=true for the merge to happen.
REM # SET OAUTH2_MERGE_EXISTING_USERS=false
REM ## OAuth2 login style: redirect (default) or popup.
REM SET OAUTH2_LOGIN_STYLE=redirect
REM ## Application GUID captured during app registration:
REM SET OAUTH2_CLIENT_ID=xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxx
REM ## Secret key generated during app registration:
REM SET OAUTH2_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
REM # OAUTH2_SECRET_FILE : Secret key file for OAuth2 (Docker secrets)
REM # example : SET OAUTH2_SECRET_FILE=/run/secrets/oauth2_secret
REM SET OAUTH2_SECRET_FILE=
REM SET OAUTH2_SERVER_URL=https://login.microsoftonline.com/
REM SET OAUTH2_AUTH_ENDPOINT=/oauth2/v2.0/authorize
REM SET OAUTH2_USERINFO_ENDPOINT=https://graph.microsoft.com/oidc/userinfo
REM SET OAUTH2_TOKEN_ENDPOINT=/oauth2/v2.0/token
REM ## The claim name you want to map to the unique ID field:
REM SET OAUTH2_ID_MAP=email
REM ## The claim name you want to map to the username field:
REM SET OAUTH2_USERNAME_MAP=email
REM ## The claim name you want to map to the full name field:
REM SET OAUTH2_FULLNAME_MAP=name
REM ## The claim name you want to map to the email field:
REM SET OAUTH2_EMAIL_MAP=email

REM ------------------------------------------------------------

REM ## ==== OAUTH2 Nextcloud ====
REM ## 1) Register the application with Nextcloud: https://your.nextcloud/index.php/settings/admin/security
REM ##    Make sure you capture the application ID as well as generate a secret key.
REM ##    Use https://your.wekan/_oauth/oidc for the redirect URI.
REM ## 2) Configure the environment variables. This differs slightly
REM ##     by installation type, but make sure you have the following:
REM SET OAUTH2_ENABLED=true
REM ## OAuth2 login style: redirect (default) or popup.
REM SET OAUTH2_LOGIN_STYLE=redirect
REM ## Application GUID captured during app registration:
REM SET OAUTH2_CLIENT_ID=xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxx
REM ## Secret key generated during app registration:
REM SET OAUTH2_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
REM SET OAUTH2_SERVER_URL=https://your-nextcloud.tld
REM SET OAUTH2_AUTH_ENDPOINT=/index.php/apps/oauth2/authorize
REM SET OAUTH2_USERINFO_ENDPOINT=/ocs/v2.php/cloud/user?format=json
REM SET OAUTH2_TOKEN_ENDPOINT=/index.php/apps/oauth2/api/v1/token
REM ## The claim name you want to map to the unique ID field:
REM SET OAUTH2_ID_MAP=id
REM ## The claim name you want to map to the username field:
REM SET OAUTH2_USERNAME_MAP=id
REM ## The claim name you want to map to the full name field:
REM SET OAUTH2_FULLNAME_MAP=display-name
REM ## The claim name you want to map to the email field:
REM SET OAUTH2_EMAIL_MAP=email

REM ------------------------------------------------------------

REM ## ==== OAUTH2 KEYCLOAK ====
REM ## https://wekan.fi/docs/Features/Login-Page/Keycloak/  <== MAPPING INFO, REQUIRED
REM SET OAUTH2_ENABLED=true
REM ## OAuth2 login style: redirect (default) or popup.
REM SET OAUTH2_LOGIN_STYLE=redirect
REM SET OAUTH2_CLIENT_ID=<Keycloak create Client ID>
REM SET OAUTH2_SERVER_URL=<Keycloak server url - https://keycloak.example.com>
REM SET OAUTH2_AUTH_ENDPOINT=/realms/<keycloak realm>/protocol/openid-connect/auth
REM SET OAUTH2_USERINFO_ENDPOINT=/realms/<keycloak realm>/protocol/openid-connect/userinfo
REM SET OAUTH2_TOKEN_ENDPOINT=/realms/<keycloak realm>/protocol/openid-connect/token
REM SET OAUTH2_SECRET=<keycloak client secret>
REM SET OAUTH2_ID_MAP=sub
REM SET OAUTH2_USERNAME_MAP=preferred_username
REM SET OAUTH2_EMAIL_MAP=email
REM SET OAUTH2_FULLNAME_MAP=name

REM ------------------------------------------------------------

REM ## ==== OAUTH2 DOORKEEPER ====
REM ## https://github.com/wekan/wekan/issues/1874
REM ## https://wekan.fi/docs/Features/Login-Page/OAuth2/
REM ## Enable the OAuth2 connection
REM SET OAUTH2_ENABLED=true
REM ## OAuth2 docs: https://wekan.fi/docs/Features/Login-Page/OAuth2/
REM ## OAuth2 login style: redirect (default) or popup.
REM SET OAUTH2_LOGIN_STYLE=redirect
REM ## OAuth2 Client ID.
REM SET OAUTH2_CLIENT_ID=abcde12345
REM ## OAuth2 Secret.
REM SET OAUTH2_SECRET=54321abcde
REM ## OAuth2 Server URL.
REM SET OAUTH2_SERVER_URL=https://chat.example.com
REM ## OAuth2 Authorization Endpoint.
REM SET OAUTH2_AUTH_ENDPOINT=/oauth/authorize
REM ## OAuth2 Userinfo Endpoint.
REM SET OAUTH2_USERINFO_ENDPOINT=/oauth/userinfo
REM ## OAuth2 Token Endpoint.
REM SET OAUTH2_TOKEN_ENDPOINT=/oauth/token
REM ## OAUTH2 ID Token Whitelist Fields.
REM SET OAUTH2_ID_TOKEN_WHITELIST_FIELDS=""
REM ## OAUTH2 Request Permissions.
REM SET OAUTH2_REQUEST_PERMISSIONS=openid profile email
REM ## OAuth2 ID Mapping
REM # SET OAUTH2_ID_MAP=
REM ## OAuth2 Username Mapping
REM # SET OAUTH2_USERNAME_MAP=
REM ## OAuth2 Fullname Mapping
REM # SET OAUTH2_FULLNAME_MAP=
REM ## OAuth2 Email Mapping
REM # SET OAUTH2_EMAIL_MAP=

REM ------------------------------------------------------------

REM # Enable the OAuth2 connection
REM # OAuth2 docs: https://wekan.fi/docs/Features/Login-Page/OAuth2/
REM # example: OAUTH2_ENABLED=true
REM SET OAUTH2_ENABLED=false

REM # Optional OAuth2 CA Cert, see https://github.com/wekan/wekan/issues/3299
REM SET OAUTH2_CA_CERT=ABCD1234

REM # Use OAuth2 ADFS additional changes. Also needs OAUTH2_ENABLED=true setting.
REM SET OAUTH2_ADFS_ENABLED=false

REM # Use OAuth2 Azure AD B2C. Also requires OAUTH2_ENABLED=true setting . https://github.com/wekan/wekan/issues/5242
REM SET OAUTH2_B2C_ENABLED=false

REM # SECURITY (GHSA-mp7g-hj5q-gxhq): Link an OIDC login to a pre-existing Wekan
REM # account with the same email. OFF by default; when false an OIDC login whose
REM # email already exists is rejected instead of merged, preventing account
REM # takeover via spoofed email claims. Only enable if you fully trust your OIDC
REM # provider's email claims, and even then the provider must send
REM # email_verified=true for the merge to happen.
REM SET OAUTH2_MERGE_EXISTING_USERS=false

REM # When false, OAuth2/OIDC login is refused for users that do not already
REM # have a Wekan account (matched by verified email).
REM SET OAUTH2_AUTO_REGISTRATION=true

REM # Comma/space separated OAuth2/OIDC group names whose members become Wekan
REM # admins. Empty = off.
REM SET OAUTH2_ADMIN_GROUPS=

REM # OAuth2 Client ID, for example from Rocket.Chat. Example: abcde12345
REM # example: OAUTH2_CLIENT_ID=abcde12345
REM SET OAUTH2_CLIENT_ID=

REM # OAuth2 Secret, for example from Rocket.Chat: Example: 54321abcde
REM # example: OAUTH2_SECRET=54321abcde
REM SET OAUTH2_SECRET=

REM # OAuth2 Server URL, for example Rocket.Chat. Example: https://chat.example.com
REM # example: OAUTH2_SERVER_URL=https://chat.example.com
REM SET OAUTH2_SERVER_URL=

REM # OAuth2 Authorization Endpoint. Example: /oauth/authorize
REM # example: OAUTH2_AUTH_ENDPOINT=/oauth/authorize
REM SET OAUTH2_AUTH_ENDPOINT=

REM # OAuth2 Userinfo Endpoint. Example: /oauth/userinfo
REM # example: OAUTH2_USERINFO_ENDPOINT=/oauth/userinfo
REM SET OAUTH2_USERINFO_ENDPOINT=

REM # OAuth2 Token Endpoint. Example: /oauth/token
REM # example: OAUTH2_TOKEN_ENDPOINT=/oauth/token
REM SET OAUTH2_TOKEN_ENDPOINT=


REM # OAUTH2 ID Token Whitelist Fields.
REM SET OAUTH2_ID_TOKEN_WHITELIST_FIELDS=[]

REM # OAUTH2 Request Permissions.
REM SET OAUTH2_REQUEST_PERMISSIONS=openid profile email

REM # OAuth2 ID Mapping
REM SET OAUTH2_ID_MAP=

REM # OAuth2 Username Mapping
REM SET OAUTH2_USERNAME_MAP=

REM # OAuth2 Fullname Mapping
REM SET OAUTH2_FULLNAME_MAP=

REM # OAuth2 Email Mapping
REM SET OAUTH2_EMAIL_MAP=

REM ------------------------------------------------------------

REM ## ==== LDAP: UNCOMMENT ALL TO ENABLE LDAP ====
REM ## https://wekan.fi/docs/Features/Login-Page/LDAP/
REM ## Note: Do not add single quotes '' to variables. Having spaces still works without quotes where required.

REM # The default authentication method used if a user does not exist to create and authenticate. Can be set as ldap.
REM # (this is set properly in the Admin Panel, changing this item does not remove Password login option)
REM SET DEFAULT_AUTHENTICATION_METHOD=ldap

REM # LDAP_ENABLE : Enable or not the connection by the LDAP
REM SET LDAP_ENABLE=true

REM # LDAP_PORT : The port of the LDAP server
REM SET LDAP_PORT=389

REM # LDAP_HOST : The host server for the LDAP server
REM SET LDAP_HOST=localhost

REM #-----------------------------------------------------------------
REM # ==== LDAP AD Simple Auth ====
REM # Set to true, if you want to connect with Active Directory by Simple Authentication.
REM # When using AD Simple Auth, LDAP_BASEDN is not needed.
REM SET LDAP_AD_SIMPLE_AUTH=true

REM #-----------------------------------------------------------------
REM # === LDAP User Authentication ===
REM #
REM # a) Option to login to the LDAP server with the user's own username and password, instead of
REM #    an administrator key. Default: false (use administrator key).
REM #
REM # b) When using AD Simple Auth, set to true, when login user is used for binding,
REM #    and LDAP_BASEDN is not needed.
REM #
REM # Example:
REM SET LDAP_USER_AUTHENTICATION=true

REM # Which field is used to find the user for the user authentication. Default: uid.
REM SET LDAP_USER_AUTHENTICATION_FIELD=uid

REM # === LDAP Default Domain ===
REM #
REM # a) In case AD SimpleAuth is configured, the default domain is appended to the given
REM #    loginname for creating the correct username for the bind request to AD.
REM #
REM # b) The default domain of the ldap it is used to create email if the field is not map
REM #     correctly with the LDAP_SYNC_USER_DATA_FIELDMAP
REM #
REM # Example :
REM SET LDAP_DEFAULT_DOMAIN=mydomain.com

REM #-----------------------------------------------------------------
REM # ==== LDAP BASEDN Auth ====
REM # LDAP_BASEDN : The base DN for the LDAP Tree
REM # example : LDAP_BASEDN=ou=user,dc=example,dc=org
REM SET LDAP_BASEDN=

REM #-----------------------------------------------------------------
REM # LDAP_LOGIN_FALLBACK : Fallback on the default authentication method
REM # example : LDAP_LOGIN_FALLBACK=true
REM SET LDAP_LOGIN_FALLBACK=false

REM # LDAP_RECONNECT : Reconnect to the server if the connection is lost
REM # example : LDAP_RECONNECT=false
REM SET LDAP_RECONNECT=true

REM # LDAP_TIMEOUT : Overall timeout, in milliseconds
REM # example : LDAP_TIMEOUT=12345
REM SET LDAP_TIMEOUT=10000

REM # LDAP_IDLE_TIMEOUT : Specifies the timeout for idle LDAP connections in milliseconds
REM # example : LDAP_IDLE_TIMEOUT=12345
REM SET LDAP_IDLE_TIMEOUT=10000

REM # LDAP_CONNECT_TIMEOUT : Connection timeout, in milliseconds
REM # example : LDAP_CONNECT_TIMEOUT=12345
REM SET LDAP_CONNECT_TIMEOUT=10000

REM # LDAP_AUTHENTIFICATION : If the LDAP needs a user account to search
REM # example : LDAP_AUTHENTIFICATION=true
REM SET LDAP_AUTHENTIFICATION=false

REM # LDAP_AUTHENTIFICATION_USERDN : The search user DN
REM # example: LDAP_AUTHENTIFICATION_USERDN=cn=admin,dc=example,dc=org
REM SET LDAP_AUTHENTIFICATION_USERDN=

REM # The search user DN - You need quotes when you have spaces in parameters
REM # 2 examples:
REM SET LDAP_AUTHENTIFICATION_USERDN="CN=ldap admin,CN=users,DC=domainmatter,DC=lan"
REM SET LDAP_AUTHENTIFICATION_USERDN="CN=wekan_adm,OU=serviceaccounts,OU=admin,OU=prod,DC=mydomain,DC=com"

REM # LDAP_AUTHENTIFICATION_PASSWORD : The password for the search user
REM # example : AUTHENTIFICATION_PASSWORD=admin
REM SET LDAP_AUTHENTIFICATION_PASSWORD=
REM # LDAP_AUTHENTIFICATION_PASSWORD_FILE : The password file for the search user (Docker secrets)
REM # example : SET LDAP_AUTHENTIFICATION_PASSWORD_FILE=/run/secrets/ldap_auth_password
REM SET LDAP_AUTHENTIFICATION_PASSWORD_FILE=

REM # LDAP_LOG_ENABLED : Enable logs for the module
REM # example : LDAP_LOG_ENABLED=true
REM SET LDAP_LOG_ENABLED=false

REM # LDAP_BACKGROUND_SYNC : If the sync of the users should be done in the background
REM # example : LDAP_BACKGROUND_SYNC=true
REM SET LDAP_BACKGROUND_SYNC=false

REM # LDAP_BACKGROUND_SYNC_INTERVAL : At which interval does the background task sync in milliseconds
REM # The format must be as specified in:
REM # https://bunkat.github.io/later/parsers.html#text
REM SET LDAP_BACKGROUND_SYNC_INTERVAL=every 1 hours
REM # At which interval does the background task sync in milliseconds.
REM # Leave this unset, so it uses default, and does not crash.
REM # https://github.com/wekan/wekan/issues/2354#issuecomment-515305722
SET LDAP_BACKGROUND_SYNC_INTERVAL=''

REM # LDAP_BACKGROUND_SYNC_KEEP_EXISTANT_USERS_UPDATED :
REM # example : LDAP_BACKGROUND_SYNC_KEEP_EXISTANT_USERS_UPDATED=true
REM SET LDAP_BACKGROUND_SYNC_KEEP_EXISTANT_USERS_UPDATED=false

REM # LDAP_BACKGROUND_SYNC_IMPORT_NEW_USERS :
REM # example : LDAP_BACKGROUND_SYNC_IMPORT_NEW_USERS=true
REM SET LDAP_BACKGROUND_SYNC_IMPORT_NEW_USERS=false

REM # LDAP_BACKGROUND_SYNC_DISABLE_NONEXISTANT_USERS : When true, the LDAP
REM # background sync disables users no longer present in LDAP (and re-enables
REM # them when they reappear).
REM SET LDAP_BACKGROUND_SYNC_DISABLE_NONEXISTANT_USERS=false

REM # LDAP_ENCRYPTION : If using LDAPS
REM # example : LDAP_ENCRYPTION=ssl
REM SET LDAP_ENCRYPTION=false

REM # LDAP_CA_CERT : The certification for the LDAPS server. Certificate needs to be included in this docker-compose.yml file.
REM # example : LDAP_CA_CERT=-----BEGIN CERTIFICATE-----MIIE+zCCA+OgAwIBAgIkAhwR/6TVLmdRY6hHxvUFWc0+Enmu/Hu6cj+G2FIdAgIC...-----END CERTIFICATE-----
REM SET LDAP_CA_CERT=

REM # LDAP_REJECT_UNAUTHORIZED : Reject Unauthorized Certificate
REM # example : LDAP_REJECT_UNAUTHORIZED=true
REM SET LDAP_REJECT_UNAUTHORIZED=false

REM # LDAP_USER_SEARCH_FILTER : Optional extra LDAP filters. Don't forget the outmost enclosing parentheses if needed
REM # example : LDAP_USER_SEARCH_FILTER=
REM SET LDAP_USER_SEARCH_FILTER=

REM # LDAP_USER_SEARCH_SCOPE : base (search only in the provided DN), one (search only in the provided DN and one level deep), or sub (search the whole subtree)
REM # example : LDAP_USER_SEARCH_SCOPE=one
REM SET LDAP_USER_SEARCH_SCOPE=

REM # LDAP_USER_SEARCH_FIELD : Which field is used to find the user
REM # example : LDAP_USER_SEARCH_FIELD=uid
REM SET LDAP_USER_SEARCH_FIELD=

REM # LDAP_SEARCH_PAGE_SIZE : Used for pagination (0=unlimited)
REM # example : LDAP_SEARCH_PAGE_SIZE=12345
REM SET LDAP_SEARCH_PAGE_SIZE=0

REM # LDAP_SEARCH_SIZE_LIMIT : The limit number of entries (0=unlimited)
REM #33 example : LDAP_SEARCH_SIZE_LIMIT=12345
REM SET LDAP_SEARCH_SIZE_LIMIT=0

REM # LDAP_GROUP_FILTER_ENABLE : Enable the login restriction group filter.
REM # When true, only members of LDAP_GROUP_FILTER_GROUP_NAME are allowed to log in.
REM # NOTE: This flag ONLY controls the login restriction. Admin status sync
REM # (LDAP_SYNC_ADMIN_STATUS / LDAP_SYNC_ADMIN_GROUPS) and group->role sync
REM # (LDAP_SYNC_GROUP_ROLES) query LDAP groups independently and do NOT require
REM # this flag to be true. The group filter metadata below
REM # (LDAP_GROUP_FILTER_OBJECTCLASS, LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE,
REM # LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT, LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE)
REM # must still be configured for any group search to work.
REM # example : LDAP_GROUP_FILTER_ENABLE=true
REM SET LDAP_GROUP_FILTER_ENABLE=false

REM # LDAP_GROUP_FILTER_OBJECTCLASS : The object class for filtering
REM # example : LDAP_GROUP_FILTER_OBJECTCLASS=group
REM SET LDAP_GROUP_FILTER_OBJECTCLASS=

REM # LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE :
REM # example :
REM SET LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE=

REM # LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE :
REM # example :
REM SET LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE=

REM # LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT :
REM # example :
REM SET LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT=

REM # LDAP_GROUP_FILTER_NESTED : Active Directory nested groups (#6744). When true, a user who is a member of
REM # LDAP_GROUP_FILTER_GROUP_NAME through another group (team group -> access
REM # group) is a member too: the group searches use AD's
REM # LDAP_MATCHING_RULE_IN_CHAIN (1.2.840.113556.1.4.1941). Needs a DN-valued
REM # member attribute (member, with LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT=dn).
REM # Also applies to admin status, group->role and org/team sync. Default: false.
REM # example : LDAP_GROUP_FILTER_NESTED=true
REM SET LDAP_GROUP_FILTER_NESTED=false

REM # LDAP_MIGRATION_ALLOW_PASSWORD_LOGIN : Let users moved from local password login to LDAP still log in with their old local password (true). Default: false
REM SET LDAP_MIGRATION_ALLOW_PASSWORD_LOGIN=

REM # LDAP_USER_ATTRIBUTES : Comma separated LDAP attributes to read for a user. Empty: all attributes. Example: uid,cn,mail
REM SET LDAP_USER_ATTRIBUTES=

REM # LDAP_GROUP_BASEDN : Where the LDAP groups are, when they are not under LDAP_BASEDN. Empty: LDAP_BASEDN. Example: ou=groups,dc=example,dc=org
REM SET LDAP_GROUP_BASEDN=

REM # OAUTH2_AVATAR_MAP : The OIDC user info claim that holds the avatar URL. Default: picture
REM SET OAUTH2_AVATAR_MAP=

REM # OAUTH2_ALLOWED_EMAIL_DOMAINS : Comma separated e-mail domains allowed to log in with OAuth2/OIDC. Empty: every domain. Example: example.com,example.org
REM SET OAUTH2_ALLOWED_EMAIL_DOMAINS=
REM # OAUTH2_DEFAULT_ORGANIZATION : an existing organization (short name, display name or id) that every account created by an OAuth2/OIDC login joins.
REM SET OAUTH2_DEFAULT_ORGANIZATION=

REM # PROPAGATE_OIDC_DATA : Update groups, admin status, e-mail, full name and username from the OIDC provider at every login (true). Default: false
REM SET PROPAGATE_OIDC_DATA=

REM # OAUTH2_SECRET_JWT_KEY_PATH : Sign in with Apple: path to the private key (.p8) that signs the client secret JWT. Empty: OAUTH2_SECRET is used
REM SET OAUTH2_SECRET_JWT_KEY_PATH=

REM # OAUTH2_SECRET_JWT_ISSUER : Sign in with Apple: the Team ID, issuer of the client secret JWT
REM SET OAUTH2_SECRET_JWT_ISSUER=

REM # OAUTH2_SECRET_JWT_KEY_ID : Sign in with Apple: the Key ID of the private key
REM SET OAUTH2_SECRET_JWT_KEY_ID=

REM # OAUTH2_SECRET_JWT_AUDIENCE : Audience of the client secret JWT. Default: https://appleid.apple.com
REM SET OAUTH2_SECRET_JWT_AUDIENCE=

REM # OAUTH2_SECRET_JWT_SUBJECT : Subject of the client secret JWT. Default: OAUTH2_CLIENT_ID
REM SET OAUTH2_SECRET_JWT_SUBJECT=

REM # OAUTH2_SECRET_JWT_EXPIRES_IN : Lifetime of the client secret JWT in seconds. Default: 300
REM SET OAUTH2_SECRET_JWT_EXPIRES_IN=

REM # CAS_MERGE_EXISTING_USERS : Let a CAS login take over an existing local account with the same username (true). Default: false
REM SET CAS_MERGE_EXISTING_USERS=

REM # LDAP_GROUP_FILTER_GROUP_NAME :
REM # example :
REM SET LDAP_GROUP_FILTER_GROUP_NAME=

REM # LDAP_UNIQUE_IDENTIFIER_FIELD : This field is sometimes class GUID (Globally Unique Identifier)
REM # example : LDAP_UNIQUE_IDENTIFIER_FIELD=guid
REM SET LDAP_UNIQUE_IDENTIFIER_FIELD=

REM # LDAP_UTF8_NAMES_SLUGIFY : Convert the username to utf8
REM # example : LDAP_UTF8_NAMES_SLUGIFY=false
REM SET LDAP_UTF8_NAMES_SLUGIFY=true

REM # LDAP_USERNAME_FIELD : Which field contains the ldap username
REM # example : LDAP_USERNAME_FIELD=username
REM SET LDAP_USERNAME_FIELD=

REM # LDAP_FULLNAME_FIELD : Which field contains the ldap fullname
REM # example : LDAP_FULLNAME_FIELD=fullname
REM SET LDAP_FULLNAME_FIELD=

REM # LDAP_MERGE_EXISTING_USERS :
REM # example : LDAP_MERGE_EXISTING_USERS=true
REM SET LDAP_MERGE_EXISTING_USERS=false

REM # LDAP_EMAIL_MATCH_ENABLE : allow existing account matching by e-mail address when username does not match
REM # example: LDAP_EMAIL_MATCH_ENABLE=true
REM SET LDAP_EMAIL_MATCH_ENABLE=false

REM # LDAP_EMAIL_MATCH_REQUIRE : require existing account matching by e-mail address when username does match
REM # example: LDAP_EMAIL_MATCH_REQUIRE=true
REM SET LDAP_EMAIL_MATCH_REQUIRE=false

REM # LDAP_EMAIL_MATCH_VERIFIED : require existing account email address to be verified for matching
REM # example: LDAP_EMAIL_MATCH_VERIFIED=true
REM SET LDAP_EMAIL_MATCH_VERIFIED=false

REM # LDAP_EMAIL_FIELD : which field contains the LDAP e-mail address
REM # example: LDAP_EMAIL_FIELD=mail
REM SET LDAP_EMAIL_FIELD=

REM # LDAP_SYNC_USER_DATA :
REM # example : LDAP_SYNC_USER_DATA=true
REM SET LDAP_SYNC_USER_DATA=false

REM # LDAP_SYNC_USER_DATA_FIELDMAP :
REM # example : LDAP_SYNC_USER_DATA_FIELDMAP={"cn":"name", "mail":"email"}
REM SET LDAP_SYNC_USER_DATA_FIELDMAP=

REM # The default domain of the ldap it is used to create email if the field is not map correctly
REM # with the LDAP_SYNC_USER_DATA_FIELDMAP is defined in setting LDAP_DEFAULT_DOMAIN above.

REM # LDAP_SYNC_GROUP_ROLES :
REM # example :
REM # SET LDAP_SYNC_GROUP_ROLES=

REM # Enable/Disable syncing of admin status based on ldap groups:
REM # NOTE: Admin status sync and group->role sync (LDAP_SYNC_GROUP_ROLES) query
REM # LDAP groups on their own. They no longer require LDAP_GROUP_FILTER_ENABLE=true,
REM # which only controls the login restriction filter. The group filter metadata
REM # (LDAP_GROUP_FILTER_OBJECTCLASS, LDAP_GROUP_FILTER_GROUP_MEMBER_ATTRIBUTE,
REM # LDAP_GROUP_FILTER_GROUP_MEMBER_FORMAT, LDAP_GROUP_FILTER_GROUP_ID_ATTRIBUTE)
REM # must still be configured for the group search to work.
REM SET LDAP_SYNC_ADMIN_STATUS=true

REM # Comma separated list of admin group names to sync.
REM SET LDAP_SYNC_ADMIN_GROUPS=group1,group2

REM # LDAP_SYNC_ORGANIZATIONS : When true, sync a user's LDAP groups as Wekan Organizations.
REM SET LDAP_SYNC_ORGANIZATIONS=false

REM # LDAP_SYNC_ORGANIZATIONS_GROUPS : Comma separated allowlist of LDAP group
REM # names to sync as Organizations. Empty = all of the user's groups.
REM SET LDAP_SYNC_ORGANIZATIONS_GROUPS=

REM # LDAP_SYNC_TEAMS : When true, sync a user's LDAP groups as Wekan Teams.
REM SET LDAP_SYNC_TEAMS=false

REM # LDAP_SYNC_TEAMS_GROUPS : Comma separated allowlist of LDAP group names to
REM # sync as Teams. Empty = all of the user's groups.
REM SET LDAP_SYNC_TEAMS_GROUPS=

REM ------------------------------------------------

REM # Enable/Disable password login form.
REM SET PASSWORD_LOGIN_ENABLED=true

REM ------------------------------------------------

REM # Login to LDAP automatically with HTTP header.
REM # In below example for siteminder, at right side of = is header name.
REM SET HEADER_LOGIN_ID=HEADERUID
REM SET HEADER_LOGIN_FIRSTNAME=HEADERFIRSTNAME
REM SET HEADER_LOGIN_LASTNAME=HEADERLASTNAME
REM SET HEADER_LOGIN_EMAIL=HEADEREMAILADDRESS
REM # SECURITY (GHSA-jggc-qvfc-jr6x): comma-separated allowlist of source IPs allowed
REM # to use header login. The source IP is the real TCP peer (your reverse proxy),
REM # NOT the spoofable X-Forwarded-For header. REQUIRED when header login is enabled:
REM # if empty/unset, header login fails CLOSED and authenticates no one.
REM SET HEADER_LOGIN_TRUSTED_IPS=127.0.0.1,10.0.0.2
REM # Optional: if behind MULTIPLE proxy hops, list the intermediate proxy IPs here.
REM # X-Forwarded-For is honored ONLY when the immediate TCP peer is a trusted proxy,
REM # and the right-most non-proxy hop (the real client) is matched against TRUSTED_IPS.
REM SET HEADER_LOGIN_TRUSTED_PROXIES=10.0.0.1,10.0.0.2

REM ------------------------------------------------

REM # #5758: Windows single sign-on (Kerberos / NTLM). Needs node-expose-sspi
REM # installed in the bundle: cd bundle\programs\server  then
REM # npm install node-expose-sspi@0.1.60 . See docs/Features/Login-Page/WindowsSSO.md
REM SET WINDOWS_SSO_ENABLED=true
REM # REQUIRED: the domains allowed to sign in, comma separated. Empty = nobody.
REM SET WINDOWS_SSO_DOMAINS=CONTOSO
REM # Read name and e-mail from Active Directory:
REM SET WINDOWS_SSO_ACTIVE_DIRECTORY=true
REM # Sign in to an existing WeKan account with the same username or e-mail:
REM SET WINDOWS_SSO_MERGE_EXISTING_USERS=false

REM ------------------------------------------------

REM # LOGOUT_WITH_TIMER : Enables or not the option logout with timer
REM # example : LOGOUT_WITH_TIMER=true
REM SET LOGOUT_WITH_TIMER=

REM # LOGOUT_IN : The number of days
REM # example : LOGOUT_IN=1
REM SET LOGOUT_IN=

REM # LOGOUT_ON_HOURS : The number of hours
REM # example : LOGOUT_ON_HOURS=9
REM SET LOGOUT_ON_HOURS=

REM # LOGOUT_ON_MINUTES : The number of minutes
REM # example : LOGOUT_ON_MINUTES=55
REM SET LOGOUT_ON_MINUTES=
REM # USERS_DISABLE_INACTIVE_AFTER_DAYS : once a night, disable accounts unused
REM # for this many days. Admins never. Unset or 0 = off. Admin Panel / People /
REM # Login can set it too, and its value there wins.
REM SET USERS_DISABLE_INACTIVE_AFTER_DAYS=180
REM # LOGOUT_IDLE_MINUTES : Sign a browser session out after this many minutes without a key press, click,
REM # touch or scroll. Empty or 0 = off (default). REST API tokens are not affected.
REM SET LOGOUT_IDLE_MINUTES=30
REM # REQUIRE_2FA : Compulsory two-factor authentication for accounts that sign in with a WeKan password:
REM # off (default), admins or all. They must set it up right after signing in.
REM SET REQUIRE_2FA=admins
REM # PASSWORD_MIN_LENGTH : Minimum password length, in characters. Default 8. A sign-in with a shorter
REM # password is listed in Admin Panel / Problems / Password length; nothing is refused unless enforced:
REM SET PASSWORD_MIN_LENGTH=12
REM # PASSWORD_MIN_LENGTH_ENFORCE : true = refuse a shorter new password, and make an account that
REM # signs in with a shorter one change it; the change signs every session out. Off by default.
REM SET PASSWORD_MIN_LENGTH_ENFORCE=true
REM # PASSWORD_CHECK_PWNED : true = refuse a new password found in a known data breach. Off by default.
REM # Only 5 hex digits of its SHA-1 are sent to api.pwnedpasswords.com.
REM SET PASSWORD_CHECK_PWNED=true
REM # HSTS_MAX_AGE : Strict-Transport-Security max-age in seconds, sent only when ROOT_URL is https.
REM # Default 15552000 (180 days). 0 = do not send it.
REM SET HSTS_MAX_AGE=31536000
REM # HSTS_INCLUDE_SUBDOMAINS : true = HSTS covers every subdomain too. Only when ALL of them have HTTPS.
REM SET HSTS_INCLUDE_SUBDOMAINS=false
REM # HSTS_PRELOAD : true = add the preload token (needs includeSubDomains and max-age >= 31536000).
REM SET HSTS_PRELOAD=false
REM # Keep Admin Panel filesystem backups this many days (newest always kept).
REM # Unset or 0 = all. Admin Panel / Attachments / Backup can set it too.
REM SET BACKUP_KEEP_DAYS=7
REM # ACCOUNTS_COOKIE_REFRESH_RATE_LIMIT: Login-cookie refreshes allowed per 10 seconds from one address (Meteor default 30); raise it behind a reverse proxy that is not trusted for the client address. Admin Panel / People / Login overrides it; applies from the next start.
REM SET ACCOUNTS_COOKIE_REFRESH_RATE_LIMIT=100
REM # INBOUND_IMAP_POLL_SECONDS: Email to card: how often IMAP mailboxes are read, in seconds (default 60, at least 15).
REM SET INBOUND_IMAP_POLL_SECONDS=60
REM # INBOUND_EMAIL_PER_ADDRESS_PER_HOUR: Email to card: cards one sender address can make per hour (default 60).
REM SET INBOUND_EMAIL_PER_ADDRESS_PER_HOUR=60
REM # INBOUND_EMAIL_WEBHOOK_SECRET: Email to card: the secret the mail provider must send with each webhook POST, if not set in Admin Panel / People / Notification Settings / Email to card.
REM SET INBOUND_EMAIL_WEBHOOK_SECRET=long-random-value
REM # INBOUND_EMAIL_MAX_BYTES: Email to card: largest message in bytes (default 31457280, 30 MB).
REM SET INBOUND_EMAIL_MAX_BYTES=31457280
REM # INBOUND_EMAIL_MAX_ATTACHMENT_BYTES: Email to card: largest attachment in bytes (default 26214400, 25 MB).
REM SET INBOUND_EMAIL_MAX_ATTACHMENT_BYTES=26214400
REM # EMAIL_VIEW_SENDS_PER_HOUR: Emails one user can send from the email view per hour (default 50).
REM SET EMAIL_VIEW_SENDS_PER_HOUR=50
REM # INBOUND_IMAP_DISABLED: true stops THIS server process from reading IMAP mailboxes - for a multi-pod deployment where one pod should read them. Environment only: an Admin Panel value would be shared by every pod.
REM SET INBOUND_IMAP_DISABLED=true
REM # WEKAN_DISK_MONITOR: false turns off the disk-usage monitor of this server (Admin Panel / Problems / Disk usage). Default on.
REM SET WEKAN_DISK_MONITOR=false
REM # WEKAN_DISK_WATCH_PATHS: Comma-separated paths on this server whose disk usage is watched, instead of the data and files directories.
REM SET WEKAN_DISK_WATCH_PATHS=/data,/var/lib/wekan
REM # WEKAN_RAM_MONITOR: false turns off the memory monitor of this server (Admin Panel / Problems / Memory usage). Default on.
REM SET WEKAN_RAM_MONITOR=false
REM # CLOUD: The Cloud Admin container's own domain, e.g. cloud.wekan.fi: only then is there a Cloud Panel (Admin Panel / Cloud), and only at that address. Empty: none. Never set from the browser.
REM SET CLOUD=cloud.example.com
REM # WEKAN_IMPORT_RUN_STALE_MS: Milliseconds after which an import with no progress counts as interrupted and can be resumed or discarded (at least 60000).
REM SET WEKAN_IMPORT_RUN_STALE_MS=600000
REM # EVENTLOG_RETENTION_DAYS: Days after which an Admin Panel / Problems event is deleted by the daily sweep, so resolved problems age out; a recurring problem keeps a recent date and stays. Default 90, 0 = keep forever.
REM SET EVENTLOG_RETENTION_DAYS=90
REM # LOGIN_ADDRESS_RETENTION_DAYS: Days a sign-in address is kept on the account, in loginAddresses and in shortPasswordLogins after its last use. Default 365; 0 keeps them.
REM SET LOGIN_ADDRESS_RETENTION_DAYS=365
REM # LOGIN_ADDRESS_RECORDED: false records no sign-in address at all: not on the account, not in the login reports. The lockout still counts failed sign-ins per address.
REM SET LOGIN_ADDRESS_RECORDED=true
REM # USERS_ANONYMIZE_INACTIVE_AFTER_DAYS: Days after an account was disabled for inactivity (USERS_DISABLE_INACTIVE_AFTER_DAYS) that it is anonymised, as Member Settings / Anonymize does. Off unless set; administrators are never anonymised.
REM SET USERS_ANONYMIZE_INACTIVE_AFTER_DAYS=
REM # REGISTRATION_MINIMUM_AGE: Ask "I am at least N years old" on the sign-up form and refuse a password sign-up without it (GDPR Art. 8: 16, or 13-16 where a country lowers it; COPPA: 13). Off unless set; no birth date is stored.
REM SET REGISTRATION_MINIMUM_AGE=16
REM # BACKUP_PASSPHRASE: Encrypt every Admin Panel backup with this passphrase (AES-256-GCM, at least 16 characters), on disk and in cloud storage; restoring one needs the same passphrase. Keep it somewhere other than the backups.
REM SET BACKUP_PASSPHRASE=
REM # ATTACHMENTS_PASSPHRASE: Lets Admin Panel / Attachments / Encrypt encrypt the attachments on this server's disk (at least 16 characters); their addresses stay the same. Without it, encrypted attachments cannot be read: keep it somewhere other than the server.
REM SET ATTACHMENTS_PASSPHRASE=
REM # ADMIN_AUDIT_RETENTION_DAYS: Days the administrators' audit log (Admin Panel / People / Audit log) is kept. Default 365; 0 keeps it; a HIPAA deployment sets 2190 or more.
REM SET ADMIN_AUDIT_RETENTION_DAYS=365
REM # AUDIT_LOG_STDOUT: Write every audit log row, security problem and data access also to standard output as one JSON line, for a SIEM. Off unless set to json.
REM SET AUDIT_LOG_STDOUT=json
REM # ACTIVITIES_RETENTION_DAYS: Days board activity rows are kept; off unless set. The change history of cards is never removed.
REM SET ACTIVITIES_RETENTION_DAYS=
REM # WORKLOAD_ABSENCE_RETENTION_DAYS: Days after its end a workload absence is kept; off unless set. Absences can be health data.
REM SET WORKLOAD_ABSENCE_RETENTION_DAYS=
REM # WORKLOAD_ABSENCE_TYPE_RECORDED: false stores every new workload absence as "other", so no sick leave is recorded.
REM SET WORKLOAD_ABSENCE_TYPE_RECORDED=
REM # Attachment retention, off unless set. See docs/Features/Cards/Attachments/README.md
REM SET ATTACHMENTS_RETENTION_DAYS=730
REM SET ATTACHMENTS_RETENTION_MODE=uploaded
REM SET ATTACHMENTS_PURGE_DELETED_AFTER_DAYS=30
REM SET ATTACHMENTS_RETENTION_DRY_RUN=true
REM SET ATTACHMENTS_RETENTION_MAX_PER_RUN=1000

REM ## https://wekan.fi/docs/Features/Login-Page/CAS/
REM SET CAS_ENABLED=true
REM SET CAS_BASE_URL=https://cas.example.com/cas
REM SET CAS_LOGIN_URL=https://cas.example.com/login
REM SET CAS_VALIDATE_URL=https://cas.example.com/cas/p3/serviceValidate

REM ## https://wekan.fi/docs/Features/Login-Page/SAML/
REM SET SAML_ENABLED=true
REM SET SAML_PROVIDER=
REM SET SAML_ENTRYPOINT=
REM SET SAML_ISSUER=
REM SET SAML_CERT=
REM SET SAML_IDPSLO_REDIRECTURL=
REM SET SAML_PRIVATE_KEYFILE=
REM SET SAML_PUBLIC_CERTFILE=
REM SET SAML_IDENTIFIER_FORMAT=
REM SET SAML_LOCAL_PROFILE_MATCH_ATTRIBUTE=
REM SET SAML_ATTRIBUTES=
REM SET SAML_MERGE_EXISTING_USERS=false
REM SET SAML_IDP_PROFILE=standard
REM SET SAML_WANT_RESPONSE_SIGNED=
REM SET SAML_WANT_ASSERTIONS_SIGNED=
REM SET SAML_LOGIN_FLOW=

REM # Login with Meteor accounts providers, see docs/Features/Login-Page/OAuth-Providers.md
REM # and docs/Features/Login-Page/Passwordless.md. Every one of these can be overridden
REM # in Admin Panel / People / Login; a value set there wins over the environment
REM # variable. Register this callback URL at the provider:
REM #   <ROOT_URL>/_oauth/<service>  where service is google, github, facebook,
REM #   twitter, meteor-developer, weibo or meetup.
REM # ==== Google ==== create the app at https://console.cloud.google.com/apis/credentials
REM # callback URL: <ROOT_URL>/_oauth/google
REM SET OAUTH_GOOGLE_ENABLED=true
REM SET OAUTH_GOOGLE_CLIENT_ID=
REM SET OAUTH_GOOGLE_SECRET=
REM # OAUTH_GOOGLE_SECRET_FILE : read the secret from a file (Docker secrets) instead
REM SET OAUTH_GOOGLE_SECRET_FILE=/run/secrets/oauth_google_secret
REM # ==== GitHub ==== create the app at https://github.com/settings/developers
REM # callback URL: <ROOT_URL>/_oauth/github
REM SET OAUTH_GITHUB_ENABLED=true
REM SET OAUTH_GITHUB_CLIENT_ID=
REM SET OAUTH_GITHUB_SECRET=
REM # OAUTH_GITHUB_SECRET_FILE : read the secret from a file (Docker secrets) instead
REM SET OAUTH_GITHUB_SECRET_FILE=/run/secrets/oauth_github_secret
REM # ==== Facebook ==== create the app at https://developers.facebook.com/apps/
REM # callback URL: <ROOT_URL>/_oauth/facebook
REM SET OAUTH_FACEBOOK_ENABLED=true
REM SET OAUTH_FACEBOOK_APP_ID=
REM SET OAUTH_FACEBOOK_SECRET=
REM # OAUTH_FACEBOOK_SECRET_FILE : read the secret from a file (Docker secrets) instead
REM SET OAUTH_FACEBOOK_SECRET_FILE=/run/secrets/oauth_facebook_secret
REM # ==== Twitter / X ==== create the app at https://developer.x.com/en/portal/dashboard
REM # callback URL: <ROOT_URL>/_oauth/twitter
REM SET OAUTH_TWITTER_ENABLED=true
REM SET OAUTH_TWITTER_CONSUMER_KEY=
REM SET OAUTH_TWITTER_SECRET=
REM # OAUTH_TWITTER_SECRET_FILE : read the secret from a file (Docker secrets) instead
REM SET OAUTH_TWITTER_SECRET_FILE=/run/secrets/oauth_twitter_secret
REM # ==== Meteor Developer ==== create the app at https://www.meteor.com/
REM # callback URL: <ROOT_URL>/_oauth/meteor-developer
REM SET OAUTH_METEOR_DEVELOPER_ENABLED=true
REM SET OAUTH_METEOR_DEVELOPER_CLIENT_ID=
REM SET OAUTH_METEOR_DEVELOPER_SECRET=
REM # OAUTH_METEOR_DEVELOPER_SECRET_FILE : read the secret from a file (Docker secrets) instead
REM SET OAUTH_METEOR_DEVELOPER_SECRET_FILE=/run/secrets/oauth_meteor_developer_secret
REM # ==== Weibo ==== create the app at https://open.weibo.com/
REM # callback URL: <ROOT_URL>/_oauth/weibo
REM SET OAUTH_WEIBO_ENABLED=true
REM SET OAUTH_WEIBO_CLIENT_ID=
REM SET OAUTH_WEIBO_SECRET=
REM # OAUTH_WEIBO_SECRET_FILE : read the secret from a file (Docker secrets) instead
REM SET OAUTH_WEIBO_SECRET_FILE=/run/secrets/oauth_weibo_secret
REM # ==== Meetup ==== create the app at https://www.meetup.com/api/oauth/list/
REM # callback URL: <ROOT_URL>/_oauth/meetup
REM SET OAUTH_MEETUP_ENABLED=true
REM SET OAUTH_MEETUP_CLIENT_ID=
REM SET OAUTH_MEETUP_SECRET=
REM # OAUTH_MEETUP_SECRET_FILE : read the secret from a file (Docker secrets) instead
REM SET OAUTH_MEETUP_SECRET_FILE=/run/secrets/oauth_meetup_secret
REM # OAUTH_PROVIDERS_LOGIN_STYLE : redirect or popup, for all providers above. Default: redirect
REM SET OAUTH_PROVIDERS_LOGIN_STYLE=redirect
REM # OAUTH_PROVIDERS_MERGE_EXISTING_USERS : link a provider login to an existing WeKan
REM # account with the same email. Default: false = the login is refused, not merged,
REM # like OAUTH2_MERGE_EXISTING_USERS. Enable only if you trust the provider's emails.
REM SET OAUTH_PROVIDERS_MERGE_EXISTING_USERS=false
REM # OAUTH_PROVIDERS_ALLOWED_EMAIL_DOMAINS : only these email domains may sign in with
REM # the providers above, comma separated, like OAUTH2_ALLOWED_EMAIL_DOMAINS. Empty: all.
REM SET OAUTH_PROVIDERS_ALLOWED_EMAIL_DOMAINS=example.com
REM # PASSWORDLESS_ENABLED : email a one-time sign-in code instead of asking a
REM # password. Needs MAIL_URL. Also switchable in Admin Panel / People / Login.
REM SET PASSWORDLESS_ENABLED=true

REM # Wait spinner to use https://wekan.fi/docs/Features/Troubleshooting/Wait-Spinners/
REM SET WAIT_SPINNER=Bounce

REM # https://github.com/wekan/wekan/issues/3585#issuecomment-1021522132
REM # Add more Node heap:
REM # SET NODE_OPTIONS="--max_old_space_size=4096"
REM # Add more stack. ulimit is not at Windows, stack-size is at Windows:
REM #   bash -c "ulimit -s 65500; exec node --stack-size=65500 main.js"
REM #node --stack-size=65500 main.js

REM #-------------------- OPTIONAL SETTINGS END --------------------

REM #-------------------- WAIT FOR MONGODB TO BE READY --------------------
REM # Do not start WeKan until MongoDB is reachable and a primary is elected,
REM # otherwise the first index creation crashes with "Topology is closed".
REM # After WEKAN_DB_WAIT_TIMEOUT seconds (default 120) the English upgrade
REM # guidance is printed once; WeKan keeps retrying after that.
IF "%WEKAN_DB_WAIT_TIMEOUT%"=="" SET WEKAN_DB_WAIT_TIMEOUT=120
SET DB_WAITED=0
SET DB_HINT_SHOWN=false
ECHO Waiting for MongoDB to be ready at 127.0.0.1:27017...
:wait_for_mongodb
node "%DB_EVAL_JS%" primary "%RS_URL%" >NUL 2>NUL
IF %ERRORLEVEL% EQU 0 (
   ECHO MongoDB is ready.
   GOTO mongodb_ready
)
IF "%DB_HINT_SHOWN%"=="false" IF %DB_WAITED% GEQ %WEKAN_DB_WAIT_TIMEOUT% (
   ECHO.
   ECHO ========================================================================
   ECHO WeKan: still cannot connect to MongoDB.
   ECHO.
   ECHO If you just upgraded WeKan or MongoDB, the existing database may have
   ECHO been created by an OLDER MongoDB version that the new MongoDB cannot
   ECHO open, so MongoDB never finishes starting and WeKan keeps waiting here.
   ECHO.
   ECHO Upgrade the database - dump with the old version, restore with the new:
   ECHO   1. Start the OLD, previously-working MongoDB version.
   ECHO   2. Back up:   mongodump --archive=wekan.archive --gzip
   ECHO   3. Stop old MongoDB. Start the NEW MongoDB on an EMPTY data dir.
   ECHO   4. Restore:   mongorestore --archive=wekan.archive --gzip --drop
   ECHO   5. Start WeKan again.
   ECHO.
   ECHO Attachments and avatars are stored ON DISK under WRITABLE_PATH, NOT
   ECHO in MongoDB, so when moving to a new server ALSO copy that whole
   ECHO directory - it contains 'files', 'attachments' and 'avatars':
   ECHO   - Snap:   /var/snap/wekan/common/files
   ECHO   - Docker: the 'wekan-files' volume mounted at /data
   ECHO   - Source: the WRITABLE_PATH configured in start-wekan.bat
   ECHO.
   ECHO Also check the MongoDB log for the real reason: incompatible
   ECHO featureCompatibilityVersion, wrong mongod version, or an unclean
   ECHO shutdown needing 'mongod --repair'. WeKan keeps retrying every 5s.
   ECHO ========================================================================
   ECHO.
   SET DB_HINT_SHOWN=true
)
ECHO MongoDB not ready yet, retrying in 5 seconds...
timeout /t 5 /nobreak >NUL
SET /A DB_WAITED=%DB_WAITED%+5
GOTO wait_for_mongodb
:mongodb_ready
REM #----------------------------------------------------------------------

if not defined WEKAN_MEMORY_MB for /f "usebackq delims=" %%M in (`powershell.exe -NoProfile -Command "[math]::Floor((Get-CimInstance Win32_OperatingSystem).TotalVisibleMemorySize / 1024)" 2^>NUL`) do set "WEKAN_MEMORY_MB=%%M"
if not defined WEKAN_MEMORY_MB set "WEKAN_MEMORY_MB=2048"
set /a WEKAN_RUNTIME_HEAP_MB=WEKAN_MEMORY_MB*3/5
if %WEKAN_RUNTIME_HEAP_MB% GTR 4096 set "WEKAN_RUNTIME_HEAP_MB=4096"
if not defined NODE_OPTIONS set "NODE_OPTIONS=--max-old-space-size=%WEKAN_RUNTIME_HEAP_MB%"
REM # MONGO_URL_FILE (#5724): read before node starts, because Meteor connects
REM # with MONGO_URL before any WeKan code runs. MONGO_URL wins when both are set.
if not defined MONGO_URL if defined MONGO_URL_FILE (
  if not exist "%MONGO_URL_FILE%" (
    ECHO ERROR: MONGO_URL_FILE=%MONGO_URL_FILE% cannot be read.
    exit /b 1
  )
  set /p MONGO_URL=<"%MONGO_URL_FILE%"
)
ECHO Starting Wekan in a persistent cmd loop...

:start_wekan
node main.js
ECHO node main.js exited, restarting in 2 seconds...
timeout /t 2 /nobreak >NUL
GOTO start_wekan
