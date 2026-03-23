// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_Server.ts
// TIRO Process Intelligence — Express Server
// POST /api/analyze     — Upload documents, start analysis
// GET  /api/analyze/:id/stream  — SSE progress stream
// GET  /api/analyze/:id/results — Fetch completed results
// Port: 3200
// ═══════════════════════════════════════════════════════════════════════════════

import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';
import { runPipeline } from '../orchestration/backautocrat/TaylorLegalEngineering_PDP_Backend_Backautocrat.js';
import { serverLogger } from '../logger/TaylorLegalEngineering_PDP_Backend_Logger.js';
import type { UploadedDocument, DocumentType, AnalysisResult, PipelineProgress } from '../types/TaylorLegalEngineering_PDP_Backend_Types.js';

const app = express();
const PORT = 3200;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

app.use(cors());
app.use(express.json());

// In-memory stores for active analyses
const analysisResults = new Map<string, AnalysisResult>();
const analysisProgress = new Map<string, PipelineProgress[]>();
const sseClients = new Map<string, Set<express.Response>>();

// ─── Document Text Extraction ──────────────────────────────────────────────

async function extractText(buffer: Buffer, fileName: string): Promise<string> {
  const ext = path.extname(fileName).toLowerCase();

  if (ext === '.txt' || ext === '.md') {
    return buffer.toString('utf-8');
  }

  if (ext === '.pdf') {
    const pdfParse = (await import('pdf-parse')).default;
    const data = await pdfParse(buffer);
    return data.text;
  }

  if (ext === '.docx') {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  throw new Error(`Unsupported file type: ${ext}. Supported: .txt, .md, .pdf, .docx`);
}

function detectDocumentType(fileName: string, text: string): DocumentType {
  const lower = text.toLowerCase();
  const name = fileName.toLowerCase();

  if (name.includes('jd') || name.includes('job') || (lower.includes('responsibilities') && lower.includes('qualifications'))) return 'job-description';
  if (name.includes('sop') || lower.includes('standard operating procedure') || lower.includes('step 1')) return 'sop';
  if (name.includes('policy') || (lower.includes('policy') && lower.includes('compliance'))) return 'policy';
  if (name.includes('playbook') || name.includes('runbook') || lower.includes('playbook')) return 'playbook';
  if (name.includes('plan') || lower.includes('strategic plan') || lower.includes('objectives')) return 'corporate-plan';
  if (lower.includes('agreement') || (lower.includes('shall') && lower.includes('party'))) return 'contract';

  return 'policy';
}

// ─── POST /api/analyze — Start analysis pipeline ─────────────────────────

app.post('/api/analyze', upload.array('documents', 20), async (req, res) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ error: 'No documents uploaded' });
      return;
    }

    serverLogger.info(`Received ${files.length} documents for analysis`);

    const documents: UploadedDocument[] = await Promise.all(
      files.map(async (file) => {
        const sanitizedName = path.basename(file.originalname).replace(/[^a-z0-9._-]/gi, '_');
        const textContent = await extractText(file.buffer, file.originalname);
        const documentType = (req.body?.documentTypes?.[file.originalname] as DocumentType) || detectDocumentType(sanitizedName, textContent);
        return {
          documentId: uuidv4(),
          fileName: sanitizedName,
          documentType,
          textContent,
          uploadedAt: new Date().toISOString(),
        };
      })
    );

    const analysisId = uuidv4();
    analysisProgress.set(analysisId, []);
    sseClients.set(analysisId, new Set());

    res.json({ analysisId, documents: documents.map(d => ({ documentId: d.documentId, fileName: d.fileName, documentType: d.documentType })) });

    const emitToClients = (progress: PipelineProgress) => {
      const progressList = analysisProgress.get(analysisId);
      if (progressList) progressList.push(progress);

      const clients = sseClients.get(analysisId);
      if (clients) {
        const data = JSON.stringify(progress);
        for (const client of clients) {
          try { client.write(`data: ${data}\n\n`); } catch { clients.delete(client); }
        }
      }
    };

    const onComplete = (result: AnalysisResult) => {
      analysisResults.set(analysisId, result);
      const clients = sseClients.get(analysisId);
      sseClients.delete(analysisId);
      if (clients) {
        const doneEvent = JSON.stringify({ type: 'complete', analysisId });
        for (const client of clients) {
          try { client.write(`data: ${doneEvent}\n\n`); client.end(); } catch { /* already disconnected */ }
        }
      }
      serverLogger.info(`Analysis ${analysisId} complete`);
    };

    const onError = (error: unknown) => {
      serverLogger.error(`Analysis ${analysisId} failed`, error);
      const clients = sseClients.get(analysisId);
      sseClients.delete(analysisId);
      if (clients) {
        const errorEvent = JSON.stringify({ type: 'error', analysisId, error: String(error) });
        for (const client of clients) {
          try { client.write(`data: ${errorEvent}\n\n`); client.end(); } catch { /* already disconnected */ }
        }
      }
    };

    runPipeline(documents, emitToClients).then(onComplete).catch(onError);

  } catch (error) {
    serverLogger.error('Failed to start analysis', error);
    res.status(500).json({ error: 'Failed to start analysis' });
  }
});

