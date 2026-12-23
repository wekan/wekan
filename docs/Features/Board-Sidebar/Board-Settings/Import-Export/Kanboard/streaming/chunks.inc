<?php
// Inside FileStorage::output, retain Kanboard's storage path validation.
if (($_SERVER['HTTP_X_WEKAN_STREAM'] ?? '') === 'task-file-v1') {
    $stream = fopen($this->getRealFilePath($key), 'rb');
    if (!$stream) {
        throw new \RuntimeException('Cannot open task file');
    }
    try {
        $offset = filter_var($_SERVER['HTTP_X_WEKAN_OFFSET'] ?? 0, FILTER_VALIDATE_INT);
        if ($offset === false || $offset < 0 || fseek($stream, $offset) !== 0) {
            throw new \RuntimeException('Invalid task file offset');
        }
        header('X-Wekan-Offset: '.$offset);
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
