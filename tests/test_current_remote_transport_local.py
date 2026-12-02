"""Loopback-only cURL FTP/FTPS regression; never contact a real provider."""
import json
import os
from pathlib import Path
import socket
import socketserver
import subprocess
import threading

ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = b"fixture"
PHP = r'''
require $argv[1].'/app/remote_file/remote_exception.php';
require $argv[1].'/app/remote_file/remote_curl_transport.php';
define('APP_REMOTE_CONNECT_TIMEOUT_MS', 1500);
define('APP_REMOTE_TRANSFER_TIMEOUT_MS', 6000);
define('APP_REMOTE_USER_AGENT', 'fixture');
$p=$argv[2]; $port=(int)$argv[3];
// Deliberate loopback-only test target. Production target validation is tested
// separately and does not admit loopback addresses.
$target=['ok'=>true,'protocol'=>$p,'host'=>'127.0.0.1','port'=>$port,'ips'=>['127.0.0.1']];
$result=remote_curl_execute_request(['protocol'=>$p,'target'=>$target,'ip'=>'127.0.0.1',
    'url'=>'ftp://127.0.0.1:'.$port.'/fixture.txt','username'=>'fixture',
    'credentials'=>['password'=>'fixture'],'max_bytes'=>1024]);
echo json_encode($result, JSON_THROW_ON_ERROR);
'''

class FTPFixture(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(8)
        listener = None

        def reply(value):
            self.wfile.write(value.encode("ascii") + b"\r\n")
            self.wfile.flush()

        try:
            reply("220 Fixture ready")
            while True:
                line = self.rfile.readline(4096)
                if not line:
                    break
                command = line.decode("ascii", errors="replace").strip().split(" ", 1)[0].upper()
                self.server.commands.append(command)
                if command == "AUTH":
                    reply("502 TLS unavailable")
                elif command == "USER":
                    reply("331 Password required")
                elif command == "PASS":
                    reply("230 Logged in")
                elif command == "PWD":
                    reply('257 "/"')
                elif command in ("TYPE", "CWD", "OPTS"):
                    reply("200 OK")
                elif command == "EPSV":
                    reply("500 Use PASV")
                elif command == "PASV":
                    listener = socket.socket()
                    listener.bind(("127.0.0.1", 0))
                    listener.listen(1)
                    listener.settimeout(4)
                    port = listener.getsockname()[1]
                    # Deliberately advertise an incorrect data endpoint.
                    # The client must connect to the control connection's IP.
                    reply(f"227 Entering Passive Mode (127,0,0,2,{port // 256},{port % 256})")
                elif command == "SIZE":
                    reply(f"213 {len(PAYLOAD)}")
                elif command == "RETR":
                    reply("150 Opening data connection")
                    assert listener is not None
                    data, peer = listener.accept()
                    with data:
                        data.sendall(PAYLOAD)
                    listener.close()
                    listener = None
                    reply("226 Transfer complete")
                elif command == "QUIT":
                    reply("221 Goodbye")
                    break
                else:
                    reply("502 Not implemented")
        except (OSError, AssertionError):
            pass
        finally:
            if listener is not None:
                listener.close()

class Server(socketserver.ThreadingTCPServer):
    daemon_threads = True

for protocol in ("ftp", "ftps"):
    with Server(("127.0.0.1", 0), FTPFixture) as server:
        server.commands = []
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            # An environment proxy must not bypass the pinned direct socket.
            env = dict(os.environ)
            env.update(ftp_proxy="http://127.0.0.1:1", FTP_PROXY="http://127.0.0.1:1",
                       all_proxy="http://127.0.0.1:1", ALL_PROXY="http://127.0.0.1:1",
                       no_proxy="", NO_PROXY="")
            result = subprocess.run(["php", "-r", PHP, str(ROOT), protocol, str(server.server_address[1])],
                                    env=env, capture_output=True, text=True, check=True, timeout=12)
            data = json.loads(result.stdout)
            if protocol == "ftp":
                assert data["ok"] is True and data["body"] == PAYLOAD.decode(), data
                assert "PASV" in server.commands and "RETR" in server.commands, server.commands
                print("PASS: D6-C actual FTP data connection stays on the control IP despite PASV and proxy environment")
            else:
                assert data["ok"] is False and "AUTH" in server.commands, data
                assert "USER" not in server.commands and "PASS" not in server.commands, server.commands
                print("PASS: D6-C actual FTPS rejects failed TLS upgrade before sending credentials")
        finally:
            server.shutdown()
            thread.join(timeout=2)
