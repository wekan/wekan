import os
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


API = Path(__file__).resolve().parents[1] / 'api.py'


class Handler(BaseHTTPRequestHandler):
    def handle_api(self):
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        self.server.calls.append((self.command, self.path, self.headers, body))
        if self.path == '/prefix/users/login':
            code, response = 200, b'{"token":"login-token"}'
        elif self.path == '/prefix/api/conflict':
            code, response = 412, b'{"code":"revision-conflict"}'
        else:
            code, response = 200, b'\x00\xffresult'
        self.send_response(code)
        self.send_header('ETag', '"123"')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(response)

    do_GET = do_POST = do_PATCH = do_HEAD = do_DELETE = do_OPTIONS = handle_api

    def log_message(self, *_):
        pass


class ApiRequestTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.server.calls = []
        self.thread = threading.Thread(target=self.server.serve_forever)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.thread.join)
        self.addCleanup(self.server.shutdown)
        self.tmp = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def invoke(self, *args, token='test-token', stdin=None):
        env = {key: value for key, value in os.environ.items() if not key.startswith('WEKAN_')}
        env['WEKAN_URL'] = f'http://127.0.0.1:{self.server.server_port}/prefix'
        if token:
            env['WEKAN_API_TOKEN'] = token
        return subprocess.run([sys.executable, str(API), 'request', *args], input=stdin,
                              capture_output=True, env=env, timeout=10)

    def test_patch_reuses_the_resource_revision(self):
        result = self.invoke('PATCH', '/api/extra?limit=1', '--json', 'null',
                             '--revision-from', '/api/cards/card1')
        self.assertEqual(result.returncode, 0, result.stderr)
        read, write = self.server.calls
        self.assertEqual(read[:2], ('GET', '/prefix/api/cards/card1'))
        self.assertEqual(write[:2], ('PATCH', '/prefix/api/extra?limit=1'))
        self.assertEqual(write[2]['If-Match'], '"123"')
        self.assertEqual(write[2]['Authorization'], 'Bearer test-token')
        self.assertEqual(write[3], b'null')

    def test_raw_upload_binary_download_and_headers(self):
        source, target = self.tmp / 'source', self.tmp / 'target'
        source.write_bytes(b'\x00\xffupload')
        result = self.invoke('POST', '/api/attachment', '--data-file', str(source),
                             '-H', 'Content-Type: application/octet-stream',
                             '--show-headers', '-o', str(target))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn(b'ETag: "123"', result.stderr)
        self.assertEqual(target.read_bytes(), b'\x00\xffresult')
        self.assertEqual(self.server.calls[0][3], source.read_bytes())

    def test_multipart_and_default_login(self):
        source = self.tmp / 'file'
        source.write_text('file content')
        result = self.invoke('POST', '/api/import', '--form', 'format=json',
                             '--file', f'upload={source}', token=None)
        self.assertEqual(result.returncode, 0, result.stderr)
        login, upload = self.server.calls
        self.assertEqual(login[:2], ('POST', '/prefix/users/login'))
        self.assertEqual(upload[2]['Authorization'], 'Bearer login-token')
        self.assertIn(b'name="format"', upload[3])
        self.assertIn(b'name="upload"', upload[3])
        self.assertIn(b'file content', upload[3])

    def test_revision_conflict_preserves_output_file_and_does_not_retry(self):
        output = self.tmp / 'existing'
        output.write_bytes(b'keep this')
        result = self.invoke('DELETE', '/api/conflict', '--no-auth', '-o', str(output))
        self.assertEqual(result.returncode, 1)
        self.assertIn(b'revision-conflict', result.stderr)
        self.assertEqual(output.read_bytes(), b'keep this')
        self.assertEqual(len(self.server.calls), 1)
        self.assertIsNone(self.server.calls[0][2]['Authorization'])

    def test_rejects_an_external_path_without_a_request(self):
        result = self.invoke('GET', '//another.example/api')
        self.assertEqual(result.returncode, 2)
        self.assertEqual(self.server.calls, [])


if __name__ == '__main__':
    unittest.main()
