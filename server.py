import http.server
import json
import os

PORT = 5000
DATA_FILE = 'dinac_database.json'

# Default Global Users
DEFAULT_USERS = [
    {"username": "admin", "password": "dinac2026", "role": "admin"},
    {"username": "empleado", "password": "dinac123", "role": "employee"}
]

class DinacHandler(http.server.BaseHTTPRequestHandler):
    def _set_headers(self, status=200):
        self.send_response(status)
        self.send_header('Content-type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_OPTIONS(self):
        self._set_headers()

    def do_GET(self):
        if self.path == '/':
            self.path = '/index.html'
        
        if self.path == '/api/data':
            self._set_headers()
            if os.path.exists(DATA_FILE):
                with open(DATA_FILE, 'r', encoding='utf-8') as f:
                    self.wfile.write(f.read().encode())
            else:
                initial_data = {"manifests": [], "cargo": [], "users": DEFAULT_USERS}
                self.wfile.write(json.dumps(initial_data).encode())
        else:
            try:
                # Basic Static File Server
                file_path = self.path[1:]
                if os.path.exists(file_path):
                    content_type = 'text/html'
                    if file_path.endswith('.css'): content_type = 'text/css'
                    if file_path.endswith('.js'): content_type = 'application/javascript'
                    self.send_response(200)
                    self.send_header('Content-type', content_type)
                    self.end_headers()
                    with open(file_path, 'rb') as f:
                        self.wfile.write(f.read())
                else:
                    self.send_error(404)
            except:
                self.send_error(500)

    def do_POST(self):
        if self.path == '/api/data':
            try:
                content_length = int(self.headers['Content-Length'])
                post_data = self.rfile.read(content_length)
                data = json.loads(post_data.decode('utf-8'))
                
                # Protect default users if deleted by mistake
                if "users" not in data or len(data["users"]) == 0:
                    data["users"] = DEFAULT_USERS

                with open(DATA_FILE, 'w', encoding='utf-8') as f:
                    json.dump(data, f, indent=2, ensure_ascii=False)
                
                self._set_headers(200)
                self.wfile.write(json.dumps({"status": "ok"}).encode())
            except Exception as e:
                self.send_error(500, str(e))

if __name__ == '__main__':
    print(f"DINAC Multi-User Sync Server on port {PORT}")
    server = http.server.HTTPServer(('0.0.0.0', PORT), DinacHandler)
    server.serve_forever()
