FROM kanboard/kanboard:v1.2.60
# Insert only after Kanboard has authenticated and authorized downloadTaskFile.
# Keep the ordinary JSON-RPC response for clients without the opt-in header.
COPY stream.inc /opt/kanboard-stream.inc
RUN set -eu; \
    file=/var/www/app/app/Api/Procedure/TaskFileProcedure.php; \
    grep -Fq 'return base64_encode($this->objectStorage->get($file' "$file"; \
    sed -i '/return base64_encode(.*objectStorage->get/i\                require "/opt/kanboard-stream.inc";' "$file"; \
    grep -q 'require "/opt/kanboard-stream.inc"' "$file"; \
    php -l "$file"; php -l /opt/kanboard-stream.inc; \
    sed -i 's/client_max_body_size *32M;/client_max_body_size 0;/' /etc/nginx/nginx.conf; \
    grep -q 'client_max_body_size 0;' /etc/nginx/nginx.conf; \
    printf 'upload_max_filesize=0\npost_max_size=0\n' > /etc/php85/conf.d/zz-upload.ini
COPY chunks.inc /opt/kanboard-chunks.inc
RUN set -eu; \
    file=/var/www/app/app/Core/ObjectStorage/FileStorage.php; \
    sed -i '/readfile(.*getRealFilePath/i\        if (defined("WEKAN_STREAM_TASK_FILE")) return require "/opt/kanboard-chunks.inc";' "$file"; \
    grep -q 'require "/opt/kanboard-chunks.inc"' "$file"; \
    php -l "$file"; php -l /opt/kanboard-chunks.inc
