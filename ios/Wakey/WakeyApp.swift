// Wakey pour iPhone et iPad : le site wakey-bot.fr (cours, guides de jeux, QCM) dans une appli.
// Les liens vers d'autres sites (Discord, GitHub…) s'ouvrent dans Safari ou dans leur appli ; tirer vers le bas recharge ;
// sans Internet, un écran le dit avec un bouton « Réessayer ». Rien n'est collecté par l'appli.
import SwiftUI
import WebKit

let homeURL = URL(string: "https://wakey-bot.fr/")!
let ownHosts: Set<String> = ["wakey-bot.fr", "www.wakey-bot.fr"]
let night = UIColor(red: 5 / 255, green: 3 / 255, blue: 20 / 255, alpha: 1)   // l'espace profond, le fond du site

@main
struct WakeyApp: App {
    var body: some Scene {
        WindowGroup {
            WebView()
                .ignoresSafeArea(.container, edges: .bottom)
                .background(Color(night).ignoresSafeArea())
                .preferredColorScheme(.dark)
        }
    }
}

struct WebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.websiteDataStore = .default()
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = night
        web.scrollView.backgroundColor = night
        web.customUserAgent = nil
        let refresh = UIRefreshControl()
        refresh.tintColor = .white
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.reload(_:)), for: .valueChanged)
        web.scrollView.refreshControl = refresh
        context.coordinator.web = web
        web.load(URLRequest(url: homeURL))
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        weak var web: WKWebView?
        var lastURL: URL = homeURL

        @objc func reload(_ sender: UIRefreshControl) {
            guard let web = web else { return }
            if web.url == nil || web.url?.scheme == "about" { web.load(URLRequest(url: lastURL)) } else { web.reload() }
        }

        private func isOwn(_ url: URL) -> Bool {
            guard let host = url.host?.lowercased() else { return url.scheme == "about" }
            return ownHosts.contains(host)
        }

        // les liens externes partent dans Safari (ou l'appli Discord) ; le site reste dans l'appli
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { return decisionHandler(.cancel) }
            if url.scheme == "about" || url.scheme == "data" || url.scheme == "blob" { return decisionHandler(.allow) }
            if (url.scheme == "https" || url.scheme == "http") && isOwn(url) { return decisionHandler(.allow) }
            if action.targetFrame?.isMainFrame == false && (url.scheme == "https" || url.scheme == "http") { return decisionHandler(.allow) }   // contenus intégrés
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        }

        // target="_blank" : même règle
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url {
                if isOwn(url) { webView.load(URLRequest(url: url)) } else { UIApplication.shared.open(url) }
            }
            return nil
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            webView.scrollView.refreshControl?.endRefreshing()
            if let url = webView.url, url.scheme == "https" { lastURL = url }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(webView, error) }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(webView, error) }

        private func failed(_ webView: WKWebView, _ error: Error) {
            webView.scrollView.refreshControl?.endRefreshing()
            let e = error as NSError
            if e.code == NSURLErrorCancelled { return }
            let html = """
            <!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width,initial-scale=1">
            <style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
            background:#050314;color:#eef0ff;font:17px -apple-system,system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
            h1{font-size:26px;margin:0}p{color:#b9acd9;margin:0;max-width:320px}
            a{margin-top:10px;padding:14px 28px;border-radius:99px;background:#ffb224;color:#1d1000;font-weight:700;text-decoration:none}</style></head>
            <body><h1>Pas de connexion</h1><p>Wakey a besoin d'Internet pour afficher les cours et les guides. Vérifie ta connexion, puis réessaie.</p>
            <a href="\(lastURL.absoluteString)">Réessayer</a></body></html>
            """
            webView.loadHTMLString(html, baseURL: nil)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    }
}
