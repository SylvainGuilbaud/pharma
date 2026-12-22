"""Generates the PNG diagrams of README.md.

Usage: python3 docs/pharma/generer_schemas.py   (French version: generer_schemas_fr.py)
Principle: HTML/SVG pages rendered to PNG (x2) by headless Google Chrome.
"""
import os, subprocess, tempfile

SUFFIXE = ""   # French version: "-fr" (generer_schemas_fr.py)

OUT = os.path.dirname(os.path.abspath(__file__))
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;color:#0b2545;background:#f4f7fb;position:relative;overflow:hidden}
.hdr{position:absolute;left:0;top:0;right:0;height:84px;background:linear-gradient(100deg,#0b2545,#13407a 60%,#1b6ca8);color:#fff;padding:18px 40px}
.hdr h1{font-size:28px;font-weight:700;letter-spacing:.2px}.hdr p{font-size:14px;opacity:.8;margin-top:5px}
.abs{position:absolute}
.card{position:absolute;background:#fff;border-radius:14px;box-shadow:0 2px 4px rgba(11,37,69,.08),0 8px 24px rgba(11,37,69,.08);overflow:hidden}
.card .top{height:6px}
.card .in{padding:14px 18px}
.card h3{font-size:17px;font-weight:700;display:flex;align-items:center;gap:10px}
.ic{width:34px;height:34px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;font-size:19px;flex:none}
.card ul{list-style:none;margin-top:10px}.card li{font-size:13.5px;line-height:1.35;color:#2b3d55;padding:3px 0 3px 16px;position:relative}
.card li:before{content:'';position:absolute;left:2px;top:10px;width:6px;height:6px;border-radius:50%;background:var(--c,#13a89e)}
.sub{font-size:12.5px;color:#5b6b82;margin-top:4px;font-weight:500}
.zone{position:absolute;border:2px dashed #1b6ca8;border-radius:20px;background:rgba(27,108,168,.05)}
.zt{position:absolute;font-size:15px;font-weight:700;color:#1b6ca8;letter-spacing:.4px}
.chip{display:inline-block;font-size:11.5px;font-weight:600;border-radius:20px;padding:3px 10px;margin:3px 4px 0 0}
.mono{font-family:'SF Mono',Menlo,monospace;font-size:12px;background:#eef2f8;border-radius:6px;padding:2px 6px;color:#14315c}
.pill{display:inline-flex;align-items:center;gap:6px;border-radius:10px;padding:9px 12px;font-size:12.5px;font-weight:600;line-height:1.25;text-align:center}
.lbl{position:absolute;font-size:12px;font-weight:700;background:#fff;border-radius:12px;padding:3px 10px;box-shadow:0 1px 4px rgba(11,37,69,.18);white-space:nowrap}
svg{position:absolute;left:0;top:0;overflow:visible}
"""
BLUE, TEAL, AMBER, ROSE, VIOLET, GREY, NAVY = "#2f6fed", "#13a89e", "#f4a62a", "#e0556b", "#7a5af8", "#8793a6", "#0b2545"
TINT = {BLUE: "#e5edff", TEAL: "#dff5f2", AMBER: "#fdf0d9", ROSE: "#fbe3e7", VIOLET: "#ece7ff", GREY: "#eceff4", NAVY: "#dde4ee"}


def card(x, y, w, h, titre, icone, col, lignes=(), sous="", extra=""):
    li = "".join(f"<li>{l}</li>" for l in lignes)
    ul = f"<ul style='--c:{col}'>{li}</ul>" if li else ""
    s = f"<div class='sub'>{sous}</div>" if sous else ""
    return (f"<div class='card' style='left:{x}px;top:{y}px;width:{w}px;height:{h}px'><div class='top' style='background:{col}'></div>"
            f"<div class='in'><h3><span class='ic' style='background:{TINT[col]}'>{icone}</span>{titre}</h3>{s}{ul}{extra}</div></div>")


def arrows(w, h, chemins):
    """chemins : (points, couleur, double)"""
    d = "<defs>" + "".join(
        f"<marker id='m{c[1:]}' viewBox='0 0 10 10' refX='8' refY='5' markerWidth='7' markerHeight='7' orient='auto-start-reverse'><path d='M0,0 L10,5 L0,10 z' fill='{c}'/></marker>"
        for c in {c for _, c, _ in chemins}) + "</defs>"
    p = ""
    for pts, c, dbl in chemins:
        path = "M" + " L".join(f"{x},{y}" for x, y in pts)
        p += f"<path d='{path}' fill='none' stroke='{c}' stroke-width='2.5' stroke-linejoin='round' marker-end='url(#m{c[1:]})'" + (f" marker-start='url(#m{c[1:]})'" if dbl else "") + "/>"
    return f"<svg width='{w}' height='{h}'>{d}{p}</svg>"


def lbl(x, y, t, col=NAVY):
    return f"<div class='lbl' style='left:{x}px;top:{y}px;color:{col};border:1.5px solid {col}'>{t}</div>"


def page(nom, w, h, titre, sous, corps):
    html = f"<!doctype html><meta charset=utf-8><style>{CSS}body{{width:{w}px;height:{h}px}}</style><body><div class='hdr'><h1>{titre}</h1><p>{sous}</p></div>{corps}</body>"
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, nom + ".html")
        open(f, "w", encoding="utf-8").write(html)
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                        f"--window-size={w},{h}", f"--screenshot={os.path.join(OUT, nom + SUFFIXE + '.png')}", "file://" + f],
                       check=True, capture_output=True)


# 1. Architecture ---------------------------------------------------------
c = ""
c += "<div class='zone' style='left:330px;top:112px;width:930px;height:760px'></div><div class='zt' style='left:355px;top:124px'>INTERSYSTEMS IRIS · NAMESPACE PHARMA · ONE SINGLE PLATFORM</div>"
c += card(30, 170, 260, 150, "Pharmacist portal", "💊", BLUE, ["Availability, prices, terms", "Orders and replenishment"], "Angular application")
c += card(30, 340, 260, 150, "Workflow portal", "✅", BLUE, ["Per-user worklist", "Approve / reject, Visual Trace"], "Angular application")
c += card(30, 510, 260, 150, "Mobile, customer service, chatbot", "📱", BLUE, ["B2B natural-language assistant", "Same REST APIs"], "Digital channels")
c += card(30, 700, 260, 150, "Swagger UI", "🧭", AMBER, ["Every API of the instance", "OpenAPI 3 · basic login"], "Port 4304")
piliers = [
    ("Applications", "🧩", AMBER, ["REST API <span class='mono'>/pharma/api</span>", "Catalogue, prices, stocks", "Orders, suggestions", "Validations, monitoring"], "API"),
    ("Interoperability", "🔀", TEAL, ["pyprod production (Python)", "4 channels: portal, mobile, EDI, phone", "Order, logistics, receipt BPs", "Business Operations"], "pyprod"),
    ("Multi-model storage", "🗄️", VIOLET, ["Relational and objects", "Columnar: lines, movements", "Vectors (B2B assistant)", "Globals / SQL / documents"], "multi-model"),
    ("Analytics", "📊", BLUE, ["Cubes PharmaVentes, PharmaStocks", "Real-time sync (triggers)", "Analyzer, MDX, listings", "Ready for DSW"], "DeepSee"),
]
for i, (t, ic, col, ls, s) in enumerate(piliers):
    c += card(355 + i * 225, 170, 210, 330, t, ic, col, ls, f"Pillar {i+1}")
c += card(355, 520, 440, 150, "Human workflow", "👥", ROSE, ["Tasks \"Validation commandes\" / \"Direction commerciale\"", "pyprod BP (1 level) and graphical BPL (2 levels)"], "EnsLib.Workflow")
c += card(815, 520, 420, 150, "Real-time simulators", "⚡", GREY, ["Orders on 4 channels", "Logistics progress, receipts, replenishment"], "pyprod")
c += card(355, 690, 880, 160, "Visual Trace · end-to-end traceability", "🔍", NAVY, ["Every order: API → BS → BP → human task → BO, in a single session", "Messages, queues, event logs: the whole human-workflow thread is visible"], "IRIS Management Portal")
c += card(1295, 170, 275, 150, "Subsidiaries' ERP", "🏭", GREY, ["Reference data, prices, terms"], "Third-party system (simulated)")
c += card(1295, 340, 275, 150, "Stocks and warehouses", "📦", GREY, ["5 branches, stocks, movements"], "Third-party system (simulated)")
c += card(1295, 510, 275, 150, "CRM and customer data", "🤝", GREY, ["58 pharmacies, negotiated discounts"], "Third-party system (simulated)")
c += card(1295, 700, 275, 150, "Transport and delivery", "🚚", GREY, ["Prepared, shipped, delivered"], "Third-party system (simulated)")
ar = [([(290, 245), (330, 245)], BLUE, True), ([(290, 415), (330, 415)], BLUE, True), ([(290, 585), (330, 585)], BLUE, True), ([(290, 775), (330, 775)], AMBER, True)]
ar += [([(1260, y), (1295, y)], GREY, True) for y in (245, 415, 585, 775)]
c += arrows(1600, 900, ar)
page("architecture", 1600, 900, "PHARMA · 4 technologies, one product", "Applications (API) · Interoperability · Multi-model storage · Analytics, on InterSystems IRIS", c)

# 2. Use cases ----------------------------------------------------------
cas = [
    ("1", "Smart pharmacist portal", "💊", BLUE, ["Availability per warehouse", "Negotiated prices and terms", "Orders in progress and statuses", "Replenishment suggestions (columnar query)", "Stock-out alerts"],
     ["GET /disponibilites", "GET /tarifs", "GET /commandes", "GET /suggestions"], "Available", TEAL),
    ("2", "B2B conversational assistant", "💬", VIOLET, ["Natural-language questions", "Vector search on products", "Calls the same APIs as the portal", "Answers on stock, prices and orders"],
     ["VECTOR + index HNSW", "GET /catalogue"], "Coming soon", AMBER),
    ("3", "Stock-out prevention", "🚨", ROSE, ["Continuous low-stock detection", "Automatic replenishment (receipt flow)", "Availability and lead times adapted in the portal", "Operations: sourcing search"],
     ["Cube PharmaStocks", "Flux logistique pyprod"], "Foundation available", TEAL),
]
c = ""
for i, (n, t, ic, col, ls, eps, st, scol) in enumerate(cas):
    x = 40 + i * 513
    chips = "".join(f"<span class='mono' style='margin:3px 4px 0 0;display:inline-block'>{e}</span>" for e in eps)
    extra = (f"<div style='margin-top:14px;font-size:12px;font-weight:700;color:#5b6b82'>ENTRY POINTS</div><div>{chips}</div>"
             f"<div style='margin-top:14px'><span class='chip' style='background:{TINT[scol]};color:{scol}'>● {st}</span></div>")
    c += card(x, 130, 480, 560, f"Case #{n} · {t}", ic, col, ls, "", extra)
    c += f"<div class='abs' style='left:{x+395}px;top:145px;font-size:92px;font-weight:800;color:{TINT[col]};line-height:1'>{n}</div>"
c += card(40, 720, 1520, 100, "One common foundation for the three cases", "🧱", NAVY, [], "", "<div class='sub' style='font-size:14px'>Synthetic data (231 products, 58 pharmacies, 5 branches, 24 months of history) · REST API · pyprod flows · real-time cubes · human workflow</div>")
page("cas-usage", 1600, 860, "The three use cases of the demo", "From the pharmacist portal to stock-out prevention", c)

# 3. Circuits -------------------------------------------------------------
def pill(txt, col, humain=False):
    bg = TINT[col]
    return f"<span class='pill' style='background:{bg};color:{col if not humain else ROSE};{'border:2px solid '+ROSE if humain else ''}'>{txt}</span>"

def fl(): return "<span style='color:#8793a6;font-size:18px;margin:0 4px'>›</span>"

def lane(y, titre, col, steps, sous, ic="➡️"):
    row = fl().join(steps)
    return card(620, y, 640, 190, titre, ic, col, [], sous, f"<div style='display:flex;align-items:center;margin-top:14px;flex-wrap:nowrap'>{row}</div>")

c = ""
c += card(40, 380, 220, 120, "POST /commandes", "📨", AMBER, [], "PHARMA REST API", "")
c += card(300, 340, 250, 200, "ApiBS · business rules", "⚖️", TEAL, ["Amount &gt; €3,000 excl. VAT", "Expensive product, cold chain", "Stock shortage"], "Basket analysis")
c += lane(130, "Simple order", TEAL, [pill("ApiBS", TEAL), pill("CommandeBP<br>(synchronous)", TEAL), pill("CommandeStoreBO", TEAL)], "No reason · immediate 201 response", "⚡")
c += lane(350, "One-level validation (pyprod)", ROSE, [pill("ValidationBP", ROSE), pill("👤 pharmacien.resp<br>Approves", ROSE, True), pill("CommandeBP", ROSE)], "Reason detected, under €10,000 · 202 response (pending validation)", "👤")
c += lane(570, "Two-level validation (graphical BPL)", VIOLET, [pill("BPL<br>DeuxNiveaux", VIOLET), pill("👤 Order<br>validation", ROSE, True), pill("👤 Sales<br>management", ROSE, True), pill("CommandeBP", VIOLET)], "Over €10,000 or circuit=bpl · 202 response", "🧬")
c += card(1330, 330, 230, 220, "Order created", "✅", NAVY, ["Stock reserved", "Cubes updated", "Visual Trace of the session"], "")
c += arrows(1600, 820, [
    ([(260, 440), (300, 440)], NAVY, False),
    ([(550, 440), (585, 440), (585, 225), (620, 225)], TEAL, False),
    ([(550, 440), (620, 440)], ROSE, False),
    ([(550, 440), (585, 440), (585, 665), (620, 665)], VIOLET, False),
    ([(1260, 225), (1295, 225), (1295, 410), (1330, 410)], TEAL, False),
    ([(1260, 440), (1330, 440)], ROSE, False),
    ([(1260, 665), (1295, 665), (1295, 470), (1330, 470)], VIOLET, False),
])
c += lbl(562, 270, "no reason", TEAL) + lbl(562, 462, "reason", ROSE) + lbl(556, 600, "&gt; €10,000", VIOLET)
page("circuits-validation", 1600, 820, "One order, three paths", "The path is chosen automatically by ApiBS according to the business rules", c)

# 4. Scénarios ------------------------------------------------------------
sc = [
    ("1", "Real time", "⚡", GREY, "The pyprod production is running: orders on 4 channels, statuses moving forward, receipts.", "Management Portal: Production, Messages"),
    ("2", "Analytics", "📊", BLUE, "The cubes move live. Cell detail: listing of the boxes sold.", "Analyzer : PharmaVentes, PharmaStocks"),
    ("3", "Simple order", "🛒", TEAL, "Paracetamol ×2: order created without a human, trace of a single session.", "Pharmacist portal · Visual Trace"),
    ("4", "1-level validation", "👤", ROSE, "Adalimumab ×3: 202 pending validation. pharmacien.resp approves, the order is created.", "Workflow portal · Visual Trace"),
    ("5", "2-level BPL", "🧬", VIOLET, "Adalimumab ×30: pharmacien.resp then direction.co. Graphical BPL process.", "BPL editor · Visual Trace"),
    ("6", "Every API", "🧭", AMBER, "Swagger UI: all the REST APIs of the instance, basic login.", "localhost:4304"),
]
c = ""
for i, (n, t, ic, col, d, outil) in enumerate(sc):
    r, k = divmod(i, 3)
    x, y = 40 + k * 513, 130 + r * 340
    extra = (f"<p style='font-size:14px;line-height:1.45;color:#2b3d55;margin-top:12px'>{d}</p>"
             f"<div style='margin-top:14px;font-size:12px;font-weight:700;color:#5b6b82'>TO SHOW</div><span class='chip' style='background:{TINT[col]};color:{col if col != GREY else NAVY};margin-left:0'>{outil}</span>")
    c += card(x, y, 480, 300, f"{t}", ic, col, [], f"Step {n}", extra)
    c += f"<div class='abs' style='left:{x+410}px;top:{y+18}px;font-size:70px;font-weight:800;color:{TINT[col]};line-height:1'>{n}</div>"
ar = []
for r in (0, 1):
    y = 130 + r * 340 + 150
    ar += [([(520, y), (553, y)], GREY, False), ([(1033, y), (1066, y)], GREY, False)]
c += arrows(1600, 840, ar)
c += card(40, 790, 1520, 0, "", "", NAVY) if False else ""
page("scenarios-demo", 1600, 810, "Demo scenarios", "Suggested path: from real time to the Visual Trace of the human workflow", c)