// ─── GET /api/analyze/:id/stream — SSE progress ─────────────────────────

app.get('/api/analyze/:id/stream', (req, res) => {
  const { id } = req.params;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  // Send any existing progress events
  const existing = analysisProgress.get(id);
  if (existing) {
    for (const p of existing) {
      try { res.write(`data: ${JSON.stringify(p)}\n\n`); } catch { /* client disconnected */ }
    }
  }

  // Check if already complete
  const result = analysisResults.get(id);
  if (result) {
    try { res.write(`data: ${JSON.stringify({ type: 'complete', analysisId: id })}\n\n`); } catch { /* client disconnected */ }
    res.end();
    return;
  }

  // Register for future events
  let clients = sseClients.get(id);
  if (!clients) {
    clients = new Set();
    sseClients.set(id, clients);
  }
  clients.add(res);

  // Heartbeat every 30s to prevent proxy timeouts
  const heartbeat = setInterval(() => {
    try { res.write(':heartbeat\n\n'); } catch { clearInterval(heartbeat); }
  }, 30_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients?.delete(res);
  });
});

// ─── GET /api/analyze/:id/results — Fetch results ───────────────────────

app.get('/api/analyze/:id/results', (req, res) => {
  const { id } = req.params;
  const result = analysisResults.get(id);
  if (!result) {
    res.status(404).json({ error: 'Analysis not found or still in progress' });
    return;
  }
  res.json(result);
});

// ─── Sample Documents ────────────────────────────────────────────────────

