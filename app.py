import sys
import os
import http.server
import socketserver
import threading
from PyQt6.QtCore import QUrl, QTimer, Qt
from PyQt6.QtWidgets import QApplication, QMainWindow, QVBoxLayout, QWidget, QLabel
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWebEngineCore import QWebEngineProfile, QWebEnginePage

# --- Local HTTP Server ---
PORT = 8002

if hasattr(sys, '_MEIPASS'):
    DIRECTORY = sys._MEIPASS
else:
    DIRECTORY = os.path.dirname(os.path.abspath(__file__))

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)
    def log_message(self, format, *args):
        # Suppress standard logging to keep console clean
        pass

def start_server():
    global httpd, PORT
    print(f"Starting server at port {PORT}")
    try:
        httpd = socketserver.TCPServer(("", PORT), Handler)
    except OSError:
        print(f"Port {PORT} in use, trying to find an open port...")
        httpd = socketserver.TCPServer(("", 0), Handler)
        PORT = httpd.server_address[1]
    
    httpd.serve_forever()

server_thread = threading.Thread(target=start_server, daemon=True)
server_thread.start()

# --- PyQt6 Application ---
class WebEnginePage(QWebEnginePage):
    def __init__(self, profile, parent=None):
        super().__init__(profile, parent)

    def javaScriptConsoleMessage(self, level, message, lineNumber, sourceID):
        # Print javascript console to python console for debugging
        print(f"JS: {message} (Line: {lineNumber})")

class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("3D SPH Fluid Simulation with Hand Tracking")
        self.resize(1280, 800)

        # Create Profile with permissions granted by default (e.g. Camera)
        self.profile = QWebEngineProfile("SPHProfile", self)
        
        # QWebEngineView
        self.browser = QWebEngineView()
        self.browser.setPage(WebEnginePage(self.profile, self.browser))
        
        # Grant feature permissions automatically (Camera/Mic)
        self.browser.page().featurePermissionRequested.connect(self.on_feature_permission_requested)

        self.setCentralWidget(self.browser)
        
        # Load the local server
        url = QUrl(f"http://localhost:{PORT}")
        self.browser.load(url)

    def on_feature_permission_requested(self, url, feature):
        if feature == QWebEnginePage.Feature.MediaVideoCapture:
            print(f"Granting camera access requested by {url.toString()}")
            self.browser.page().setFeaturePermission(url, feature, QWebEnginePage.PermissionPolicy.PermissionGrantedByUser)
        else:
            self.browser.page().setFeaturePermission(url, feature, QWebEnginePage.PermissionPolicy.PermissionDeniedByUser)

if __name__ == "__main__":
    app = QApplication(sys.argv)
    
    # Enable WebGL and hardware acceleration if possible
    # PyQt6 does this by default on most systems, but we can set hints if needed
    
    window = MainWindow()
    window.show()
    
    exit_code = app.exec()
    
    # Clean up server
    if 'httpd' in globals():
        httpd.shutdown()
        
    sys.exit(exit_code)
