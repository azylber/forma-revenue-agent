"""Illustrative interface previews (static, fictional data) and demo containers for each product page."""

FRAME = '<div class="pp-frame"><div class="pp-bar"><b>{title}</b><span>{meta}</span></div><div class="pp-body">{body}</div></div>'

PREVIEWS = {
    "revenue": FRAME.format(title="Verde Kitchen · Overview", meta="Example workspace", body="""
<div class="ui-grid">
<div class="ui-kpis"><div class="ui-kpi"><small>Opportunities this week</small><b>4</b></div><div class="ui-kpi"><small>Customers ready to contact</small><b>312</b></div><div class="ui-kpi"><small>Campaigns awaiting approval</small><b>2</b></div></div>
<div><div class="ui-row"><div><b style="font-weight:500">186 customers may like this week’s new dishes</b><small>153 can be contacted · 33 excluded (consent or frequency)</small></div><span class="ui-tag dark">Prepare campaign</span></div>
<div class="ui-row"><div><b style="font-weight:500">134 customers ordered once and never returned</b><small>107 can be contacted · second-purchase offer</small></div><span class="ui-tag">Prepare campaign</span></div>
<div class="ui-row"><div><b style="font-weight:500">147 customers haven’t ordered in 30+ days</b><small>121 can be contacted · reactivation</small></div><span class="ui-tag">Prepare campaign</span></div>
<div class="ui-row"><div><b style="font-weight:500">Weekly menu · Reactivation</b><small>Scheduled · Tomorrow 11:00 · approved template</small></div><span class="ui-tag">Scheduled</span></div></div>
</div>"""),
    "support": FRAME.format(title="Atelier Lume · Conversations", meta="Example workspace", body="""
<div class="ui-split"><div>
<div class="ui-row" style="border-top:0"><div><b style="font-weight:500">Maya R.</b><small>Is the blue mug back in stock?</small></div><span class="ui-tag">Answered</span></div>
<div class="ui-row"><div><b style="font-weight:500">Tom B.</b><small>My order arrived damaged</small></div><span class="ui-tag dark">Escalated</span></div>
<div class="ui-row"><div><b style="font-weight:500">Inês C.</b><small>Do you ship abroad?</small></div><span class="ui-tag">Answered</span></div>
<div class="ui-row"><div><b style="font-weight:500">Leo P.</b><small>Opening hours on Saturday?</small></div><span class="ui-tag">Answered</span></div>
</div><div>
<div class="ui-bubble in">Hi! Do you ship outside the country?</div>
<div class="ui-bubble out">Yes, we ship internationally. Orders leave the studio within 2 business days, and delivery takes 7 to 12 business days.<cite>Source: Shipping policy §4</cite></div>
<div class="ui-bubble in">Great, thank you!</div>
<p class="muted" style="font-size:12px;opacity:.55;max-width:none;margin-top:18px">Resolved by the agent · 2 sources used · no human needed</p>
</div></div>"""),
    "sales": FRAME.format(title="Brightline Solar · Pipeline", meta="Example workspace", body="""
<div class="ui-cols">
<div class="ui-col"><h4>New · 6</h4><div class="ui-card">Priya N.<small>Home solar · replied 2 min ago</small></div><div class="ui-card">Oak Street Café<small>Business · asked for pricing</small></div></div>
<div class="ui-col"><h4>Qualified · 4</h4><div class="ui-card">Daniel M.<small>Score 82 · install within 1 month</small></div><div class="ui-card">Rivera Dental<small>Score 74 · 2 locations</small></div></div>
<div class="ui-col"><h4>Meeting · 2</h4><div class="ui-card">Sofia L.<small>Call Thu 10:00 · battery + solar</small></div></div>
<div class="ui-col"><h4>Handed off · 3</h4><div class="ui-card">Northgate Gym<small>Assigned to Alex · summary attached</small></div></div>
</div>"""),
    "knowledge": FRAME.format(title="Halden & Co. · Knowledge", meta="Example workspace", body="""
<div class="ui-grid"><div class="ui-search">How many vacation days do new employees get?</div>
<div class="ui-split" style="min-height:0"><div>
<p style="font-size:15px;max-width:none;margin:0 0 10px;opacity:1">Full-time employees have <b>25 days of paid leave</b> per year<sup style="font:10px monospace;background:#161616;color:#f8f7f4;border-radius:3px;padding:0 4px">1</sup>, prorated in the first year<sup style="font:10px monospace;background:#161616;color:#f8f7f4;border-radius:3px;padding:0 4px">2</sup>.</p>
<small style="opacity:.55">Answered from 2 documents · visible to: All employees</small></div>
<div><div class="ui-row" style="border-top:0"><div><b style="font-weight:500">1 · Employee Handbook</b><small>p. 14 · Paid leave</small></div></div><div class="ui-row"><div><b style="font-weight:500">2 · Onboarding Checklist</b><small>Week 1 · Benefits</small></div></div><div class="ui-row"><div><b style="font-weight:500">Indexed</b><small>148 documents · 3 websites</small></div></div></div></div>
</div>"""),
    "operations": FRAME.format(title="Halden & Co. · Workflows", meta="Example workspace", body="""
<div><div class="ui-row" style="border-top:0"><div><b style="font-weight:500">Supplier invoices → finance spreadsheet</b><small>Runs on every new invoice email · 23 processed this week</small></div><span class="ui-tag">Active</span></div>
<div class="ui-row"><div><b style="font-weight:500">Payment of $1,284.85 to Northfield Paper Supply</b><small>Prepared from invoice NP-20418</small></div><span class="ui-tag dark">Needs approval</span></div>
<div class="ui-row"><div><b style="font-weight:500">Weekly spend report</b><small>Every Monday 08:00 · sent to finance@</small></div><span class="ui-tag">Scheduled</span></div>
<div class="ui-row"><div><b style="font-weight:500">Purchase order matching</b><small>2 invoices with mismatched totals flagged for review</small></div><span class="ui-tag">Review</span></div></div>"""),
}