const SAMPLE_DOCUMENTS: Record<string, { fileName: string; content: string }> = {
  contract: {
    fileName: 'Sample_SaaS_Agreement.txt',
    content: `MASTER SOFTWARE-AS-A-SERVICE AGREEMENT

This Master Software-as-a-Service Agreement ("Agreement") is entered into as of January 15, 2026 ("Effective Date") by and between Apex Cloud Solutions, Inc., a Delaware corporation ("Provider"), and Meridian Healthcare Group, LLC, a Pennsylvania limited liability company ("Customer").

SECTION 1 — ONBOARDING AND PROVISIONING

1.1 Account Activation. Within five (5) business days of executing this Agreement, Provider shall provision Customer's production environment, including creation of a dedicated tenant instance, configuration of single sign-on (SSO) integration with Customer's identity provider, and generation of administrative credentials for up to three (3) designated Customer administrators.

1.2 Data Migration. Provider shall perform an initial data migration from Customer's legacy system (Epic EMR Export Format) into the Platform within thirty (30) calendar days of the Effective Date. Customer shall deliver migration-ready datasets in CSV or HL7 FHIR format no later than ten (10) business days after Account Activation. If Customer fails to deliver migration data by the deadline, the migration timeline shall extend day-for-day.

1.3 Training. Provider shall deliver two (2) virtual training sessions (each approximately ninety (90) minutes) to Customer's designated end users within fifteen (15) business days of Account Activation. Additional training sessions are available at Provider's then-current professional services rate of $250 per hour.

SECTION 2 — SERVICE LEVELS AND UPTIME

2.1 Availability. Provider shall maintain Platform availability of at least 99.5% measured monthly, excluding scheduled maintenance windows. Scheduled maintenance shall occur only between 2:00 AM and 6:00 AM Eastern Time on Saturdays and shall not exceed four (4) hours per occurrence.

2.2 Incident Response. Provider shall respond to reported incidents according to the following classification:
  (a) Severity 1 (Platform Unavailable): Initial response within fifteen (15) minutes; resolution target of four (4) hours.
  (b) Severity 2 (Major Feature Degraded): Initial response within one (1) hour; resolution target of eight (8) business hours.
  (c) Severity 3 (Minor Issue): Initial response within four (4) business hours; resolution target of five (5) business days.

2.3 Service Credits. If Provider fails to meet the 99.5% monthly availability threshold, Customer shall receive service credits as follows: availability between 99.0% and 99.49% earns a 5% credit; availability between 95.0% and 98.99% earns a 10% credit; availability below 95.0% earns a 25% credit. Credits are applied against the next invoice and do not exceed the monthly subscription fee.

SECTION 3 — DATA PROTECTION AND SECURITY

3.1 Encryption. All Customer Data shall be encrypted at rest using AES-256 and in transit using TLS 1.2 or higher. Provider shall rotate encryption keys annually or upon Customer's written request.

3.2 Access Controls. Provider shall enforce role-based access controls (RBAC) limiting access to Customer Data to only those Provider personnel with a documented business need. Provider shall conduct quarterly access reviews and revoke unnecessary permissions within five (5) business days of each review.

3.3 Breach Notification. In the event of a confirmed Security Incident involving unauthorized access to Customer Data, Provider shall notify Customer in writing within forty-eight (48) hours of discovery. Notification shall include: (a) description of the incident; (b) categories and approximate number of affected records; (c) measures taken to contain the breach; (d) designated point of contact for ongoing communication.

3.4 Audit Rights. Customer may conduct or commission one (1) security audit per calendar year upon thirty (30) days' advance written notice. Provider shall make relevant documentation, logs, and personnel reasonably available during business hours. Customer shall bear its own audit costs.

SECTION 4 — INVOICING AND PAYMENT

4.1 Fees. Customer shall pay the annual subscription fee of $180,000 in four (4) equal quarterly installments of $45,000 each, due on the first business day of each calendar quarter.

4.2 Late Payment. Any amount not paid within thirty (30) days of the invoice date shall accrue interest at the lesser of 1.5% per month or the maximum rate permitted by applicable law.

4.3 Disputes. Customer must notify Provider of any invoice dispute within fifteen (15) days of receipt. The parties shall negotiate in good faith to resolve disputes within thirty (30) days. Undisputed amounts remain due regardless of any pending dispute.

SECTION 5 — TERM AND TERMINATION

5.1 Initial Term. This Agreement shall remain in effect for an initial term of thirty-six (36) months from the Effective Date.

5.2 Renewal. Upon expiration of the Initial Term, this Agreement shall automatically renew for successive twelve (12) month periods unless either party provides written notice of non-renewal at least ninety (90) days prior to the end of the then-current term.

5.3 Termination for Cause. Either party may terminate this Agreement upon sixty (60) days' written notice if the other party materially breaches this Agreement and fails to cure such breach within the sixty (60) day notice period.

5.4 Data Return. Upon termination or expiration, Provider shall make Customer Data available for export in machine-readable format for a period of ninety (90) days. After such period, Provider shall securely delete all Customer Data and certify destruction in writing.`,
  },
  policy: {
    fileName: 'Sample_Information_Security_Policy.txt',
    content: `MERIDIAN HEALTHCARE GROUP
INFORMATION SECURITY POLICY
Version 3.2 — Effective March 1, 2026

1. PURPOSE AND SCOPE

This Information Security Policy ("Policy") establishes the security requirements, controls, and procedures that all Meridian Healthcare Group employees, contractors, and authorized third parties ("Workforce Members") must follow when accessing, handling, or processing Meridian's information systems and protected data. This Policy applies to all information assets owned, leased, or managed by Meridian across all locations, including remote work environments.

2. DATA CLASSIFICATION

2.1 All information assets must be classified into one of four categories upon creation or receipt:
  (a) Public: Information approved for unrestricted distribution (marketing materials, press releases).
  (b) Internal: Information intended for internal business use only (org charts, internal memos, non-sensitive reports).
  (c) Confidential: Information that could cause harm to Meridian or its stakeholders if disclosed (financial records, strategic plans, vendor contracts, employee performance data).
  (d) Restricted: Information subject to legal, regulatory, or contractual protection requirements (PHI, PII, payment card data, trade secrets, attorney-client privileged materials).

2.2 Data owners must review and revalidate classifications annually or upon any material change in the data's sensitivity. Reclassification requests must be submitted to the Information Security Office ("ISO") via the ServiceNow GRC portal and are processed within ten (10) business days.

3. ACCESS MANAGEMENT

3.1 Principle of Least Privilege. Access to information systems shall be granted based on the minimum permissions necessary to perform assigned job functions. Requests for elevated access require written approval from the Workforce Member's direct manager and the system owner.

3.2 Onboarding. The Human Resources Department shall notify IT Security within one (1) business day of a new Workforce Member's start date. IT Security shall provision accounts and access rights prior to the start date based on the role-based access matrix maintained by IT Security.

3.3 Offboarding. Upon separation of any Workforce Member (voluntary or involuntary), Human Resources shall notify IT Security immediately. IT Security shall disable all accounts within four (4) hours of notification for involuntary separations and by end of business on the last working day for voluntary separations. Physical access badges must be collected by the departing Workforce Member's manager and returned to Facilities within twenty-four (24) hours.

3.4 Quarterly Access Reviews. IT Security shall conduct quarterly reviews of all privileged accounts (administrator, root, database admin). System owners must certify continued need for each privileged account within ten (10) business days of receiving the review request. Accounts not certified are suspended pending review.

4. INCIDENT RESPONSE

4.1 Reporting. Any Workforce Member who suspects or discovers a security incident must report it immediately to the ISO via the 24/7 security hotline (ext. 9911), email (security@meridianhcg.com), or the ServiceNow incident form. Reports must include: date/time of discovery, description of the incident, systems or data affected, and any actions already taken.

4.2 Triage. The ISO shall triage all reported incidents within one (1) hour of receipt and assign a severity classification:
  (a) Critical: Confirmed breach of Restricted data, active ransomware, or system compromise affecting patient care systems. Triggers immediate activation of the Incident Response Team (IRT) and notification to the CISO, General Counsel, and Chief Medical Officer.
  (b) High: Suspected breach, unauthorized access to Confidential data, or significant system outage. ISO begins investigation within two (2) hours.
  (c) Medium: Policy violation, phishing attempt without data loss, malware detection contained by endpoint protection. ISO investigates within one (1) business day.
  (d) Low: Failed login attempts, minor policy deviations, informational alerts. Logged and reviewed in weekly ISO meeting.

4.3 Containment and Eradication. For Critical and High incidents, the IRT shall implement containment measures within four (4) hours of classification. Containment strategies include network isolation, credential rotation, system imaging for forensic analysis, and activation of backup communication channels.

4.4 Post-Incident Review. A post-incident review shall be conducted within five (5) business days of incident closure for all Critical and High incidents. The review shall produce a written report documenting root cause, timeline, containment effectiveness, data impact assessment, and remediation recommendations. The CISO shall present findings to the Executive Committee within thirty (30) days.

5. ACCEPTABLE USE

5.1 Workforce Members shall not install unauthorized software on Meridian-managed devices. Software requests must be submitted through the IT Service Desk and approved by IT Security before installation.

5.2 Personal devices used to access Meridian systems must be enrolled in the Mobile Device Management (MDM) platform and comply with minimum security requirements: device encryption enabled, screen lock with biometric or six-digit PIN, current operating system version (within two major releases), and approved endpoint protection software installed.

5.3 Workforce Members shall not transmit Restricted or Confidential data via personal email accounts, unapproved messaging platforms, or removable media without prior written authorization from the ISO.

6. COMPLIANCE AND ENFORCEMENT

6.1 Compliance with this Policy is mandatory. Violations may result in disciplinary action up to and including termination of employment or contract, and referral to law enforcement where applicable.

6.2 The ISO shall conduct annual Policy compliance audits covering a random sample of at least twenty percent (20%) of all departments. Audit findings shall be reported to the CISO and department heads within fifteen (15) business days of audit completion.

6.3 This Policy shall be reviewed and updated at least annually by the ISO in consultation with Legal, HR, and Compliance. Material changes require approval from the CISO and General Counsel.`,
  },
  sop: {
    fileName: 'Sample_Vendor_Onboarding_SOP.txt',
    content: `STANDARD OPERATING PROCEDURE
VENDOR ONBOARDING AND DUE DILIGENCE
SOP-PROC-2026-041 | Version 2.1 | Effective: February 15, 2026

Department: Procurement | Process Owner: Director of Vendor Management
Review Cycle: Annual | Last Review: January 30, 2026

1. PURPOSE

This Standard Operating Procedure defines the step-by-step process for evaluating, approving, and onboarding new vendors and contractors. It ensures consistent due diligence, risk assessment, and compliance verification before any vendor is granted access to company systems, facilities, or data.

2. SCOPE

This SOP applies to all new vendor engagements where the annual contract value exceeds $10,000 or where the vendor will have access to Confidential or Restricted data, regardless of contract value.

3. PROCEDURE

STEP 1 — VENDOR REQUEST SUBMISSION
  3.1.1 The requesting department submits a New Vendor Request Form via the Procurement Portal (procurement.internal/new-vendor).
  3.1.2 Required fields: vendor legal name, primary contact, services to be provided, estimated annual spend, data access requirements (none, internal, confidential, restricted), and business justification.
  3.1.3 The Procurement Coordinator reviews the submission for completeness within two (2) business days. Incomplete forms are returned to the requester with specific missing-item notes.

STEP 2 — DUPLICATE AND CONFLICT CHECK
  3.2.1 The Procurement Coordinator searches the Vendor Master Database for existing relationships with the requested vendor (by legal name, DBA, and tax ID).
  3.2.2 If a match is found, the Coordinator notifies the requesting department and routes the request to the existing vendor's account manager for scope expansion evaluation.
  3.2.3 The Coordinator also runs a conflict-of-interest check against the Employee Disclosure Database. If any employee has a disclosed financial interest in the vendor, the request is flagged and routed to the Ethics & Compliance Officer for review before proceeding.

STEP 3 — RISK TIER CLASSIFICATION
  3.3.1 Based on the Vendor Request Form, the Procurement Coordinator assigns a risk tier:
    (a) Tier 1 (Critical): Annual spend over $500,000 OR access to Restricted data OR single-source dependency. Requires full due diligence package (Steps 4A through 4D).
    (b) Tier 2 (Elevated): Annual spend $100,000-$499,999 OR access to Confidential data. Requires standard due diligence (Steps 4A through 4C).
    (c) Tier 3 (Standard): Annual spend $10,000-$99,999 with no access to Confidential or Restricted data. Requires basic due diligence (Step 4A only).
  3.3.2 The Procurement Manager reviews and approves tier classification within one (1) business day. Disputed classifications are escalated to the Director of Vendor Management.

STEP 4A — FINANCIAL AND LEGAL SCREENING (All Tiers)
  3.4a.1 Run a Dun & Bradstreet credit report. Vendors with a D&B rating below 3 require a financial guarantee or prepayment terms.
  3.4a.2 Check OFAC Specially Designated Nationals List, System for Award Management (SAM) exclusion list, and state debarment registries.
  3.4a.3 Verify business registration, insurance certificates (general liability minimum $1M, cyber liability minimum $5M for Tier 1 and 2), and W-9/W-8BEN tax documentation.
  3.4a.4 If any screening returns adverse findings, the Procurement Coordinator prepares a Risk Exception Memo for the Director of Vendor Management and General Counsel.

STEP 4B — SECURITY ASSESSMENT (Tier 1 and 2)
  3.4b.1 Send the vendor the Security Questionnaire (SQ-2026, 127 questions covering access controls, encryption, incident response, business continuity, and subprocessor management).
  3.4b.2 The Information Security Office reviews completed questionnaires within ten (10) business days.
  3.4b.3 Vendors with material security gaps receive a Remediation Requirements Letter. Vendor must acknowledge and provide a remediation plan within fifteen (15) business days. Engagement may not proceed until the ISO approves the remediation plan or grants a documented risk exception.

STEP 4C — DATA PROTECTION REVIEW (Tier 1 and 2)
  3.4c.1 If the vendor will process personal data, the Privacy Office conducts a Data Protection Impact Assessment (DPIA).
  3.4c.2 The DPIA evaluates: categories of data processed, processing purposes, data transfer mechanisms (including cross-border), retention periods, and subprocessor chains.
  3.4c.3 If required, the Privacy Office negotiates a Data Processing Agreement (DPA) incorporating Standard Contractual Clauses for international transfers.

STEP 4D — ON-SITE ASSESSMENT (Tier 1 Only)
  3.4d.1 For Tier 1 vendors, the ISO may conduct an on-site security assessment at the vendor's primary facility.
  3.4d.2 On-site assessments cover physical security, data center controls, personnel screening procedures, and disaster recovery capabilities.
  3.4d.3 Assessment findings are documented in a Vendor Security Assessment Report shared with the Procurement Manager and requesting department head.

STEP 5 — APPROVAL AND CONTRACT EXECUTION
  3.5.1 The Procurement Manager compiles the complete due diligence package and routes it for approval:
    - Tier 3: Procurement Manager (sole approver)
    - Tier 2: Procurement Manager + requesting department VP
    - Tier 1: Procurement Manager + requesting department VP + CFO + General Counsel
  3.5.2 Approvers have five (5) business days to approve or reject. Silence after five (5) business days triggers an escalation reminder; silence after ten (10) business days triggers escalation to the next level.
  3.5.3 Upon approval, Legal drafts or reviews the vendor agreement using the approved template library. Contracts must incorporate the Standard Security Addendum for Tier 1 and 2 vendors.

STEP 6 — SYSTEM PROVISIONING AND ACCESS
  3.6.1 IT creates the vendor record in the ERP system and assigns a unique vendor ID.
  3.6.2 If system access is required, IT Security provisions accounts with permissions aligned to the access scope approved in the Vendor Request Form.
  3.6.3 Vendor personnel must complete Security Awareness Training (online, 30 minutes) before receiving system credentials.

STEP 7 — ONGOING MONITORING
  3.7.1 All vendors are subject to annual re-certification. The Procurement Coordinator initiates the re-certification process sixty (60) days before the contract anniversary date.
  3.7.2 Tier 1 vendors receive quarterly business reviews with the account manager and requesting department.
  3.7.3 Continuous monitoring alerts (credit watch, sanctions list updates, news monitoring) are configured for all Tier 1 vendors via the GRC platform.`,
  },
  'job-description': {
    fileName: 'Sample_Legal_Operations_Manager_JD.txt',
    content: `JOB DESCRIPTION

Position: Legal Operations Manager
Department: Legal
Reports To: General Counsel
Location: Philadelphia, PA (Hybrid — 3 days in office)
Employment Type: Full-Time, Exempt
Salary Range: $135,000 — $165,000 annually

POSITION SUMMARY

The Legal Operations Manager is responsible for optimizing the efficiency, cost-effectiveness, and strategic impact of the Legal Department. This role oversees legal technology platforms, manages outside counsel relationships and budgets, develops and maintains internal workflows and playbooks, and drives data-driven decision-making across all legal functions. The Legal Operations Manager serves as the operational backbone of a 12-person legal team supporting a $2B revenue organization across North America and EMEA.

RESPONSIBILITIES

1. Legal Technology Management
  - Administer and optimize the department's technology stack: contract lifecycle management (CLM) platform (Ironclad), matter management system (SimpleLegal), e-signature tool (DocuSign), and document management system (iManage).
  - Evaluate and recommend new legal technology solutions. Lead vendor selection processes including RFP creation, demo coordination, security review facilitation, and implementation project management.
  - Design and maintain CLM workflows including contract request intake, approval routing based on contract type and value thresholds, template selection, and obligation extraction.
  - Develop and publish monthly technology adoption dashboards showing usage rates, cycle time metrics, and self-service completion rates per business unit.

2. Outside Counsel Management
  - Manage relationships with the company's panel of twenty-five (25) approved outside counsel firms across litigation, regulatory, IP, employment, and transactional practices.
  - Review and approve all outside counsel invoices against the Outside Counsel Billing Guidelines. Ensure compliance with approved rate cards, staffing plans, and budget estimates. Flag invoices exceeding approved budgets by more than 10% for General Counsel review.
  - Conduct annual outside counsel performance reviews using a balanced scorecard: responsiveness (25%), quality of work product (25%), budget adherence (20%), diversity metrics (15%), and innovation/value-add (15%).
  - Negotiate annual rate increases. Target: hold aggregate rate increases to CPI or below. Prepare competitive analysis using Wolters Kluwer Legal Tracker benchmarking data.
  - Manage the Alternative Fee Arrangement (AFA) program. Identify matters suitable for fixed fees, success fees, or capped arrangements. Track AFA performance against hourly benchmarks and report savings quarterly.

3. Budget and Financial Management
  - Develop the annual Legal Department budget ($8.5M) in partnership with the General Counsel and Finance. Track and report actual-to-budget variance monthly.
  - Forecast quarterly outside counsel spend by practice area and matter type. Provide variance explanations for deviations exceeding 5% of quarterly forecast.
  - Process and approve all Legal Department purchase orders, subscription renewals, and conference/training expenditures under $25,000. Expenditures above $25,000 require General Counsel co-approval.
  - Prepare quarterly Legal Department financial reports for the CFO, including cost-per-matter analysis, cost avoidance metrics from in-housed work, and technology ROI calculations.

4. Process Design and Knowledge Management
  - Design, document, and maintain standard operating procedures for recurring legal processes: NDA execution (target: 24-hour turnaround for standard NDAs), vendor contract review (target: 5 business day turnaround), employment agreement generation, and board resolution preparation.
  - Build and maintain the Legal Department playbook library: negotiation playbooks per contract type (SaaS, professional services, licensing, procurement), clause libraries with approved fallback positions, and escalation decision trees.
  - Develop and deliver quarterly legal process training to business stakeholders covering self-service contract tools, legal request submission best practices, and common legal risk scenarios by department.
  - Manage the Legal Department intranet page. Ensure FAQs, templates, and contact information are current. Track page analytics to identify high-demand content areas.

5. Data Analytics and Reporting
  - Define and track Legal Department KPIs: average contract cycle time (by type), matter resolution time (by category), outside counsel spend (by firm and practice area), legal request volume (by department and type), and self-service adoption rates.
  - Build and maintain reporting dashboards in Power BI, pulling data from SimpleLegal, Ironclad, and the finance ERP.
  - Conduct quarterly portfolio reviews analyzing matter mix, spend trends, and resource allocation. Present findings and recommendations to the General Counsel and Deputy General Counsel.
  - Perform annual benchmarking against ACC (Association of Corporate Counsel) Legal Department metrics and CLOC (Corporate Legal Operations Consortium) survey data.

6. Compliance Support
  - Coordinate the annual compliance training schedule: Code of Conduct (all employees, January), Anti-Bribery/FCPA (customer-facing roles, March), Data Privacy Fundamentals (all employees, June), Insider Trading (officers and directors, September).
  - Manage the compliance certification tracking system. Ensure 100% completion rates within thirty (30) days of each training launch. Escalate non-completions to the employee's VP and HR Business Partner at the 21-day mark.
  - Maintain the Legal Hold management process. Issue and track litigation holds upon instruction from litigation counsel. Conduct quarterly hold reminder notifications. Release holds upon written authorization from the supervising attorney.

QUALIFICATIONS

Required:
  - Bachelor's degree from an accredited institution
  - 5+ years of legal operations experience in a corporate legal department or law firm
  - Demonstrated experience administering CLM, matter management, and e-billing platforms
  - Proficiency in data analysis and visualization tools (Excel, Power BI, or Tableau)
  - Experience managing outside counsel relationships and legal budgets exceeding $5M
  - Strong project management skills with experience leading cross-functional implementations

Preferred:
  - CLOC Certified Legal Operations Professional
  - Experience with AI-powered legal technology tools (contract analysis, document review, legal research)
  - Familiarity with HIPAA, GDPR, or financial services regulations
  - PMP or comparable project management certification`,
  },
  'corporate-plan': {
    fileName: 'Sample_Digital_Transformation_Plan.txt',
    content: `WESTFIELD MANUFACTURING, INC.
DIGITAL TRANSFORMATION STRATEGIC PLAN
FY2026 — FY2028

Prepared by: Office of the Chief Digital Officer
Approved by: Board of Directors, February 1, 2026

EXECUTIVE SUMMARY

Westfield Manufacturing is a 340-person industrial equipment manufacturer headquartered in Pittsburgh, PA, generating $185M in annual revenue across three product lines (hydraulic systems, pneumatic actuators, and precision valves). This three-year Digital Transformation Strategic Plan outlines the initiatives, investments, milestones, and governance structures required to modernize Westfield's operations, enhance customer experience, and position the company for sustained growth in an increasingly digital industrial landscape.

STRATEGIC OBJECTIVE 1 — MANUFACTURING EXECUTION SYSTEM (MES) IMPLEMENTATION

Current State: Production scheduling is managed via spreadsheets and tribal knowledge. Shop floor data (cycle times, defect rates, machine utilization) is captured manually and entered into the ERP system weekly, creating a 5-7 day data lag that prevents real-time decision-making.

Initiative 1.1 — MES Platform Selection and Deployment
  - Q1 2026: Issue RFP to three pre-qualified MES vendors (Siemens Opcenter, Rockwell Plex, AVEVA). Evaluation criteria: integration capability with existing Epicor ERP (30%), real-time OEE tracking (25%), IoT sensor compatibility (20%), total cost of ownership (15%), vendor support model (10%).
  - Q2 2026: Complete vendor selection, negotiate contract, and execute SOW. Budget: $1.2M for software licensing, implementation services, and first-year support.
  - Q3-Q4 2026: Phase 1 deployment on Hydraulic Systems production line (2 shifts, 45 operators). Includes IoT sensor installation on 12 CNC machines, barcode-based WIP tracking at 8 work centers, and integration with Epicor for automated work order consumption.
  - Q1-Q2 2027: Phase 2 deployment to Pneumatic Actuators and Precision Valves lines. Full plant coverage by June 30, 2027.
  - Success Metrics: Reduce data lag from 5-7 days to real-time. Improve OEE from 62% to 78% by end of FY2027. Reduce unplanned downtime by 30%.

Initiative 1.2 — Predictive Maintenance Program
  - Q3 2026: Install vibration, temperature, and acoustic sensors on 20 critical production assets (CNC lathes, hydraulic presses, test benches).
  - Q4 2026: Deploy ML-based anomaly detection model trained on 12 months of historical maintenance records and sensor baselines.
  - Q1 2027: Begin predictive maintenance scheduling. Transition from calendar-based PM (every 90 days) to condition-based PM triggered by model alerts.
  - Success Metrics: Reduce unplanned equipment failures by 40%. Reduce maintenance costs by 15% through elimination of unnecessary scheduled maintenance. Achieve model precision of 85% or higher (fewer than 15% false positive alerts).

STRATEGIC OBJECTIVE 2 — CUSTOMER EXPERIENCE DIGITIZATION

Current State: Customers place orders via email, phone, or fax to regional sales representatives. Order status inquiries require the sales rep to manually check the ERP system and relay information. Average quote-to-order cycle time is 11 business days. Customer satisfaction (NPS) is 34, below the industrial manufacturing benchmark of 42.

Initiative 2.1 — Customer Portal Development
  - Q2 2026: Launch self-service customer portal with the following capabilities: real-time order tracking with estimated delivery dates, quote request submission with configurator for standard product variants, invoice history and payment processing, technical documentation library (CAD files, spec sheets, installation guides).
  - Q3 2026: Add portal analytics dashboard for customer procurement teams showing order history, spend analysis, and lead time trends.
  - Q4 2026: Integrate portal with Salesforce CRM for unified customer 360 view accessible to sales representatives.
  - Success Metrics: Achieve 60% customer portal adoption within 12 months. Reduce order status inquiry calls by 50%. Improve NPS from 34 to 45 by end of FY2027.

Initiative 2.2 — CPQ (Configure-Price-Quote) Automation
  - Q1 2027: Implement Salesforce CPQ for standard product configurations. Rules engine encodes pricing logic (volume discounts, material surcharges, expedite fees), product compatibility constraints, and approval thresholds.
  - Q2 2027: Extend CPQ to engineered-to-order (ETO) products with parametric pricing models developed in partnership with Engineering.
  - Success Metrics: Reduce average quote cycle time from 11 days to 3 days for standard products, 7 days for ETO. Reduce pricing errors from 8% to under 1%.

STRATEGIC OBJECTIVE 3 — DATA AND ANALYTICS FOUNDATION

Current State: Data is siloed across Epicor ERP, Salesforce CRM, standalone Excel models, and departmental Access databases. No central data warehouse exists. Monthly reporting requires 3-4 days of manual data gathering and reconciliation by the Finance team.

Initiative 3.1 — Enterprise Data Warehouse
  - Q2 2026: Deploy Snowflake cloud data warehouse with ETL pipelines (Fivetran) connecting Epicor, Salesforce, MES (once deployed), HRIS (ADP), and financial planning tool (Adaptive Planning).
  - Q3 2026: Build core data models: sales pipeline, order-to-cash, production performance, inventory health, workforce analytics.
  - Q4 2026: Deploy self-service analytics via Power BI. Train 25 designated "data champions" (one per department/function) on dashboard creation, data quality monitoring, and KPI definition.
  - Success Metrics: Reduce monthly reporting cycle from 3-4 days to same-day automated delivery. Achieve 90% data quality score (completeness, accuracy, timeliness) across core domains within 12 months.

Initiative 3.2 — AI-Powered Demand Forecasting
  - Q1 2027: Deploy demand forecasting model using 5 years of historical order data, macroeconomic indicators (industrial production index, PMI), and customer-level buying patterns.
  - Q2 2027: Integrate forecast output with production planning and procurement. Automate safety stock calculations and purchase order suggestions for top 50 raw materials (representing 80% of material spend).
  - Success Metrics: Improve forecast accuracy (MAPE) from 25% to under 12%. Reduce raw material stockouts by 60%. Reduce excess inventory carrying costs by 20%.

STRATEGIC OBJECTIVE 4 — WORKFORCE ENABLEMENT

Initiative 4.1 — Digital Skills Training Program
  - Q1 2026: Assess current digital literacy across all departments using the Digital Skills Assessment Framework. Identify gaps by role category (executive, manager, individual contributor, shop floor operator).
  - Q2-Q3 2026: Deploy role-specific training tracks via LinkedIn Learning: data literacy for managers, Power BI for analysts, portal administration for IT, MES operation for shop floor supervisors.
  - Ongoing: Incorporate digital competency criteria into annual performance reviews starting FY2027.
  - Success Metrics: Achieve 80% workforce digital literacy baseline score by end of FY2027. Ensure 100% of managers complete data literacy training within 6 months.

Initiative 4.2 — Change Management and Communication
  - Establish a Digital Transformation Steering Committee meeting biweekly, chaired by the CDO, with representatives from each business unit (Operations, Sales, Finance, HR, Engineering, IT).
  - Publish monthly "Digital Digest" internal newsletter highlighting wins, upcoming changes, and training opportunities.
  - Conduct quarterly town halls with live demos of newly deployed capabilities.
  - Assign "Digital Champions" in each department to serve as first-line support, feedback collectors, and adoption advocates.

GOVERNANCE AND INVESTMENT

Total 3-Year Investment: $4.8M
  - Year 1 (FY2026): $2.1M (MES Phase 1, data warehouse, portal, training)
  - Year 2 (FY2027): $1.8M (MES Phase 2, CPQ, AI forecasting, analytics expansion)
  - Year 3 (FY2028): $0.9M (optimization, advanced analytics, continuous improvement)

Governance: The CDO reports monthly to the CEO and quarterly to the Board on initiative status, budget adherence, and KPI progress. Each initiative has a designated project owner, a Steering Committee sponsor, and a documented risk register reviewed monthly.

Expected ROI: Cumulative efficiency gains and cost reductions projected at $6.2M over the 3-year period, yielding a net ROI of 29%. Payback period: 22 months from initial deployment.`,
  },
};

