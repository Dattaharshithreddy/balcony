import AVFoundation
import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback, options: [.mixWithOthers])
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = Main()
        window?.makeKeyAndVisible()
        return true
    }
}

/// Passes script messages on without keeping the screen alive forever.
final class Relay: NSObject, WKScriptMessageHandler {
    let run: (WKScriptMessage) -> Void
    init(_ run: @escaping (WKScriptMessage) -> Void) { self.run = run }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { run(m) }
}

/// Two web views, like the Android app. `ui` is our own screen from the app bundle. `cinema` shows the streaming site,
/// signed in with the viewer's own account. They never touch: this class passes small JSON messages.
final class Main: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let hall = UIColor(red: 10 / 255, green: 13 / 255, blue: 24 / 255, alpha: 1)
    private var ui: WKWebView!
    private var cinema: WKWebView?
    private var watchers: [NSKeyValueObservation] = []
    private var playerFrame: WKFrameInfo?
    private var mode = "home", side = false, fit = false, wide = false
    private var keyboard: CGFloat = 0
    private let stage = UIView(), chat = UIButton(type: .system), edge = Edge(), subtitle = UILabel()
    private var beat: Timer?

    override var prefersStatusBarHidden: Bool { theatre }
    override var prefersHomeIndicatorAutoHidden: Bool { theatre }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { wide ? .landscape : .portrait }
    private var theatre: Bool { cinema != nil && (mode == "browse" || mode == "watch") && view.bounds.width > view.bounds.height }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = hall
        stage.backgroundColor = .black; stage.clipsToBounds = true; stage.isHidden = true
        view.addSubview(stage)
        setupUi()
        subtitle.textColor = .white; subtitle.font = .systemFont(ofSize: 17, weight: .medium); subtitle.textAlignment = .center; subtitle.numberOfLines = 3
        subtitle.backgroundColor = UIColor.black.withAlphaComponent(0.7); subtitle.layer.cornerRadius = 8; subtitle.clipsToBounds = true; subtitle.alpha = 0
        view.addSubview(subtitle)
        chat.setTitle("Chat", for: .normal); chat.setTitleColor(.white, for: .normal); chat.titleLabel?.font = .systemFont(ofSize: 14, weight: .semibold)
        chat.backgroundColor = UIColor(red: 35 / 255, green: 43 / 255, blue: 69 / 255, alpha: 0.8); chat.layer.cornerRadius = 19
        chat.addAction(UIAction { [weak self] _ in self?.side.toggle(); self?.relayout() }, for: .touchUpInside)
        view.addSubview(chat)
        edge.isUserInteractionEnabled = false; edge.alpha = 0; view.addSubview(edge)
        let n = NotificationCenter.default
        n.addObserver(forName: UIResponder.keyboardWillChangeFrameNotification, object: nil, queue: .main) { [weak self] x in
            guard let self, let f = (x.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue else { return }
            self.keyboard = max(0, self.view.bounds.height - self.view.convert(f, from: nil).minY); self.relayout()
        }
        n.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.glow(""); self?.toUi(["a": "bg", "on": true]) }
        n.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in self?.toUi(["a": "bg", "on": false]) }
        #if DEBUG
        remoteControl()
        #endif
    }

    // MARK: our own screen
    private func setupUi() {
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true; c.mediaTypesRequiringUserActionForPlayback = []
        c.userContentController.addUserScript(WKUserScript(source: "window.BalconyIOS=true;window.Native={post:j=>webkit.messageHandlers.n.postMessage(j)};", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        c.userContentController.add(Relay { [weak self] m in
            if let s = m.body as? String, let d = s.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { self?.fromUi(o, s) }
        }, name: "n")
        ui = WKWebView(frame: .zero, configuration: c)
        ui.isOpaque = false; ui.backgroundColor = hall; ui.scrollView.backgroundColor = hall
        ui.scrollView.isScrollEnabled = false; ui.scrollView.contentInsetAdjustmentBehavior = .never; ui.scrollView.bounces = false
        ui.navigationDelegate = self; ui.uiDelegate = self
        #if DEBUG
        if #available(iOS 16.4, *) { ui.isInspectable = true }
        #endif
        view.addSubview(ui)
        let page = Bundle.main.url(forResource: "ui", withExtension: "html").flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? "Missing screen"
        ui.loadHTMLString(page, baseURL: URL(string: "https://\(uiHost)/"))
    }
    private let uiHost = "app.balcony.invalid"

    private func json(_ o: [String: Any]) -> String { (try? JSONSerialization.data(withJSONObject: o)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}" }
    private func toUi(_ o: [String: Any]) { ui.evaluateJavaScript("window.fromNative&&fromNative(\(json(o)));0") }

    private func fromUi(_ o: [String: Any], _ raw: String) {
        let s = { (k: String) in o[k] as? String ?? "" }, on = o["on"] as? Bool ?? false
        switch s("a") {
        case "layout": mode = s("mode"); if mode == "home" { side = false }; relayout()
        case "open": open(s("url"), desktop: o["desktop"] as? Bool ?? false)
        case "embed": embed(s("id"), (o["t"] as? NSNumber)?.intValue ?? 0)
        case "close": closeCinema()
        case "back": if let c = cinema, c.canGoBack { c.goBack() } else { toUi(["a": "backEnd"]) }
        case "reload": cinema?.reload()
        case "desktop": if let c = cinema { desktop(c, on); c.reload() }
        case "player": if s("cmd") == "fit" { fit = on }; toPlayer(raw)
        case "react": floatUp(s("e"))
        case "subtitle": if theatre && !side { showSubtitle(s("name").isEmpty ? s("text") : s("name") + ": " + s("text")) }
        case "glow": glow(s("on"))
        case "wide": setWide(on)
        case "keep": UIApplication.shared.isIdleTimerDisabled = on
        case "share": sheet([s("text")])
        case "image": if let d = Data(base64Encoded: s("data").replacingOccurrences(of: "data:image/png;base64,", with: "")), let i = UIImage(data: d) { sheet([i]) }
        case "version": toUi(["a": "version", "v": "\(Bundle.main.infoDictionary?["CFBundleShortVersionString"] ?? "") iOS"])
        case "icons": for case let x as [Any] in (o["sites"] as? [Any]) ?? [] { if x.count > 2, let n = x[0] as? String, let id = (x[2] as? NSNumber)?.int64Value, id > 0 { icon(n, id) } }
        default: break
        }
    }
    private func sheet(_ items: [Any]) {
        let v = UIActivityViewController(activityItems: items, applicationActivities: nil)
        v.popoverPresentationController?.sourceView = view; v.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 40, width: 1, height: 1)
        present(v, animated: true)
    }

    /// Each service's own app icon, from Apple's public lookup service. Skipped unless the names match.
    private func icon(_ name: String, _ id: Int64) {
        let plain = { (t: String) in t.lowercased().filter { $0.isLetter || $0.isNumber } }
        Task { @MainActor in
            for country in ["in", "us"] {
                guard let u = URL(string: "https://itunes.apple.com/lookup?id=\(id)&country=\(country)"), let (d, _) = try? await URLSession.shared.data(from: u),
                      let r = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any])?["results"] as? [[String: Any]], let a = r.first,
                      plain(a["trackName"] as? String ?? "").contains(plain(name)), let art = URL(string: a["artworkUrl100"] as? String ?? ""),
                      let (img, _) = try? await URLSession.shared.data(from: art), let png = UIImage(data: img)?.pngData() else { continue }
                toUi(["a": "icon", "n": name, "src": "data:image/png;base64," + png.base64EncodedString()]); return
            }
        }
    }

    // MARK: the streaming site
    private func cinemaView() -> WKWebView {
        if let c = cinema { return c }
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true; c.mediaTypesRequiringUserActionForPlayback = []; c.allowsPictureInPictureMediaPlayback = false
        let js = Bundle.main.url(forResource: "player", withExtension: "js").flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
        c.userContentController.addUserScript(WKUserScript(source: "window.BalconyBridge={postMessage:s=>webkit.messageHandlers.b.postMessage(s)};\n" + js, injectionTime: .atDocumentStart, forMainFrameOnly: false, in: .page))
        c.userContentController.add(Relay { [weak self] m in self?.fromPlayer(m) }, name: "b")
        let w = WKWebView(frame: stage.bounds, configuration: c)
        w.autoresizingMask = [.flexibleWidth, .flexibleHeight]; w.isOpaque = false; w.backgroundColor = .black
        w.allowsBackForwardNavigationGestures = true; w.scrollView.contentInsetAdjustmentBehavior = .never
        w.navigationDelegate = self; w.uiDelegate = self
        #if DEBUG
        if #available(iOS 16.4, *) { w.isInspectable = true }
        #endif
        watchers = [w.observe(\.url) { [weak self] w, _ in self?.page(w) }, w.observe(\.title) { [weak self] w, _ in self?.page(w) }]
        stage.addSubview(w); cinema = w
        return w
    }
    private func page(_ w: WKWebView) { toUi(["a": "page", "url": w.url?.absoluteString ?? "", "title": w.title ?? ""]) }

    private func fromPlayer(_ m: WKScriptMessage) {
        guard let s = m.body as? String, let d = s.data(using: .utf8), var o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return }
        let has = o["has"] as? Bool ?? false
        let same = playerFrame.map { $0.isMainFrame == m.frameInfo.isMainFrame && $0.request.url == m.frameInfo.request.url } ?? false
        if has && !same { playerFrame = m.frameInfo; toPlayer(json(["cmd": "fit", "on": fit])) }
        if has || o["blocked"] != nil || o["embedError"] != nil || same { o["a"] = "player"; toUi(o) }
    }
    private func toPlayer(_ raw: String) {
        guard let f = playerFrame, let c = cinema, let q = try? JSONSerialization.data(withJSONObject: [raw]), let a = String(data: q, encoding: .utf8) else { return }
        c.evaluateJavaScript("window.BalconyBridge&&BalconyBridge.onmessage&&BalconyBridge.onmessage({data:\(a)[0]});0", in: f, in: .page) { _ in }
    }
    private func desktop(_ w: WKWebView, _ on: Bool) { w.customUserAgent = on ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15" : nil }
    private func open(_ url: String, desktop on: Bool) {
        guard let u = URL(string: url), u.scheme == "https" else { return }
        let w = cinemaView(); playerFrame = nil; desktop(w, on); w.load(URLRequest(url: u)); relayout()
    }
    /// YouTube's official embedded player. It wants to know which app is showing it, hence the bundle-id address.
    private func embed(_ id: String, _ start: Int) {
        guard id.range(of: "^[\\w-]{6,15}$", options: .regularExpression) != nil else { return }
        let w = cinemaView(); playerFrame = nil; desktop(w, false)
        let me = "https://com.harshith.balcony"
        w.loadHTMLString("""
        <!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin">
        <style>html,body,iframe{margin:0;border:0;width:100%;height:100%;background:#000;overflow:hidden;display:block}</style>
        <iframe src="https://www.youtube.com/embed/\(id)?autoplay=1&playsinline=1&enablejsapi=1&rel=0&start=\(start)&origin=\(me)&widget_referrer=\(me)" allow="autoplay; encrypted-media; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
        """, baseURL: URL(string: me))
        relayout()
    }
    private func closeCinema() { watchers = []; playerFrame = nil; cinema?.configuration.userContentController.removeAllScriptMessageHandlers(); cinema?.stopLoading(); cinema?.removeFromSuperview(); cinema = nil; if wide { setWide(false) }; relayout() }

    // MARK: web view rules
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let u = a.request.url, scheme = u?.scheme ?? ""
        if w === ui { return decisionHandler(u?.host == uiHost || scheme == "about" ? .allow : .cancel) }
        // Stay on the website: ignore links that try to jump to another app.
        decisionHandler(["https", "about", "blob", "data"].contains(scheme) ? .allow : .cancel)
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if w === cinema, a.targetFrame == nil { w.load(a.request) }
        return nil
    }
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(w === ui && o.host == uiHost ? .grant : .deny)          // sites never get the mic or camera
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { if w === cinema { closeCinema(); toUi(["a": "crash"]) } else { w.reload() } }

    // MARK: layout
    private func setWide(_ on: Bool) {
        wide = on; side = false; setNeedsUpdateOfSupportedInterfaceOrientations()
        view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: on ? .landscape : .portrait)) { _ in }
        toUi(["a": "wide", "on": on])
    }
    override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); relayout() }
    private func relayout() {
        let i = view.safeAreaInsets, b = view.bounds, movie = cinema != nil && (mode == "browse" || mode == "watch"), th = theatre
        view.backgroundColor = th ? .black : hall
        stage.isHidden = !movie; chat.isHidden = !th; edge.frame = b
        if !th { subtitle.alpha = 0 }
        if th {
            let sw = min(340, b.width / 2), h = b.height - keyboard
            stage.frame = CGRect(x: i.left, y: 0, width: b.width - i.left - (side ? sw : i.right), height: b.height)
            ui.frame = CGRect(x: side ? b.width - sw : b.width * 2, y: 0, width: sw, height: h)          // moved away, not hidden: calls keep running
            chat.setTitle(side ? "Hide" : "Chat", for: .normal)
            chat.frame = CGRect(x: b.width - (side ? sw : i.right) - 72, y: b.midY - 19, width: 64, height: 38)
        } else {
            let bottom = max(i.bottom * 0.6, keyboard), h = b.height - i.top - bottom
            let top: CGFloat = !movie ? 0 : mode == "browse" ? max(h - 148, h / 3) : min(b.width * 9 / 16, h / 2)
            stage.frame = CGRect(x: 0, y: i.top, width: b.width, height: top)
            ui.frame = CGRect(x: 0, y: i.top + top, width: b.width, height: h - top)
        }
        cinema?.frame = stage.bounds
        setNeedsStatusBarAppearanceUpdate(); setNeedsUpdateOfHomeIndicatorAutoHidden()
    }

    // MARK: small joys
    private func showSubtitle(_ t: String) {
        subtitle.text = "  " + t + "  "; let s = subtitle.sizeThatFits(CGSize(width: view.bounds.width - 160, height: 100))
        subtitle.frame = CGRect(x: view.bounds.midX - s.width / 2 - 6, y: view.bounds.height - s.height - 40, width: s.width + 12, height: s.height + 10); subtitle.alpha = 1
        NSObject.cancelPreviousPerformRequests(withTarget: self, selector: #selector(hideSubtitle), object: nil); perform(#selector(hideSubtitle), with: nil, afterDelay: 4.8)
    }
    @objc private func hideSubtitle() { UIView.animate(withDuration: 0.3) { self.subtitle.alpha = 0 } }
    private func floatUp(_ e: String) {
        let area = stage.isHidden ? view.bounds : stage.frame, l = UILabel(); l.text = e; l.font = .systemFont(ofSize: 40); l.sizeToFit()
        l.center = CGPoint(x: area.minX + area.width * .random(in: 0.55...0.88), y: area.maxY - 34); view.addSubview(l)
        UIView.animate(withDuration: 2.3, delay: 0, options: .curveEaseOut) { l.center.y -= area.height * 0.7; l.alpha = 0 } completion: { _ in l.removeFromSuperview() }
    }
    private func glow(_ s: String) {
        beat?.invalidate(); beat = nil; edge.layer.removeAllAnimations()
        guard !s.isEmpty else { UIView.animate(withDuration: 0.35) { self.edge.alpha = 0 }; return }
        let both = s == "both"; edge.strong = both; edge.alpha = both ? 0.65 : 0.2
        UIView.animate(withDuration: both ? 0.42 : 0.9, delay: 0, options: [.autoreverse, .repeat]) { self.edge.alpha = both ? 1 : 0.55 }
        let tap = UIImpactFeedbackGenerator(style: both ? .heavy : .soft); tap.impactOccurred()
        if both { beat = Timer.scheduledTimer(withTimeInterval: 0.88, repeats: true) { _ in tap.impactOccurred(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.16) { tap.impactOccurred(intensity: 0.8) } } }
    }

    #if DEBUG
    /// Simulator test only: runs commands from a file so a script can drive the app.
    private func remoteControl() {
        guard let dir = ProcessInfo.processInfo.environment["BALCONY_TEST"] else { return }
        var seen = ""
        Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in
            guard let self, let t = try? String(contentsOfFile: dir + "/cmd.txt", encoding: .utf8), t != seen, let bar = t.firstIndex(of: "|"), let bar2 = t[t.index(after: bar)...].firstIndex(of: "|") else { return }
            seen = t; let n = String(t[..<bar]), who = t[t.index(after: bar)..<bar2], js = String(t[t.index(after: bar2)...])
            let done = { (r: Any?) in try? "\(n)|\(r.map { "\($0)" } ?? "nil")".write(toFile: dir + "/out.txt", atomically: true, encoding: .utf8) }
            if who == "ui" { self.ui.evaluateJavaScript(js) { r, e in done(r ?? e) } }
            else if let c = self.cinema { if let f = self.playerFrame { c.evaluateJavaScript(js, in: f, in: .page) { r in switch r { case .success(let v): done(v); case .failure(let e): done(e) } } } else { c.evaluateJavaScript(js) { r, e in done(r ?? e) } } }
            else { done("no cinema") }
        }
    }
    #endif
}