_chat = '<div class="demo-main"><h4>{h}</h4><div>{chips}</div><div class="chat" aria-live="polite"></div><form><label class="sr-only" for="q-{id}">Your question</label><input id="q-{id}" type="text" placeholder="{ph}" autocomplete="off"><button class="btn" type="submit">Ask</button></form></div><div class="demo-side" aria-live="polite"></div>'


def _chips(qs):
    return "".join(f'<button class="opt" type="button" data-q="{q}">{q}</button>' for q in qs)


DEMOS = {
    "revenue": '<div class="demo" data-demo="revenue"><div class="demo-main" aria-live="polite"></div><div class="demo-side" aria-live="polite"></div></div>',
    "support": '<div class="demo" data-demo="support">' + _chat.format(
        id="support", h="Ask Atelier Lume (fictional ceramics studio)", ph="Ask about shipping, returns, care…",
        chips=_chips(["How long does shipping take?", "Can I return a damaged piece?", "Are your mugs dishwasher safe?", "Do you offer pottery workshops?"])) + "</div>",
    "sales": '<div class="demo" data-demo="sales"><div class="demo-main"><h4>Lead conversation · Brightline Solar (fictional)</h4><div class="chat" aria-live="polite"></div><div class="opts" style="margin-top:12px"></div></div><div class="demo-side" aria-live="polite"></div></div>',
    "knowledge": '<div class="demo" data-demo="knowledge">' + _chat.format(
        id="knowledge", h="Ask Halden & Co.’s documents (fictional company)", ph="Ask about policies, travel, IT…",
        chips=_chips(["How many vacation days do I get?", "What is the hotel limit for travel?", "What should I do in my first week?", "What are the salary bands?"])) + "</div>",
    "operations": '<div class="demo" data-demo="operations"><div class="demo-main" aria-live="polite"></div><div class="demo-side" aria-live="polite"></div></div>',
}