app.get('/api/samples', (_req, res) => {
  const samples = Object.entries(SAMPLE_DOCUMENTS).map(([type, doc]) => ({
    type,
    fileName: doc.fileName,
    sizeBytes: Buffer.byteLength(doc.content, 'utf-8'),
  }));
  res.json({ samples });
});

app.get('/api/samples/:type', (req, res) => {
  const doc = SAMPLE_DOCUMENTS[req.params.type];
  if (!doc) {
    res.status(404).json({ error: `No sample for type: ${req.params.type}. Available: ${Object.keys(SAMPLE_DOCUMENTS).join(', ')}` });
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName}"`);
  res.send(doc.content);
});

// ─── Health Check ────────────────────────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'TLE TPI', port: PORT });
});

// ─── Start Server ────────────────────────────────────────────────────────

app.listen(PORT, () => {
  serverLogger.info(`TLE TIRO Process Intelligence running on port ${PORT}`);
  serverLogger.info('Endpoints:');
  serverLogger.info('  POST /api/analyze          — Upload documents');
  serverLogger.info('  GET  /api/analyze/:id/stream  — SSE progress');
  serverLogger.info('  GET  /api/analyze/:id/results — Fetch results');
});

// ─── Memory Cleanup — purge analysis results older than 1 hour ──────────
setInterval(() => {
  const cutoff = Date.now() - 3_600_000;
  for (const [id, result] of analysisResults) {
    if (new Date(result.completedAt).getTime() < cutoff) {
      analysisResults.delete(id);
      analysisProgress.delete(id);
      serverLogger.info(`Purged stale analysis ${id}`);
    }
  }
}, 300_000);
