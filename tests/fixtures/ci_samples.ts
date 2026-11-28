// @ts-nocheck
// Fictional sample documents for the Contract Intelligence demo. Parties, numbers and tenders are invented.
// "[page N]" lines stand in for page breaks that the production extractor reads from PDF/DOCX.

export const CONTRACT_V1 = `# Master Services Agreement — v1.0
[page 1]
1. Parties and Purpose
1.1. This Agreement is entered into between Northwind Facilities Ltda. (the "Client") and Aurora Field Services Ltda. (the "Supplier").
1.2. The Supplier shall provide facility maintenance services as described in Schedule A (the "Services").
2. Service Levels
2.1. The Supplier shall respond to urgent requests promptly and keep the Client informed of progress.
2.2. Scheduled maintenance shall be performed on business days between 8:00 and 18:00.
[page 3]
3. Fees
3.1. The Client shall pay the monthly fee set out in Schedule B, adjusted annually by the IPCA index.
4. Payment Terms
4.1. The Client shall pay the amounts invoiced by the Supplier within 30 (thirty) days from the date of each invoice.
4.2. Invoices shall be issued electronically on the first business day of each month.
[page 5]
5. Warranty
5.1. The Supplier shall provide a 12 (twelve)-month warranty for the Services, covering defects and non-conformities.
5.2. Non-conforming Services shall be re-performed by the Supplier at no additional cost within 10 (ten) days of notice.
6. Personnel
6.1. The Supplier remains solely responsible for its employees, including wages, benefits and taxes.
[page 7]
7. Late Payment
7.1. Amounts not paid when due shall be adjusted by the IPCA index from the due date.
7.2. Late payments shall bear a penalty of 2% per month on the overdue amount.
8. Liability
8.1. Each party's total liability under this Agreement is limited to R$ 1.200.000,00, except in cases of willful misconduct.
[page 9]
9. Confidentiality
9.1. Each party shall keep confidential any non-public information received from the other party.
9.2. This obligation survives for 2 (two) years after termination.
10. Term and Termination
10.1. This Agreement has an initial term of 24 (twenty-four) months.
10.2. Either party may terminate this Agreement for convenience with 60 (sixty) days written notice.
[page 11]
11. Insurance
11.1. The Supplier shall maintain general liability insurance throughout the term.
12. Governing Law
12.1. This Agreement is governed by Brazilian law, and the courts of São Paulo shall have jurisdiction over any dispute.`;

export const CONTRACT_V2 = `# Master Services Agreement — v2.0 (Revised)
[page 1]
1. Parties and Purpose
1.1. This Agreement is entered into between Northwind Facilities Ltda. (the "Client") and Aurora Field Services Ltda. (the "Supplier").
1.2. The Supplier shall provide facility maintenance services as described in Schedule A (the "Services").
2. Service Levels
2.1. The Supplier shall respond to urgent requests within 4 (four) hours and keep the Client informed of progress.
2.2. Scheduled maintenance shall be performed on business days between 8:00 and 18:00.
[page 3]
3. Fees
3.1. The Client shall pay the monthly fee set out in Schedule B, adjusted annually by the IPCA index.
4. Payment Terms
4.1. The Client shall pay the amounts invoiced by the Supplier within 60 (sixty) days from the date of each invoice.
4.2. Invoices shall be issued electronically on the first business day of each month.
[page 5]
5. Warranty
5.1. Non-conforming Services shall be re-performed by the Supplier at no additional cost within 10 (ten) days of notice.
6. Personnel
6.1. The Supplier remains solely responsible for its employees, including wages, benefits and taxes.
[page 7]
7. Late Payment
7.1. Amounts not paid when due shall be adjusted by the IPCA index from the due date.
7.2. Late payments shall bear a penalty of 5% per month on the overdue amount.
8. Liability
8.1. Each party's total liability under this Agreement is limited to R$ 300.000,00, except in cases of willful misconduct.
[page 9]
9. Confidentiality
9.1. Each party shall keep confidential any non-public information received from the other party.
9.2. This obligation survives for 2 (two) years after termination.
9.3. The Supplier shall implement data security controls and notify the Client of any security incident involving Client data within 24 (twenty-four) hours.
10. Term and Termination
10.1. This Agreement has an initial term of 24 (twenty-four) months.
10.2. Either party may terminate this Agreement for convenience with 30 (thirty) days written notice.
[page 11]
11. Insurance
11.1. The Supplier shall maintain general liability insurance throughout the term.
12. Governing Law
12.1. This Agreement is governed by Brazilian law, and the courts of Rio de Janeiro shall have jurisdiction over any dispute.`;

// ───────────── Tender Review ─────────────
export const TENDER = {
  title: "Public Tender 014/2026 — Facility maintenance (fictional municipality of Vale Verde)",
  docs: [
    { id: "notice", name: "Tender notice (edital)", version: "v1", pages: 18, text: `# Tender notice 014/2026
[page 2]
1. Submission
1.1. Proposals must be submitted through the electronic procurement portal by 10 December 2026 at 10:00.
1.2. Proposals must be signed by the bidder's legal representative.
[page 6]
2. Qualification Documents
2.1. Bidders must submit the company registration certificate (CNPJ card).
2.2. Bidders must submit the federal tax clearance certificate.
2.3. Bidders must submit a technical capability certificate for at least 12 months of facility maintenance services.
2.4. Bidders must demonstrate net equity of at least R$ 500.000,00 in the last balance sheet.
[page 11]
3. Technical Specifications
3.1. The service must include emergency response within 4 hours, 24/7.
3.2. The service must include preventive maintenance at least monthly.
3.3. The bidder must provide a dedicated account manager.` },
    { id: "amend1", name: "Amendment 1", version: "v2", pages: 2, text: `# Amendment 1 to Tender notice 014/2026
[page 1]
1. Submission
1.1. Proposals must be submitted through the electronic procurement portal by 3 December 2026 at 10:00.
2. Qualification Documents
2.5. Bidders must submit an ISO 27001 certificate covering the systems used to manage the service.` },
    { id: "proposal", name: "Company proposal", version: "draft", pages: 9, text: `# Proposal — Aurora Field Services Ltda.
[page 2]
1. Technical Proposal
1.1. Aurora will provide emergency response within 8 hours, 24/7, from its Rio de Janeiro base.
1.2. Preventive maintenance will be performed monthly according to the plan in Annex 2.
1.3. A dedicated account manager will be assigned to the contract.
[page 7]
2. Commercial Proposal
2.1. The monthly price is R$ 84.500,00, including all taxes.` },
  ],
  // What the company has ready to attach (names as they appear in the submission folder).
  attachments: ["CNPJ registration certificate.pdf", "Federal tax clearance certificate.pdf", "Technical capability certificate - 2024.pdf", "Balance sheet 2025.pdf"],
};