/// Soft light around the whole screen while friends hold together.
final class Edge: UIView {
    var strong = false { didSet { setNeedsLayout() } }
    private let sides: [CAGradientLayer] = (0..<4).map { _ in CAGradientLayer() }
    override init(frame: CGRect) { super.init(frame: frame); sides.forEach(layer.addSublayer) }
    required init?(coder: NSCoder) { fatalError() }
    override func layoutSubviews() {
        let w = bounds.width, h = bounds.height, d = min(w, h) * (strong ? 0.17 : 0.09)
        let blue = UIColor(red: 0.24, green: 0.48, blue: 1, alpha: 0.9), pink = UIColor(red: 1, green: 0.24, blue: 0.6, alpha: 0.9), violet = UIColor(red: 0.48, green: 0.25, blue: 0.95, alpha: 0.8)
        let set: [(CGRect, UIColor, CGPoint, CGPoint)] = [(CGRect(x: 0, y: 0, width: d, height: h), blue, CGPoint(x: 0, y: 0.5), CGPoint(x: 1, y: 0.5)), (CGRect(x: w - d, y: 0, width: d, height: h), pink, CGPoint(x: 1, y: 0.5), CGPoint(x: 0, y: 0.5)),
            (CGRect(x: 0, y: 0, width: w, height: d), violet, CGPoint(x: 0.5, y: 0), CGPoint(x: 0.5, y: 1)), (CGRect(x: 0, y: h - d, width: w, height: d), violet, CGPoint(x: 0.5, y: 1), CGPoint(x: 0.5, y: 0))]
        for (l, s) in zip(sides, set) { l.frame = s.0; l.colors = [s.1.cgColor, s.1.withAlphaComponent(0).cgColor]; l.startPoint = s.2; l.endPoint = s.3 }
    }
}
