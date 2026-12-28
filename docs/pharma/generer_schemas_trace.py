"""Génère les schémas PNG de visual-trace-sessions.md (session de Visual Trace partagée par une commande et ses changements de statut).

Usage : python3 docs/pharma/generer_schemas_trace.py   (génère visual-trace-*-fr.png et visual-trace-*.png, anglais)        Principe : pages HTML/SVG rendues en PNG (x2) par Google Chrome en mode headless.
"""
import os, subprocess, tempfile

OUT = os.path.dirname(os.path.abspath(__file__))
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
BLUE, TEAL, AMBER, ROSE, VIOLET, GREY, NAVY = "#2f6fed", "#13a89e", "#f4a62a", "#e0556b", "#7a5af8", "#8793a6", "#0b2545"
TINT = {BLUE: "#e5edff", TEAL: "#dff5f2", AMBER: "#fdf0d9", ROSE: "#fbe3e7", VIOLET: "#ece7ff", GREY: "#eceff4", NAVY: "#dde4ee"}

EN = {   # français -> anglais (appliqué au HTML avant rendu ; clés les plus longues d'abord)
    "Une commande = une session de Visual Trace": "One order = one Visual Trace session",
    "Du contrôle de fonds à la livraison : tous les messages de la commande portent le même SessionId": "From funds control to delivery: every message of the order carries the same SessionId",
    "t = 0 · création : la session 175817 naît ici": "t = 0 · creation: session 175817 is born here",
    "quelques dizaines de secondes plus tard · même session 175817 (forcée par LogistiqueBS)": "t + 40 s, + 80 s, ... · same session 175817 (forced by LogistiqueBS)",
    "Business Service : ouvre la session": "Business Service: opens the session",
    "enregistre %SessionId": "records %SessionId",
    "PortailBS (même appel)": "PortailBS (same call)",
    "après contrôle accepté": "after funds check accepted",
    "crée la commande · UPDATE Commande.Session = 175817": "creates the order · UPDATE Commande.Session = 175817",
    "timer · _SessionId = Commande.Session": "timer · _SessionId = Commande.Session",
    "StatutMsg · Reçue → Préparée": "StatutMsg · Received → Prepared",
    "met à jour le statut en base": "updates the status in the database",
    "même mécanisme, plus tard": "same mechanism, later",
    "StatutMsg · Préparée → Expédiée": "StatutMsg · Prepared → Shipped",
    "sortie de stock à l'expédition": "stock issue at shipping",
    "encore plus tard": "later still",
    "StatutMsg · Expédiée → Livrée": "StatutMsg · Shipped → Delivered",
    "statut Livrée": "status Delivered",
    "OPÉRATIONS": "OPERATIONS", "PROCESSUS": "PROCESSES",
    "Où est mémorisé le numéro de session": "Where the session number is stored",
    "En base (commande, journal des contrôles, tâches), dans la réponse de l'API et dans l'UI": "In the database (order, control journal, tasks), in the API response and in the UI",
    "Création de la session": "Session creation",
    "le Business Service reçoit l'entrée ; SessionId = 1er en-tête de message": "the Business Service receives the input; SessionId = first message header",
    "lu par l'hôte pyprod à chaque étape": "read by the pyprod host at each step",
    "écrit par CommandeStoreBO via creer_commande": "written by CommandeStoreBO via creer_commande",
    "écrit par Fin Journal controles (..%SessionId)": "written by Fin Journal controles (..%SessionId)",
    "Tâche Workflow · colonne Session": "Workflow task · Session column",
    "tâches de validation humaine": "human validation tasks",
    "Réponse API : session + traceUrl": "API response: session + traceUrl",
    "201 Reçue · 202 En validation · 422 Rejetée": "201 Received · 202 In validation · 422 Rejected",
    "Page « Nouvelle commande »": "“New order” page",
    "lien 🔍 Ouvrir le Visual Trace": "🔍 Open the Visual Trace link",
    "Liste de travail · scénarios": "Worklist · scenarios",
    "lien Visual Trace de chaque tâche": "Visual Trace link for each task",
    "Cube PharmaControles · supervision": "PharmaControles cube · monitoring",
    "retrouver la trace d'un rejet": "find the trace of a rejection",
    "relit Commande.Session et force _SessionId": "re-reads Commande.Session and forces _SessionId",
    "chaque changement de statut, dans la session d'origine": "each status change, in the original session",
    "la même page pour tous les messages": "the same page for all messages",
    "Sans session connue": "No known session",
    "Les commandes de l'historique (Seed) ont": "Historical orders (Seed) have",
    ": chaque changement de statut ouvre alors une nouvelle trace.": ": each status change then opens a new trace.",
    "Les changements de statut dans la même trace": "Status changes in the same trace",
    "LogistiqueBS relit la session mémorisée en base et l'impose à chaque StatutMsg": "LogistiqueBS re-reads the session stored in the database and imposes it on each StatutMsg",
    "Timer": "Timer",
    "Séquence chronologique d'une commande": "Chronological sequence of an order",
    "De la création de la session à la livraison : chaque flèche est un message du même SessionId": "From session creation to delivery: every arrow is a message of the same SessionId",
    "1 · Session ouverte": "1 · Session opened", "2 · Contrôle de fonds": "2 · Funds control", "3 · Enregistrement": "3 · Recording", "4 · Logistique": "4 · Logistics",
    "Portail / API": "Portal / API", "Pharma.BPL.ControleFonds": "Pharma.BPL.ControleFonds", "Fin (5 opérations)": "Fin (5 operations)", "Table Pharma.Commande": "Pharma.Commande table",
    "POST /commandes": "POST /commandes", "la session 175817 naît (SessionId)": "session 175817 is born (SessionId)",
    "Req · SendRequestSync": "Req · SendRequestSync",
    "Comptes, Budget, Trésorerie, Engagement": "Accounts, Budget, Treasury, Commitment",
    "Journal contrôles : Controle.Session = 175817": "Control journal: Controle.Session = 175817",
    "Rep : acceptée (rejet : fin, 422)": "Rep: accepted (if rejected: stop, 422 + traceUrl)",
    "CommandeMsg · SendRequestSync": "CommandeMsg · SendRequestSync",
    "INSERT Commande + UPDATE Session = 175817": "INSERT Commande + UPDATE Session = 175817",
    "CommandeResult": "CommandeResult",
    "201 : commande, session, traceUrl": "201: order, session, traceUrl",
    "~20 s plus tard · timer de logistique (toutes les 20 s)": "~20 s later · logistics timer (every 20 s)",
    "~30 s plus tard · même cycle, Préparée → Expédiée (+ sortie de stock)": "~30 s later · same cycle, Prepared → Shipped (+ stock issue)",
    "~60 s plus tard · même cycle, Expédiée → Livrée": "~60 s later · same cycle, Shipped → Delivered",
    "SELECT commandes dues + Session": "SELECT orders due + Session", "liste : commande, de, vers, session": "list: order, from, to, session",
    "StatutMsg Reçue → Préparée": "StatutMsg Received → Prepared",
    "UPDATE Statut = Préparée": "UPDATE Status = Prepared",
    "StatutMsg Préparée → Expédiée": "StatutMsg Prepared → Shipped", "UPDATE Statut = Expédiée": "UPDATE Status = Shipped",
    "StatutMsg Expédiée → Livrée": "StatutMsg Shipped → Delivered", "UPDATE Statut = Livrée": "UPDATE Status = Delivered",
    "Les trois dernières phases réutilisent la session mémorisée : LogistiqueBS impose _SessionId avant chaque envoi": "The last phases reuse the stored session: LogistiqueBS imposes _SessionId before each send",

    "LogistiqueAdapter appelle LogistiqueBS toutes les 20 s": "LogistiqueAdapter calls LogistiqueBS every 20 s",
    "Commandes dues": "Orders due",
    "flow.commandes_a_avancer() : de, vers, session par commande": "flow.commandes_a_avancer(): from, to, session per order",
    "Forcer la session": "Force the session",
    "StatutMsg en synchrone": "Synchronous StatutMsg",
    "Remise à zéro": "Reset",
    "après la boucle": "after the loop",
    "VIE D'UNE COMMANDE (délais moyens, vitesse 1)": "LIFE OF AN ORDER (speed 1)",
    ">Reçue<": ">Received<", ">Préparée<": ">Prepared<", ">Expédiée<": ">Shipped<", ">Livrée<": ">Delivered<",
    "t = 0 · Visual Trace créée (contrôle de fonds, CommandeMsg)": "t = 0 · Visual Trace created (funds check, CommandeMsg)",
    "+ ~20 s · StatutMsg": "+ ~20 s · StatutMsg", "+ ~30 s · StatutMsg + sortie de stock": "+ ~30 s · StatutMsg + stock issue",
    "même Session ID de bout en bout": "same Session ID end to end",
    "Pourquoi forcer la session ?": "Why force the session?",
    "Le timer de logistique n'a aucun lien avec le portail : sans cela, chaque passage ouvrirait une nouvelle trace. En réécrivant": "The logistics timer has no link with the portal: without this, each pass would open a new trace. By rewriting",
    ", les messages se rattachent à la trace de la commande.": ", the messages attach to the order's trace.",
    "Pourquoi la remise à zéro ?": "Why the reset?",
    "Le service est réutilisé par le timer : sans": "The service is reused by the timer: without",
    ", un message suivant sans lien avec la commande resterait rattaché à la dernière session traitée.": ", a later message unrelated to the order would stay attached to the last session processed.",
}
LANG = "fr"
SUF = "-fr"
CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;color:#0b2545;background:#f4f7fb;position:relative;overflow:hidden}
.hdr{position:absolute;left:0;top:0;right:0;height:84px;background:linear-gradient(100deg,#0b2545,#13407a 60%,#1b6ca8);color:#fff;padding:18px 40px}
.hdr h1{font-size:28px;font-weight:700}.hdr p{font-size:14px;opacity:.8;margin-top:5px}
.abs{position:absolute}
.box{position:absolute;border-radius:12px;padding:8px 10px;font-size:13px;font-weight:600;text-align:center;line-height:1.25;display:flex;align-items:center;justify-content:center;flex-direction:column}
.box small{font-weight:500;font-size:11px;opacity:.85;margin-top:2px}
.card{position:absolute;background:#fff;border-radius:14px;box-shadow:0 2px 4px rgba(11,37,69,.08),0 8px 24px rgba(11,37,69,.08);padding:14px 18px;font-size:13.5px;line-height:1.4;color:#2b3d55}
.card h3{font-size:16px;color:#0b2545;margin-bottom:6px}
.mono{font-family:'SF Mono',Menlo,monospace;font-size:12px;background:#eef2f8;border-radius:6px;padding:2px 6px;color:#14315c}
.col{position:absolute;font-size:14px;font-weight:700;color:#1b6ca8;text-align:center;letter-spacing:.4px}
.num{position:absolute;width:24px;height:24px;border-radius:50%;background:#0b2545;color:#fff;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center}
.lbl{position:absolute;font-size:12px;font-weight:700;background:#fff;border-radius:12px;padding:3px 10px;box-shadow:0 1px 4px rgba(11,37,69,.18);white-space:nowrap}
svg{position:absolute;left:0;top:0;overflow:visible}
"""

def page(nom, w, h, titre, sous, corps):
    cible = os.path.join(OUT, nom + SUF + ".png")
    html = f"<!doctype html><meta charset=utf-8><style>{CSS}body{{width:{w}px;height:{h}px}}</style><body><div class='hdr'><h1>{titre}</h1><p>{sous}</p></div>{corps}</body>"
    if LANG == "en":
        for k in sorted(EN, key=len, reverse=True): html = html.replace(k, EN[k])
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, nom + ".html"); open(f, "w", encoding="utf-8").write(html)
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2", f"--window-size={w},{h}",
                        f"--screenshot={cible}", "file://" + f], capture_output=True)    # Chrome peut sortir en code 2 (watchdog) après avoir écrit l'image
    assert os.path.exists(cible) and os.path.getsize(cible) > 5000, cible

def box(x, y, w, h, t, col, sub=""):
    return f"<div class='box' style='left:{x}px;top:{y}px;width:{w}px;height:{h}px;background:{TINT[col]};color:{col if col not in (AMBER, GREY) else NAVY};border:2px solid {col}'>{t}{'<small>'+sub+'</small>' if sub else ''}</div>"

def arrows(w, h, chemins):
    d = "<defs>" + "".join(f"<marker id='m{c[1:]}' viewBox='0 0 10 10' refX='8' refY='5' markerWidth='7' markerHeight='7' orient='auto-start-reverse'><path d='M0,0 L10,5 L0,10 z' fill='{c}'/></marker>" for c in {c for _, c, _ in chemins}) + "</defs>"
    p = ""
    for pts, c, dash in chemins:
        p += f"<path d='M" + " L".join(f"{x},{y}" for x, y in pts) + f"' fill='none' stroke='{c}' stroke-width='2.5' stroke-linejoin='round'{' stroke-dasharray=\"7 5\"' if dash else ''} marker-end='url(#m{c[1:]})'/>"
    return f"<svg width='{w}' height='{h}'>{d}{p}</svg>"

def schemas():
    # 1. La trace d'une commande : une seule session, du portail à la livraison -------------------------------------------------------------
    c = ""
    cols = [("SERVICES", 40, 420), ("PROCESSUS", 500, 560), ("OPÉRATIONS", 1100, 440)]
    for t, x, w in cols:
        c += f"<div class='abs' style='left:{x}px;top:112px;width:{w}px;height:720px;background:#fff;border:2px dashed #c3cfe0;border-radius:16px'></div><div class='col' style='left:{x}px;top:122px;width:{w}px'>{t}</div>"
    c += "<div class='abs' style='left:30px;top:170px;width:1520px;height:290px;border:3px solid #2f6fed;border-radius:18px;background:rgba(47,111,237,.05)'></div>"
    c += "<div class='lbl' style='left:44px;top:158px;color:#2f6fed;border:1.5px solid #2f6fed'>t = 0 · création : la session 175817 naît ici</div>"
    c += "<div class='abs' style='left:30px;top:520px;width:1520px;height:290px;border:3px solid #7a5af8;border-radius:18px;background:rgba(122,90,248,.05)'></div>"
    c += "<div class='lbl' style='left:44px;top:508px;color:#7a5af8;border:1.5px solid #7a5af8'>quelques dizaines de secondes plus tard · même session 175817 (forcée par LogistiqueBS)</div>"
    c += box(70, 200, 330, 70, "PharmaFlux.PortailBS", BLUE, "Business Service : ouvre la session")
    c += box(540, 200, 220, 70, "Pharma.BPL.ControleFonds", VIOLET, "Req · SendRequestSync")
    c += box(1130, 190, 180, 44, "Fin Comptes clients", TEAL); c += box(1330, 190, 180, 44, "Fin Budget global", TEAL)
    c += box(1130, 245, 180, 44, "Fin Tresorerie", TEAL); c += box(1330, 245, 180, 44, "Fin Engagement", TEAL)
    c += box(1230, 300, 180, 44, "Fin Journal controles", TEAL, "enregistre %SessionId")
    c += box(70, 370, 330, 70, "PortailBS (même appel)", BLUE, "après contrôle accepté")
    c += box(800, 370, 240, 70, "PharmaFlux.CommandeBP", VIOLET, "CommandeMsg · SendRequestSync")
    c += box(1130, 370, 380, 70, "CommandeStoreBO", TEAL, "crée la commande · UPDATE Commande.Session = 175817")
    c += box(70, 560, 330, 70, "PharmaFlux.LogistiqueBS", AMBER, "timer · _SessionId = Commande.Session")
    c += box(540, 560, 240, 70, "PharmaFlux.LogistiqueBP", VIOLET, "StatutMsg · Reçue → Préparée")
    c += box(1130, 560, 380, 70, "LogistiqueBO", TEAL, "met à jour le statut en base")
    c += box(70, 660, 330, 70, "LogistiqueBS", AMBER, "même mécanisme, plus tard")
    c += box(540, 660, 240, 70, "LogistiqueBP", VIOLET, "StatutMsg · Préparée → Expédiée")
    c += box(1130, 660, 380, 70, "LogistiqueBO", TEAL, "sortie de stock à l'expédition")
    c += box(70, 745, 330, 50, "LogistiqueBS", AMBER, "encore plus tard")
    c += box(540, 745, 240, 50, "LogistiqueBP", VIOLET, "StatutMsg · Expédiée → Livrée")
    c += box(1130, 745, 380, 50, "LogistiqueBO", TEAL, "statut Livrée")
    ar = [([(400, 235), (540, 235)], BLUE, False), ([(760, 225), (1130, 212)], VIOLET, False), ([(760, 240), (1130, 267)], VIOLET, False),
          ([(760, 255), (1230, 322)], VIOLET, False),
          ([(400, 405), (800, 405)], BLUE, False), ([(1040, 405), (1130, 405)], VIOLET, False),
          ([(400, 595), (540, 595)], AMBER, False), ([(780, 595), (1130, 595)], VIOLET, False),
          ([(400, 695), (540, 695)], AMBER, False), ([(780, 695), (1130, 695)], VIOLET, False),
          ([(400, 770), (540, 770)], AMBER, False), ([(780, 770), (1130, 770)], VIOLET, False)]
    c += arrows(1600, 860, ar)
    page("visual-trace-session", 1600, 860, "Une commande = une session de Visual Trace", "Du contrôle de fonds à la livraison : tous les messages de la commande portent le même SessionId", c)

    # 2. Où le numéro de session est mémorisé et utilisé -----------------------------------------------------------------------------------
    c = ""
    c += box(60, 140, 360, 90, "Création de la session", BLUE, "le Business Service reçoit l'entrée ; SessionId = 1er en-tête de message")
    c += box(60, 290, 360, 80, "self.iris_host_object._SessionId", NAVY, "lu par l'hôte pyprod à chaque étape")
    c += box(540, 140, 420, 80, "Pharma.Commande.Session", VIOLET, "écrit par CommandeStoreBO via creer_commande")
    c += box(540, 250, 420, 80, "Pharma.Fin.Controle.Session", VIOLET, "écrit par Fin Journal controles (..%SessionId)")
    c += box(540, 360, 420, 80, "Tâche Workflow · colonne Session", VIOLET, "tâches de validation humaine")
    c += box(1080, 130, 440, 80, "Réponse API : session + traceUrl", TEAL, "201 Reçue · 202 En validation · 422 Rejetée")
    c += box(1080, 240, 440, 80, "Page « Nouvelle commande »", TEAL, "lien 🔍 Ouvrir le Visual Trace")
    c += box(1080, 350, 440, 80, "Liste de travail · scénarios", TEAL, "lien Visual Trace de chaque tâche")
    c += box(1080, 460, 440, 80, "Cube PharmaControles · supervision", TEAL, "retrouver la trace d'un rejet")
    c += box(540, 500, 420, 80, "LogistiqueBS (timer)", AMBER, "relit Commande.Session et force _SessionId")
    c += box(540, 620, 420, 80, "StatutMsg → LogistiqueBP → BO", AMBER, "chaque changement de statut, dans la session d'origine")
    c += box(60, 500, 360, 80, "EnsPortal.VisualTrace.zen?SESSIONID=…", NAVY, "la même page pour tous les messages")
    ar = [([(420, 185), (540, 175)], BLUE, False), ([(420, 195), (540, 285)], BLUE, False), ([(420, 205), (540, 395)], BLUE, False),
          ([(960, 175), (1080, 170)], VIOLET, False), ([(960, 285), (1080, 280)], VIOLET, False), ([(960, 395), (1080, 390)], VIOLET, False), ([(960, 285), (1080, 500)], VIOLET, False),
          ([(750, 580), (750, 620)], AMBER, False),
          ([(960, 175), (1000, 175), (1000, 540), (960, 540)], AMBER, True),
          ([(540, 540), (420, 540)], NAVY, False)]
    c += arrows(1600, 760, ar)
    c += "<div class='card' style='left:60px;top:620px;width:420px'><h3>Sans session connue</h3>Les commandes de l'historique (Seed) ont <span class='mono'>Session = 0</span> : chaque changement de statut ouvre alors une nouvelle trace.</div>"
    page("visual-trace-memorisation", 1600, 760, "Où est mémorisé le numéro de session", "En base (commande, journal des contrôles, tâches), dans la réponse de l'API et dans l'UI", c)

    # 3. Le rejeu de la session par la logistique ------------------------------------------------------------------------------------------
    c = ""
    etapes = [("1", "Timer", "LogistiqueAdapter appelle LogistiqueBS toutes les 20 s", AMBER),
              ("2", "Commandes dues", "flow.commandes_a_avancer() : de, vers, session par commande", BLUE),
              ("3", "Forcer la session", "host._SessionId = str(c[\"session\"])", ROSE),
              ("4", "StatutMsg en synchrone", "flow.sync_call(self, cible, StatutMsg(...))", VIOLET),
              ("5", "Remise à zéro", "host._SessionId = \"\" après la boucle", GREY)]
    for i, (n, t, d, col) in enumerate(etapes):
        x = 40 + i * 305
        c += box(x, 150, 270, 130, f"<b>{t}</b>", col, d)
        c += f"<div class='num' style='left:{x-6}px;top:140px'>{n}</div>"
    c += arrows(1600, 520, [([(310, 215), (345, 215)], NAVY, False), ([(615, 215), (650, 215)], NAVY, False), ([(920, 215), (955, 215)], NAVY, False), ([(1225, 215), (1260, 215)], NAVY, False)])
    # chronologie des statuts
    c += "<div class='col' style='left:40px;top:320px;width:300px;text-align:left'>VIE D'UNE COMMANDE (délais moyens, vitesse 1)</div>"
    st = [("Reçue", BLUE, "t = 0 · Visual Trace créée (contrôle de fonds, CommandeMsg)"), ("Préparée", TEAL, "+ ~20 s · StatutMsg"), ("Expédiée", VIOLET, "+ ~30 s · StatutMsg + sortie de stock"), ("Livrée", AMBER, "+ ~60 s · StatutMsg")]
    for i, (s, col, d) in enumerate(st):
        x = 60 + i * 370
        c += box(x, 360, 220, 60, s, col)
        c += f"<div class='abs' style='left:{x}px;top:428px;width:300px;font-size:12.5px;color:#2b3d55'>{d}</div>"
    c += arrows(1600, 520, [([(280, 390), (430, 390)], NAVY, False), ([(650, 390), (800, 390)], NAVY, False), ([(1020, 390), (1170, 390)], NAVY, False)])
    c += "<div class='abs' style='left:40px;top:500px;width:1500px;height:8px;border-radius:4px;background:linear-gradient(90deg,#2f6fed,#13a89e,#7a5af8,#f4a62a)'></div>"
    c += "<div class='lbl' style='left:520px;top:488px;color:#0b2545;border:1.5px solid #0b2545'>même Session ID de bout en bout</div>"
    c += "<div class='card' style='left:40px;top:540px;width:740px'><h3>Pourquoi forcer la session ?</h3>Le timer de logistique n'a aucun lien avec le portail : sans cela, chaque passage ouvrirait une nouvelle trace. En réécrivant <span class='mono'>_SessionId</span>, les messages se rattachent à la trace de la commande.</div>"
    c += "<div class='card' style='left:800px;top:540px;width:740px'><h3>Pourquoi la remise à zéro ?</h3>Le service est réutilisé par le timer : sans <span class='mono'>_SessionId = \"\"</span>, un message suivant sans lien avec la commande resterait rattaché à la dernière session traitée.</div>"
    page("visual-trace-logistique", 1600, 700, "Les changements de statut dans la même trace", "LogistiqueBS relit la session mémorisée en base et l'impose à chaque StatutMsg", c)


    # 4. Diagramme de séquence chronologique ---------------------------------------------------------------------------------------------
    c = ""
    X = [130, 330, 540, 760, 970, 1170, 1370, 1570, 1790]      # centres des lignes de vie
    noms = [("Portail / API", NAVY, ""), ("PharmaFlux.PortailBS", BLUE, "service"), ("Pharma.BPL.ControleFonds", VIOLET, "process"), ("Fin (5 opérations)", TEAL, "operations"),
            ("PharmaFlux.CommandeBP", VIOLET, "process"), ("CommandeStoreBO", TEAL, "operation"), ("Table Pharma.Commande", GREY, "base"), ("LogistiqueBS", AMBER, "service · timer"), ("LogistiqueBP / BO", VIOLET, "process · operation")]
    NB = 22   # lignes de la séquence (voir ci-dessous)
    HAUT = 215 + 64 * 19 + 44 * 3 + 130
    for x, (t, col, sub) in zip(X, noms):
        c += box(x - 90, 110, 180, 62, t, col, sub)
        c += f"<div class='abs' style='left:{x-1}px;top:172px;width:0;height:{HAUT-172}px;border-left:2px dashed #b9c6da'></div>"
    PH = {1: BLUE, 2: VIOLET, 3: TEAL, 4: AMBER}
    # (phase, de, vers, libellé, retour ?, numéro)
    y = 215; DY = 64; n = 0; fl = []
    def msg(ph, a, b, texte, retour=False, auto=False):
        global y
        pass
    lignes = [
        (1, 0, 1, "POST /commandes", False), (1, 1, 1, "la session 175817 naît (SessionId)", "auto"),
        (2, 1, 2, "Req · SendRequestSync", False), (2, 2, 3, "Comptes, Budget, Trésorerie, Engagement", False), (2, 2, 3, "Journal contrôles : Controle.Session = 175817", False),
        (2, 2, 1, "Rep : acceptée (rejet : fin, 422)", True),
        (3, 1, 4, "CommandeMsg · SendRequestSync", False), (3, 4, 5, "CommandeMsg", False), (3, 5, 6, "INSERT Commande + UPDATE Session = 175817", False),
        (3, 5, 1, "CommandeResult", True), (3, 1, 0, "201 : commande, session, traceUrl", True),
        ("sep", "~20 s plus tard · timer de logistique (toutes les 20 s)"),
        (4, 7, 6, "SELECT commandes dues + Session", False), (4, 6, 7, "liste : commande, de, vers, session", True), (4, 7, 8, "StatutMsg Reçue → Préparée", False), (4, 8, 6, "UPDATE Statut = Préparée", False),
        ("sep", "~30 s plus tard · même cycle, Préparée → Expédiée (+ sortie de stock)"),
        (4, 7, 8, "StatutMsg Préparée → Expédiée", False), (4, 8, 6, "UPDATE Statut = Expédiée", False),
        ("sep", "~60 s plus tard · même cycle, Expédiée → Livrée"),
        (4, 7, 8, "StatutMsg Expédiée → Livrée", False), (4, 8, 6, "UPDATE Statut = Livrée", False),
    ]
    chem = []; txt = ""; num = 0
    for l in lignes:
        if l[0] == "sep":
            txt += f"<div class='abs' style='left:40px;top:{y-12}px;width:1860px;height:26px;background:#e8edf5;border-radius:13px;font-size:12.5px;font-weight:700;color:#5b6b82;text-align:center;line-height:26px'>{l[1]}</div>"
            y += 44
            continue
        ph, a, b, t, ret = l
        col = PH[ph]
        num += 1
        if ret == "auto":
            xa = X[a]
            txt += f"<div class='abs' style='left:{xa+10}px;top:{y-16}px;padding:3px 10px;border-radius:8px;border:2px solid {col};background:{TINT[col]};color:{col};font-size:12px;font-weight:700'>{t}</div>"
        else:
            xa, xb = X[a], X[b]
            if a == 7 and b == 6 and ret is False:
                pass
            sens = 1 if xb > xa else -1
            chem.append(([(xa + 5 * sens, y), (xb - 5 * sens, y)], col, bool(ret)))
            lx = min(xa, xb) + 12
            wl = abs(xb - xa) - 24
            txt += f"<div class='abs' style='left:{(min(xa, xb) + max(xa, xb)) / 2}px;top:{y-27}px;transform:translateX(-50%);white-space:nowrap;background:#f4f7fb;padding:0 6px;font-size:12px;font-weight:700;color:{col}'>{t}</div>"
        txt += f"<div class='num' style='left:{X[a]-12 if ret != 'auto' else X[a]-12}px;top:{y-12}px;background:{col}'>{num}</div>"
        y += DY
    c += txt
    c += arrows(1920, HAUT, chem)
    # légende
    lx = 40
    for ph, (lib, col) in enumerate([("1 · Session ouverte", BLUE), ("2 · Contrôle de fonds", VIOLET), ("3 · Enregistrement", TEAL), ("4 · Logistique", AMBER)]):
        c += f"<div class='abs' style='left:{lx}px;top:{HAUT-70}px;padding:6px 14px;border-radius:10px;border:2px solid {col};background:{TINT[col]};color:{col if col != AMBER else NAVY};font-size:13px;font-weight:700'>{lib}</div>"
        lx += 250
    c += "<div class='abs' style='left:1040px;top:%dpx;width:860px;font-size:12.5px;color:#2b3d55'>Les trois dernières phases réutilisent la session mémorisée : LogistiqueBS impose _SessionId avant chaque envoi</div>" % (HAUT - 66)
    page("visual-trace-sequence", 1920, HAUT, "Séquence chronologique d'une commande", "De la création de la session à la livraison : chaque flèche est un message du même SessionId", c)


for LANG, SUF in (('fr', '-fr'), ('en', '')):
    schemas()
