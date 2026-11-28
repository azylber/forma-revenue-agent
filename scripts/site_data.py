"""Single source of truth for the five Forma agents.

status: "early_access" | "in_development" | "available". Never mark a product "available"
before it is running in production for real customers.
"""

STATUS_LABEL = {"available": "Available", "early_access": "Early access", "in_development": "In development"}

PRODUCTS = [
    {
        "id": "revenue", "name": "Revenue", "status": "early_access",
        "tagline": "More sales from the customers you already have.",
        "headline": "More sales from the customers you already have.",
        "cta": "Get early access",
        "meta": "Forma Revenue finds inactive customers, prepares WhatsApp campaigns and measures the results. Bulk or AI-assisted, always with your approval. Early access.",
        "benefits": [("users", "Reactivate inactive customers"), ("bolt", "Automate promotional campaigns"), ("chart", "Measure campaign results")],
        "steps": [("users", "Segment customers"), ("megaphone", "Create the campaign"), ("calendar", "Schedule or send"), ("chart", "Track results")],
        "final": ("Ready to grow your revenue?", "Join early access and see the Revenue agent with your own customers."),
    },
    {
        "id": "support", "name": "Support", "status": "in_development",
        "tagline": "Always available. Always helpful.",
        "headline": "Always available. Always helpful.",
        "cta": "Request early access",
        "meta": "Forma Support answers common customer questions around the clock and hands off to your team when a person is needed. In development.",
        "benefits": [("chat", "Resolve common requests automatically"), ("shield", "Provide consistent, reliable answers"), ("team", "Hand off to your team when needed")],
        "steps": [("chat", "Understand the request"), ("layers", "Answer using business knowledge"), ("check", "Resolve or escalate")],
        "final": ("Make support effortless.", "Fast, helpful answers for your customers, any time of day."),
    },
    {
        "id": "sales", "name": "Sales", "status": "in_development",
        "tagline": "Turn conversations into customers.",
        "headline": "Turn conversations into customers.",
        "cta": "Request early access",
        "meta": "Forma Sales captures and qualifies leads from conversations and turns them into clear sales opportunities. In development.",
        "benefits": [("team", "Capture and qualify leads"), ("layers", "Recommend the right products or services"), ("bolt", "Create actionable sales opportunities")],
        "steps": [("user", "Capture the lead"), ("chat", "Understand their needs"), ("sparkle", "Recommend the right offer"), ("send", "Follow up")],
        "final": ("Bring more opportunities to your business.", "Be among the first to try Forma Sales."),
    },
    {
        "id": "knowledge", "name": "Knowledge", "status": "in_development",
        "tagline": "Your company’s knowledge, unlocked.",
        "headline": "Your company’s knowledge, unlocked.",
        "cta": "Request early access",
        "meta": "Forma Knowledge answers questions from your company documents, with the source for every answer. In development.",
        "benefits": [("layers", "Turn company documents into answers"), ("shield", "Provide source-grounded information"), ("bolt", "Reduce repetitive internal questions")],
        "steps": [("folder", "Connect your documents"), ("search", "Find relevant information"), ("sparkle", "Answer with sources")],
        "final": ("Bring your company’s knowledge to life.", "Turn documents, policies and processes into instant, reliable answers."),
    },
    {
        "id": "operations", "name": "Operations", "status": "in_development",
        "tagline": "Less busywork. More impact.",
        "headline": "Less busywork. More impact.",
        "cta": "Request early access",
        "meta": "Forma Operations turns documents like invoices into organized, approved work, with a person in control. In development.",
        "benefits": [("layers", "Turn documents into structured data"), ("bolt", "Automate repetitive admin tasks"), ("shield", "Reduce manual work and errors")],
        "steps": [("file", "Receive the document"), ("layers", "Extract and organize"), ("user", "Review and approve"), ("check", "Execute the authorized action")],
        "final": ("Let’s get to work.", "Tell us which routine you’d like to hand off."),
    },
]

# Specialized products: separate marketing template (hero with live demo preview, 3 benefits,
# how the agent works, book a demo). Status stays honest: interactive demos only, not in production.
SPECIALIZED = [
    {
        "id": "rights", "name": "Rights", "status": "in_development", "icon": "shield", "demo": "/demo/rights",
        "tagline": "Protect your brand.",
        "headline": "Protect what is yours.",
        "sub": "Discover potential infringements, investigate suspicious listings and protect your brand at scale.",
        "meta": "Forma Rights helps brands discover potential infringements, investigate suspicious listings and prepare enforcement with human approval. In development — interactive demo available.",
        "benefits": [("search", "Discover potential infringements"), ("layers", "Reduce manual investigation"), ("shield", "Streamline enforcement workflows")],
        "steps": [("box", "Register assets"), ("search", "Discover"), ("layers", "Match images"), ("user", "Investigate"), ("check", "Enforce")],
        "how_note": "Image fingerprints find candidates. A person decides. A visual match is never treated as proof of infringement, and no notice is sent without approval.",
        "final": ("Protect what is yours.", "See Forma Rights with your own brand. We’ll walk you through the workflow."),
    },
    {
        "id": "contract-intelligence", "name": "Contract Intelligence", "status": "in_development", "icon": "file", "demo": "/demo/contract-intelligence",
        "tagline": "Know what changed. Understand what matters.",
        "headline": "Know what changed. Understand what matters.",
        "sub": "Compare complex documents, understand contractual changes and review tender requirements with confidence.",
        "meta": "Forma Contract Intelligence compares contract versions deterministically, explains what changed and helps review tender requirements. In development — interactive demo available.",
        "benefits": [("file", "Reduce manual document review"), ("coins", "Identify potentially costly changes"), ("bolt", "Accelerate tender preparation")],
        "steps": [("file", "Upload"), ("layers", "Extract & align"), ("search", "Compare"), ("sparkle", "Explain"), ("check", "Review")],
        "how_note": "Differences are found by a deterministic comparison engine. AI only explains them, and every explanation points to the exact clause and page.",
        "final": ("Review your next contract with Forma.", "Bring two versions of a real contract. We’ll show you what changed and why it matters."),
    },
]
