"""Interactive product demonstrations (fictional data, run entirely in the browser).

Sequencing attributes, read by assets/site.js:
  data-at="ms"     element appears at this time while the demo plays
  data-until="ms"  transient element (typing dots, "Extracting…"): only visible while playing
  data-active="ms" / data-done="ms"   step states for timelines
  data-count="N"   number counts up from 0 when it appears
  data-action      button the visitor can press; shows data-done-label (nothing is sent)
Without JavaScript, or with reduced motion, the final state is rendered as-is: every demo is
understandable as a still."""
from art import icon


def bubble(side: str, text: str, time: str, at: int, cls: str = "") -> str:
    return f'<div class="msg msg-{side} {cls}" data-at="{at}"><p>{text}</p><time>{time}</time></div>'


def typing(at: int, until: int, side: str = "in") -> str:
    return f'<div class="msg msg-{side} msg-typing" data-at="{at}" data-until="{until}" aria-hidden="true"><span></span><span></span><span></span></div>'


def frame(pid: str, body: str, duration: int, label: str = "Illustrative demo · fictional data") -> str:
    return (f'<figure class="demo demo-{pid}" data-demo data-duration="{duration}" id="demo" aria-label="Animated demonstration with fictional data">'
            f'{body}<figcaption class="demo-foot"><span>{label}</span>'
            f'<button type="button" class="demo-replay" data-replay>{icon("replay", 15)}<span>Replay</span></button></figcaption></figure>')


def row(ic: str, k: str, v: str, at: int, vcls: str = "") -> str:
    return f'<div class="kv" data-at="{at}">{icon(ic, 18)}<span class="k">{k}</span><span class="v {vcls}">{v}</span></div>'


def step(ic: str, label: str, active: int, done: int) -> str:
    return f'<li class="tl-step" data-active="{active}" data-done="{done}"><span class="tl-dot">{icon("tick", 13)}</span>{icon(ic, 17)}<span>{label}</span></li>'


REVENUE = frame("revenue", f"""
<div class="rv-grid">
  <ol class="tl" aria-label="What the agent does">
    {step("search", "Analyzing customer base", 0, 1300)}
    {step("users", "Inactive customers identified", 1300, 3600)}
    {step("megaphone", "Campaign prepared", 3600, 7200)}
    {step("calendar", "Ready for review", 7200, 9000)}
  </ol>
  <div class="rv-mid">
    <div class="seg" data-at="1300"><span class="seg-ic">{icon("users", 22)}</span><div><div class="eyebrow">Segment</div>
      <b><span data-count="248">248</span> eligible customers</b><small>Inactive for 30+ days · consented to WhatsApp</small></div></div>
    <div class="eyebrow wa-label" data-at="3600">Campaign preview (WhatsApp)</div>
    {typing(3800, 5200)}
    <div class="msg msg-wa" data-at="5200"><p>Hi, Ana! 💚 We miss you. Get 15% off your next order with code <b>BACK15</b>.</p><time>10:24 ✓✓</time></div>
  </div>
  <div class="rv-side">
    {row("users", "Target audience", "248 customers", 7200)}
    {row("tag", "Discount", "15% · BACK15", 7500)}
    {row("coins", "Estimated sending cost", "$15.50", 7800)}
    {row("calendar", "Scheduled", "Tomorrow, 10:00 AM · weekly", 8100)}
    <button type="button" class="btn btn-dark btn-block" data-at="8600" data-action data-done-label="Reviewed · nothing was sent (demo)">Review campaign {icon("arrowUpRight", 16)}</button>
  </div>
</div>
<p class="demo-note">Prepared by the agent or built by you as a bulk campaign. Saved segments, scheduled and recurring sends. Nothing goes out without your approval.</p>""", 10000)

