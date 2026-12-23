<?php
if (($_SERVER['HTTP_X_WEKAN_STREAM'] ?? '') === 'task-file-v1') {
    if (isset($_SERVER['HTTP_X_WEKAN_ETAG']) && $_SERVER['HTTP_X_WEKAN_ETAG'] !== $file['etag']) {
        http_response_code(412);
        exit;
    }
    header('X-Wekan-Etag: '.$file['etag']);
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    header('X-Accel-Buffering: no');
    header('X-Wekan-Stream: task-file-v1');
    define('WEKAN_STREAM_TASK_FILE', true);
    try {
        $this->objectStorage->output($file['path']);
    } catch (\Throwable $e) {
        if (!headers_sent()) {
            http_response_code(500);
        }
    }
    exit;
}
