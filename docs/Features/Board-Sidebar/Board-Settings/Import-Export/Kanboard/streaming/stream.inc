<?php
if (($_SERVER['HTTP_X_WEKAN_STREAM'] ?? '') === 'task-file-v1') {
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