SUPPORT = frame("support", f"""
<div class="sp-grid">
  <div class="chat">
    <div class="chat-head"><span class="live"></span><div><b>Conversation #45871</b><small><span data-until="7600">Active · AI response</span><span data-at="7600">Active · Human handoff</span></small></div>
      <span class="chip" data-until="7600">AI responding</span><span class="chip chip-warm" data-at="7600">{icon("team", 14)} Handoff in progress</span></div>
    <div class="chat-body">
      {bubble("out", "Where is my order?", "10:24", 300)}
      {typing(1100, 2300, "in")}
      <div class="msg msg-in msg-agent" data-at="2300"><span class="av">{icon("sparkle", 16)}</span><p>Your order is on the way. It should arrive today by 3 PM.</p><time>10:24</time></div>
      {bubble("out", "Can I change the delivery address?", "10:27", 4300)}
      {typing(5200, 6600, "in")}
      <div class="handoff" data-at="6600"><span class="av av-warm">{icon("user", 16)}</span><div><b>Human handoff</b><p>I’m transferring you to a team member who can update the delivery address.</p></div><time>10:27</time></div>
      <div class="joining" data-at="8200"><span class="dots"><i></i><i></i><i></i></span>Ana (Support team) is joining the conversation…</div>
    </div>
  </div>
  <aside class="side-card">
    <div class="side-title">{icon("box", 19)} Order information</div>
    <dl class="dl">
      <div><dt>Order</dt><dd>#10423</dd></div>
      <div><dt>Status</dt><dd><span class="pill">In transit</span></dd></div>
      <div><dt>Estimated delivery</dt><dd>Today, 3 PM</dd></div>
      <div><dt>Current address</dt><dd>123 Maple St.</dd></div>
    </dl>
    <div class="side-sub">Conversation status</div>
    <ol class="tl tl-compact">
      <li class="tl-step" data-active="2300" data-done="4300"><span class="tl-dot">{icon("tick", 13)}</span><span>AI response</span></li>
      <li class="tl-step" data-active="5200" data-done="7600"><span class="tl-dot">{icon("tick", 13)}</span><span>Handoff to human</span></li>
      <li class="tl-step tl-current" data-active="8200"><span class="tl-dot">{icon("tick", 13)}</span><span>In progress with Ana</span></li>
    </ol>
  </aside>
</div>""", 9400)

SALES = frame("sales", f"""
<div class="sl-grid">
  <div class="chat chat-plain">
    <div class="chat-body">
      <div class="msg msg-in msg-person" data-at="300"><span class="av">{icon("user", 16)}</span><p>I’m interested in a weekly meal plan.</p><time>10:24</time></div>
      <div class="msg msg-in msg-agent" data-at="1800"><span class="av">{icon("sparkle", 16)}</span><p>Great! Are you looking for five meals per week or a monthly subscription?</p><time>10:24</time></div>
      <div class="msg msg-in msg-person" data-at="3600"><span class="av">{icon("user", 16)}</span><p>Five meals per week.</p><time>10:25</time></div>
      <div class="msg msg-in msg-agent" data-at="7400"><span class="av">{icon("sparkle", 16)}</span><p>Perfect. I’ll send you the plan details and this week’s menu.</p><time>10:25</time></div>
    </div>
  </div>
  <span class="flow-arrow" aria-hidden="true">{icon("arrow", 26)}</span>
  <div class="side-card opp">
    <div class="side-title">{icon("user", 19)} Sales opportunity</div>
    {row("user", "Customer name", "Ana Costa", 900)}
    {row("box", "Product interest", "Weekly meal plan", 2200)}
    {row("sliders", "Preferences", "5 meals per week", 4300)}
    {row("check", "Qualification", '<span class="pill">Qualified</span>', 5200)}
    {row("sparkle", "Next action", "Send offer and plan details", 6200, "v-accent")}
    <button type="button" class="btn btn-dark btn-block" data-at="6800" data-action data-done-label="Opportunity created · demo only">{icon("check", 17)} Create sales opportunity</button>
  </div>
</div>""", 8600)

