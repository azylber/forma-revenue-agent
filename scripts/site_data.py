"""Product portfolio content. Single source of truth for the homepage showcase and product pages.

Availability is configurable per product: "available" | "early_access" | "in_development".
Only mark a product "available" once it is actually production-ready.
"""

STATUS_LABEL = {"available": "Available", "early_access": "Early Access", "in_development": "In Development"}

PRODUCTS = [
    {
        "id": "revenue",
        "name": "Forma Revenue Agent",
        "short": "Revenue",
        "status": "early_access",
        "headline": "Turn existing customers into new revenue.",
        "description": "Discover sales opportunities, reactivate inactive customers, personalize WhatsApp campaigns and encourage repeat purchases.",
        "capabilities": [
            ("Customer reactivation", "Finds customers who stopped buying and prepares a personal reason to come back."),
            ("Intelligent customer segmentation", "Groups customers by recency, frequency, spend and purchase preferences."),
            ("Personalized WhatsApp campaigns", "Drafts on-brand messages from approved templates, personalized per customer."),
            ("Repeat purchase opportunities", "Spots first-time buyers and loyal customers at the right moment."),
            ("Campaign performance tracking", "Delivery, replies, opt-outs and attributed orders, kept separate from estimates."),
        ],
        "steps": [
            ("Connect", "Import customers and orders, and connect your own WhatsApp Business account."),
            ("Discover", "The agent analyzes purchase history and surfaces concrete opportunities."),
            ("Approve", "Review the audience, message and cost. Nothing is sent without your approval."),
            ("Measure", "Track deliveries, replies and attributed revenue for every campaign."),
        ],
    },
    {
        "id": "support",
        "name": "Forma Support Agent",
        "short": "Support",
        "status": "in_development",
        "headline": "Always available. Always helpful.",
        "description": "Deliver intelligent customer support around the clock, powered by your company’s own knowledge.",
        "capabilities": [
            ("WhatsApp and website customer support", "One agent answering customers on the channels they already use."),
            ("Answers grounded in company documents and policies", "Responses come from your content, with the source attached."),
            ("Product and service information", "Prices, availability, hours and details, always from your latest information."),
            ("Conversation management", "Every conversation organized, searchable and assignable to your team."),
            ("Human escalation", "When the agent is not confident, it hands the conversation to a person."),
            ("Customer support analytics", "See what customers ask, what gets resolved and what needs better content."),
        ],
        "steps": [
            ("Teach", "Upload policies, FAQs and product information."),
            ("Answer", "The agent replies using only your approved knowledge."),
            ("Escalate", "Uncertain or sensitive conversations go to your team."),
            ("Improve", "Analytics reveal the gaps in your knowledge base."),
        ],
    },
    {
        "id": "sales",
        "name": "Forma Sales Agent",
        "short": "Sales",
        "status": "in_development",
        "headline": "Never miss a sales opportunity.",
        "description": "Turn conversations into customers with an intelligent agent that understands, qualifies and guides every lead.",
        "capabilities": [
            ("Lead qualification", "Asks the right questions and scores every lead consistently."),
            ("Product recommendations", "Suggests the offer that fits each lead’s needs and budget."),
            ("Commercial follow-ups", "Keeps conversations moving without anyone forgetting a lead."),
            ("Appointment booking when integrated", "Books meetings directly when connected to your calendar."),
            ("Sales pipeline management", "Every lead with a stage, a summary and a next step."),
            ("Human handoff", "Qualified leads reach your team with full context."),
        ],
        "steps": [
            ("Engage", "Responds to every new lead within seconds."),
            ("Qualify", "Understands need, size, timeline and budget."),
            ("Recommend", "Matches the lead to the right product or service."),
            ("Hand off", "Passes qualified leads to your team with a clear summary."),
        ],
    },
    {
        "id": "knowledge",
        "name": "Forma Knowledge Agent",
        "short": "Knowledge",
        "status": "in_development",
        "headline": "Everything your team knows. In one place.",
        "description": "Give your team instant access to company knowledge, documents, processes and policies through a private AI assistant.",
        "capabilities": [
            ("Document upload and indexing", "PDFs, docs and spreadsheets, organized and searchable."),
            ("Website knowledge ingestion", "Bring in public pages and help centers automatically."),
            ("Source-grounded answers", "Answers are built only from your documents."),
            ("Document citations", "Every answer links to the passages it came from."),
            ("Employee onboarding assistance", "New hires find answers without interrupting the team."),
            ("Role-based knowledge access", "People only see what their role allows."),
        ],
        "steps": [
            ("Collect", "Upload documents and connect knowledge sources."),
            ("Organize", "Content is indexed with permissions per role."),
            ("Ask", "Your team asks questions in plain language."),
            ("Verify", "Answers cite their sources so anyone can check them."),
        ],
    },
    {
        "id": "operations",
        "name": "Forma Operations Agent",
        "short": "Operations",
        "status": "in_development",
        "headline": "Less busywork. More meaningful work.",
        "description": "Automate repetitive administrative work so your team can focus on what actually matters.",
        "capabilities": [
            ("Document processing", "Invoices, forms and orders read and organized automatically."),
            ("Structured data extraction", "Key fields pulled into clean, structured records."),
            ("Report generation", "Recurring reports assembled from your operational data."),
            ("Spreadsheet automation", "Spreadsheets updated without copy and paste."),
            ("Scheduled workflows", "Routine tasks run on the schedule you define."),
            ("Human approval for sensitive actions", "Payments and other sensitive steps always wait for a person."),
        ],
        "steps": [
            ("Receive", "Documents and data arrive by email, upload or integration."),
            ("Extract", "The agent turns them into structured records."),
            ("Prepare", "Reports and updates are drafted automatically."),
            ("Approve", "Sensitive actions wait for human approval."),
        ],
    },
]
