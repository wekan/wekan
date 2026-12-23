<?php
// Inside FileStorage::output, retain Kanboard's storage path validation.
if (($_SERVER['HTTP_X_WEKAN_STREAM'] ?? '') === 'task-file-v1') {
    $stream = fopen($this->getRealFilePath($key), 'rb');
    if (!$stream) {
        throw new \RuntimeException('Cannot open task file');
    }
    try {
        while (!feof($stream)) {
            $chunk = fread($stream, 65536);
            if ($chunk === false || $chunk === '') {
                break;
            }
            echo $chunk;
            flush();
        }
    } finally {
        fclose($stream);
    }
    return;
}