KNOWLEDGE = frame("knowledge", f"""
<div class="kn-grid">
  <div class="lib">
    <div class="side-title">{icon("folder", 19)}<div>Company knowledge<small>12 documents</small></div></div>
    <ul class="docs">
      <li class="doc doc-hit" data-active="2200">{icon("file", 17)}Customer Policy.pdf</li>
      <li class="doc">{icon("file", 17)}Terms of Service.pdf</li>
      <li class="doc">{icon("file", 17)}Delivery &amp; Returns.pdf</li>
      <li class="doc">{icon("file", 17)}FAQ.pdf</li>
      <li class="doc doc-more">+ 8 more</li>
    </ul>
  </div>
  <div class="kn-main">
    <div class="msg msg-out msg-person" data-at="300"><span class="av">{icon("user", 16)}</span><p>What’s our refund policy?</p><time>10:24</time></div>
    <div class="msg msg-in msg-searching" data-at="1100" data-until="3200">{icon("search", 15)} Searching 12 documents…</div>
    <div class="msg msg-in msg-agent answer" data-at="3200"><span class="av">{icon("sparkle", 16)}</span><div><p>Refunds are available within seven days, subject to the conditions outlined in our customer policy.</p>
      <a class="cite" href="#page-4" data-at="4200">{icon("file", 15)} Customer Policy.pdf — Page 4</a></div></div>
    <div class="page" id="page-4" data-at="4800"><div class="page-head">{icon("file", 15)} Customer Policy.pdf<span>Page 4 of 7</span></div>
      <b>4. Refunds</b><p><mark data-at="5600">Refunds are available within seven days,</mark> subject to the conditions outlined in this policy.</p><i></i><i></i><i class="short"></i></div>
  </div>
</div>""", 7000, "Illustrative demo · fictional documents")

OPERATIONS = frame("operations", f"""
<div class="op-grid">
  <div class="invoice">
    <div class="side-title">{icon("file", 18)} Invoice.pdf</div>
    <div class="paper"><div class="paper-head"><b>FreshFoods Ltd.</b><span>INVOICE</span></div><i></i><div class="tbl"><i></i><i></i><i></i><i></i></div><div class="paper-total"><span>Total</span><b>$1,240.00</b></div></div>
  </div>
  <div class="extract" aria-hidden="true"><span class="spark">{icon("sparkle", 22)}</span><small data-until="6200">Extracting…</small><small data-at="6200">Organized</small></div>
  <div class="side-card">
    {row("building", "Supplier", "FreshFoods Ltd.", 1200)}
    {row("tag", "Amount", "$1,240.00", 2200)}
    {row("calendar", "Due date", "April 30", 3200)}
    {row("layers", "Category", "Food supplies", 4200)}
    {row("check", "Status", '<span class="pill">Ready for approval</span>', 5400)}
    <button type="button" class="btn btn-dark btn-block" data-at="6200" data-action data-done-label="Approved · demo only, no payment made">{icon("check", 17)} Approve and process</button>
  </div>
</div>""", 7400, "Illustrative demo · fictional invoice")

DEMOS = {"revenue": REVENUE, "support": SUPPORT, "sales": SALES, "knowledge": KNOWLEDGE, "operations": OPERATIONS}

# Homepage miniature (Revenue card)
MINI = f"""<div class="mini" data-demo data-duration="4200" data-autoplay-view aria-label="Illustrative product preview">
  <div class="mini-card"><div class="mini-top"><span class="eyebrow">Revenue opportunity</span>{icon("chart", 20)}</div>
  <b class="mini-num"><span data-count="248">248</span> customers</b><p>Ready for a reactivation campaign.</p>
  <div class="mini-foot" data-at="2600"><span>{icon("check", 18)} Campaign prepared</span><span class="mini-link">Review campaign {icon("arrowUpRight", 15)}</span></div></div>
  <small class="mini-note">Illustrative product preview</small></div>"""

# Platform network (homepage)
def network(products) -> str:
    pos = {"revenue": (50, 12), "support": (18, 36), "sales": (82, 36), "knowledge": (22, 82), "operations": (78, 82)}
    ic = {"revenue": "chart", "support": "chat", "sales": "bolt", "knowledge": "layers", "operations": "box"}
    lines, nodes = [], []
    for i, p in enumerate(products):
        x, y = pos[p["id"]]
        at = 300 + i * 600
        live = p["status"] != "in_development"
        lines.append(f'<line x1="50" y1="52" x2="{x}" y2="{y}" class="{"ln-live" if live else "ln-next"}" data-at="{at}"/>')
        nodes.append(f'<a class="node{" node-live" if live else ""}" href="/products/{p["id"]}" style="left:{x}%;top:{y}%" data-at="{at}">{icon(ic[p["id"]], 18)}{p["name"]}</a>')
    return (f'<div class="net" data-demo data-duration="3400" data-autoplay-view>'
            f'<svg class="net-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{"".join(lines)}</svg>'
            f'<span class="net-core">forma<span>.</span></span>{"".join(nodes)}</div>')
