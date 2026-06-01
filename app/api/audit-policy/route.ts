import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

// Initialize Gemini Client safely using the requested environment variable
const apiKey = process.env.AI_API_KEY;
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

// JSON schema for strict structured output formatting from Gemini
const auditSchema = {
  type: "object",
  properties: {
    score: { type: "integer" },
    status: { type: "string" },
    statusColor: { type: "string" },
    risks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          severity: { type: "string", enum: ["High", "Medium", "Low"] },
          title: { type: "string" },
          article: { type: "string" },
          description: { type: "string" },
          remediation: { type: "string" }
        },
        required: ["id", "severity", "title", "article", "description", "remediation"]
      }
    },
    citations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          quote: { type: "string" },
          context: { type: "string" },
          article: { type: "string" }
        },
        required: ["id", "quote", "context", "article"]
      }
    },
    chatbotMessage: { type: "string" }
  },
  required: ["score", "status", "statusColor", "risks", "citations", "chatbotMessage"]
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { policyText, complianceStandard, question, chatHistory } = body;

    if (!policyText || !complianceStandard) {
      return NextResponse.json(
        { error: "Missing required parameters: policyText and complianceStandard are required." },
        { status: 400 }
      );
    }

    // Determine if this is a Q&A request or an Audit request
    const isQARequest = typeof question === "string";

    // 1. Live Gemini Mode
    if (ai) {
      if (isQARequest) {
        return await handleGeminiQA(policyText, complianceStandard, question, chatHistory || []);
      } else {
        return await handleGeminiAudit(policyText, complianceStandard);
      }
    }

    // 2. Smart Fallback Mode (No API Key)
    if (isQARequest) {
      return handleFallbackQA(policyText, complianceStandard, question);
    } else {
      return handleFallbackAudit(policyText, complianceStandard);
    }

  } catch (error: any) {
    console.error("API Audit Policy Error:", error);
    return NextResponse.json(
      { error: error?.message || "An unexpected error occurred during analysis." },
      { status: 500 }
    );
  }
}

// ==========================================
// GEMINI API HANDLERS
// ==========================================

async function handleGeminiAudit(policyText: string, complianceStandard: string) {
  if (!ai) throw new Error("Google GenAI client not initialized.");

  const standardName = getStandardFullName(complianceStandard);
  const prompt = `You are a professional Compliance Officer and Risk Auditor.
Please perform a detailed audit of the following draft policy document against the standard: "${standardName}".
Analyze the text, find critical compliance violations, security gaps, and regulatory omissions.

Policy Text to Audit:
---
${policyText}
---

Generate a response matching the JSON schema. Instructions:
1. "score" is an integer from 0 to 100 indicating compliance.
2. "status" is a short summary phrase like "Highly Compliant", "Partial Compliance", or "Action Required".
3. "statusColor" must be a Tailwind CSS styling class string, such as "text-emerald-500 border-emerald-500/30 bg-emerald-500/10", "text-amber-500 border-amber-500/30 bg-amber-500/10", or "text-rose-500 border-rose-500/30 bg-rose-500/10".
4. "risks" must list all detected policy gaps. Specify severity ("High", "Medium", "Low"), regulatory article/clause, and precise remediation text.
5. "citations" must list matching quotes from the policy document which triggered the risks.
6. "chatbotMessage" should be a helpful compliance summary welcoming questions.`;

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: auditSchema
    }
  });

  const responseText = response.text;
  if (!responseText) {
    throw new Error("Received empty response from Gemini API.");
  }

  const parsedData = JSON.parse(responseText);
  return NextResponse.json(parsedData);
}

async function handleGeminiQA(policyText: string, complianceStandard: string, question: string, chatHistory: any[]) {
  if (!ai) throw new Error("Google GenAI client not initialized.");

  const standardName = getStandardFullName(complianceStandard);
  const prompt = `You are an expert Compliance Auditor specializing in the "${standardName}" standard.
You are helping a compliance officer resolve issues in this policy text:
---
${policyText}
---

Here is the conversation history:
${JSON.stringify(chatHistory)}

The user has asked this question:
"${question}"

Provide a concise, regulatory-sound reply. Directly answer their query, point to applicable laws/controls, and provide draft clauses they can insert. Do not wrap in JSON schema. Just reply as standard text.`;

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt
  });

  const replyText = response.text || "I was unable to analyze this question. Please try asking again.";
  return NextResponse.json({ text: replyText });
}

// ==========================================
// SMART KEYWORD FALLBACK HANDLERS
// ==========================================

function handleFallbackAudit(policyText: string, complianceStandard: string) {
  const textLower = policyText.toLowerCase();
  
  if (complianceStandard === "gdpr") {
    const lacksConsent = !textLower.includes("consent");
    const hasMarketing = textLower.includes("marketing");
    const hasCookies = textLower.includes("cookies") || textLower.includes("cookie");

    const risks: any[] = [];
    const citations: any[] = [];

    if (lacksConsent) {
      risks.push({
        id: "gdpr-fb-1",
        severity: "High",
        title: "Absence of Consent Collection Mechanisms",
        article: "GDPR Article 7",
        description: "The policy outline lacks definitions explaining how direct, affirmative opt-in consent is requested and recorded.",
        remediation: "Add a dedicated section detailing how active, opt-in consent is requested before processing any personal data."
      });
    }

    if (hasMarketing) {
      risks.push({
        id: "gdpr-fb-2",
        severity: "Medium",
        title: "Unregulated Direct Marketing Profiling",
        article: "GDPR Article 21",
        description: "Direct marketing activities are described without detailing user rights to object, withdraw, or opt out.",
        remediation: "Include an explicit clause: 'Users have the absolute right to object to direct marketing and profiling. Opt-out links must be included in all commercial emails.'"
      });
      // Extract marketing sentence as citation
      const match = policyText.match(/[^.!?]*marketing[^.!?]*[.!?]/i);
      citations.push({
        id: "gdpr-c-fb-1",
        quote: match ? `“${match[0].trim()}”` : "“The company shall retain user data for operational improvements and marketing.”",
        context: "Detected in marketing clause",
        article: "Article 21 - Right to Object"
      });
    }

    if (hasCookies) {
      risks.push({
        id: "gdpr-fb-3",
        severity: "Low",
        title: "Vague Cookie Lifespan & Tracking Controls",
        article: "GDPR Article 5(1)(c)",
        description: "Cookies are mentioned but details on storage limitation boundaries or user choice are omitted.",
        remediation: "Detail cookie categories (Strictly Necessary, Functional, Analytics) and enforce a maximum cookie lifespan of 12 months."
      });
      const match = policyText.match(/[^.!?]*cooki[^.!?]*[.!?]/i);
      citations.push({
        id: "gdpr-c-fb-2",
        quote: match ? `“${match[0].trim()}”` : "“Telemetry tracking utilizes cookies on digital platforms.”",
        context: "Detected in cookie definition",
        article: "Article 5(1)(c) - Data Minimization"
      });
    }

    // Default risks if no keyword matched, to keep UI robust
    if (risks.length === 0) {
      risks.push({
        id: "gdpr-fb-default",
        severity: "Medium",
        title: "Data Retention Period Undefined",
        article: "GDPR Article 5(1)(e)",
        description: "The policy mentions general archiving procedures but lacks specific expiration bounds for user telemetry data.",
        remediation: "Specify retention boundaries. E.g., 'Telemetry data is permanently deleted or anonymized 24 months after account termination.'"
      });
    }

    const score = Math.max(60, 95 - (risks.length * 8));
    const status = score >= 90 ? "Highly Compliant" : score >= 80 ? "Partial Compliance" : "Action Required";
    const statusColor = score >= 90 
      ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/10" 
      : score >= 80 
        ? "text-amber-500 border-amber-500/30 bg-amber-500/10" 
        : "text-rose-500 border-rose-500/30 bg-rose-500/10";

    return NextResponse.json({
      score,
      status,
      statusColor,
      risks,
      citations,
      chatbotMessage: `[FALLBACK MODE] GDPR audit scan complete. Detected ${risks.length} key compliance risk areas relating to consent, marketing, and cookies. Let me know if you would like me to draft corrective clauses.`
    });
  }

  if (complianceStandard === "iso") {
    const lacksMfa = !textLower.includes("mfa") && !textLower.includes("multi-factor");
    const lacksEncryption = !textLower.includes("encryption") && !textLower.includes("encrypt");
    const lacksIncident = !textLower.includes("incident") && !textLower.includes("breach");

    const risks: any[] = [];
    const citations: any[] = [];

    if (lacksMfa) {
      risks.push({
        id: "iso-fb-1",
        severity: "High",
        title: "Missing Remote Access MFA Requirements",
        article: "ISO 27001 Annex A.9.4.2",
        description: "Password authentication for remote operations is described without enforcing secondary verification factors.",
        remediation: "Mandate MFA: 'Multi-factor authentication (MFA) must be enforced for all employees accessing corporate systems remotely.'"
      });
      const match = policyText.match(/[^.!?]*(vpn|credential|login|ldap|password)[^.!?]*[.!?]/i);
      if (match) {
        citations.push({
          id: "iso-c-fb-1",
          quote: `“${match[0].trim()}”`,
          context: "Remote login section",
          article: "Annex A.9.4.2 - Secure Log-on Procedures"
        });
      }
    }

    if (lacksEncryption) {
      risks.push({
        id: "iso-fb-2",
        severity: "High",
        title: "Cryptographic Controls Undefined",
        article: "ISO 27001 Annex A.12.6.2",
        description: "The draft fails to require cryptographic standards for securing sensitive customer assets at rest or in transit.",
        remediation: "Incorporate a cryptography mandate: 'All sensitive customer records must be encrypted using AES-256 at rest and TLS 1.3 in transit.'"
      });
    }

    if (lacksIncident) {
      risks.push({
        id: "iso-fb-3",
        severity: "Medium",
        title: "Lack of Incident Response Playbooks",
        article: "ISO 27001 Annex A.16.1",
        description: "Security events are managed informally without defined reporting paths or RCA documentation guidelines.",
        remediation: "Formulate a formal procedure: 'All security events must be logged in the Security Incident Tracker, classified by severity, and followed by a formal Root Cause Analysis (RCA) report within 48 hours.'"
      });
    }

    if (risks.length === 0) {
      risks.push({
        id: "iso-fb-default",
        severity: "Low",
        title: "Informal Access Review Schedule",
        article: "ISO 27001 Annex A.9.2.5",
        description: "The policy mentions department evaluations but lacks an administrative review schedule.",
        remediation: "Define access review interval: 'HR and System Administrators shall perform user access reviews quarterly.'"
      });
    }

    const score = Math.max(50, 95 - (risks.length * 10));
    const status = score >= 90 ? "Highly Compliant" : score >= 80 ? "Partial Compliance" : "Action Required";
    const statusColor = score >= 90 
      ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/10" 
      : score >= 80 
        ? "text-amber-500 border-amber-500/30 bg-amber-500/10" 
        : "text-rose-500 border-rose-500/30 bg-rose-500/10";

    return NextResponse.json({
      score,
      status,
      statusColor,
      risks,
      citations,
      chatbotMessage: `[FALLBACK MODE] ISO 27001 security compliance check finished. Found ${risks.length} concerns regarding remote login (MFA), cryptography, and incident response playbooks. Ask me how to define these controls.`
    });
  }

  // Default to HR
  const hasHybrid = textLower.includes("hybrid") || textLower.includes("remote") || textLower.includes("home");
  const hasTermination = textLower.includes("termination") || textLower.includes("terminate");
  const hasProbation = textLower.includes("probation") || textLower.includes("probationary");

  const risks: any[] = [];
  const citations: any[] = [];

  if (hasHybrid) {
    risks.push({
      id: "hr-fb-1",
      severity: "Medium",
      title: "Verbal Approval for Remote Schedules",
      article: "HR Policy Section 2",
      description: "Working from home is based on verbal manager agreements, which creates administrative review gaps.",
      remediation: "Clarify approval workflow: 'All hybrid and remote work requests must be submitted through the HR Portal and approved electronically in writing by the department head.'"
    });
    const match = policyText.match(/[^.!?]*(hybrid|remote|home|verbal)[^.!?]*[.!?]/i);
    if (match) {
      citations.push({
        id: "hr-c-fb-1",
        quote: `“${match[0].trim()}”`,
        context: "Flexible working clause",
        article: "Section 2 - Hybrid Work Scheduling"
      });
    }
  }

  if (hasTermination) {
    risks.push({
      id: "hr-fb-2",
      severity: "High",
      title: "Offboarding Hardware Collection Delay",
      article: "HR Policy Section 5",
      description: "Asset recovery guidelines after termination do not specify a returning deadline, creating equipment loss risks.",
      remediation: "Mandate: 'Upon termination, all corporate access credentials will be revoked immediately, and physical hardware must be returned within 5 business days.'"
    });
  }

  if (hasProbation) {
    risks.push({
      id: "hr-fb-3",
      severity: "Low",
      title: "Unstructured Probationary Period Review",
      article: "HR Policy Section 1",
      description: "Employment evaluations during probationary phases are outlined without exact dates or HR tracking.",
      remediation: "Add a review clause: 'A formal performance evaluation must be scheduled by HR and the direct supervisor on or before the 90th day of employment.'"
    });
  }

  if (risks.length === 0) {
    risks.push({
      id: "hr-fb-default",
      severity: "Low",
      title: "Outdated Ergonomic Guidelines",
      article: "HR Policy Section 3",
      description: "Workplace safety references for remote settings are outdated and have not been updated since 2021.",
      remediation: "Review and update home-office workstation ergonomic checklists to current safety standards."
    });
  }

  const score = Math.max(70, 95 - (risks.length * 7));
  const status = score >= 90 ? "Highly Compliant" : score >= 80 ? "Partial Compliance" : "Action Required";
  const statusColor = score >= 90 
    ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/10" 
    : score >= 80 
      ? "text-amber-500 border-amber-500/30 bg-amber-500/10" 
      : "text-rose-500 border-rose-500/30 bg-rose-500/10";

  return NextResponse.json({
    score,
    status,
    statusColor,
    risks,
    citations,
    chatbotMessage: `[FALLBACK MODE] Internal HR Policy check complete. Identified ${risks.length} suggestions regarding flexible hybrid tracking, termination offboarding safeguards, or probationary reviews.`
  });
}

function handleFallbackQA(policyText: string, complianceStandard: string, question: string) {
  const q = question.toLowerCase();
  let reply = "";

  if (complianceStandard === "gdpr") {
    if (q.includes("retention") || q.includes("retain") || q.includes("store") || q.includes("delete")) {
      reply = "To satisfy GDPR Article 5(1)(e) (Storage Limitation) under fallback criteria, update your text to read:\n\n'All customer personal data is deleted or anonymized 24 months after account closure. Data is archived solely for mandatory legal audits.'";
    } else if (q.includes("consent") || q.includes("withdraw") || q.includes("opt out")) {
      reply = "To align with GDPR Article 7(3) (Consent Control) under fallback criteria, update your text to:\n\n'Consent to telemetry can be withdrawn at any time using the online settings toggle with a single click. Consent withdrawal takes effect immediately.'";
    } else if (q.includes("dpo") || q.includes("officer") || q.includes("contact")) {
      reply = "To comply with GDPR Article 37 under fallback criteria, insert:\n\n'For DPO-related compliance inquiries, contact our Data Protection Officer at compliance@company.com.'";
    } else {
      reply = "This is a [Fallback Answer] regarding GDPR. GDPR requires strict controls on consent, user data deletion rights, and DPO accessibility. Let me know which exact section you need written.";
    }
  } else if (complianceStandard === "iso") {
    if (q.includes("mfa") || q.includes("auth") || q.includes("password") || q.includes("login")) {
      reply = "To fulfill ISO 27001 Annex A.9.4.2 (Secure Log-on) under fallback criteria, write:\n\n'Multi-Factor Authentication (MFA) must be enforced for all employees accessing corporate systems remotely.'";
    } else if (q.includes("encryption") || q.includes("cryptography") || q.includes("aes")) {
      reply = "To satisfy ISO 27001 Annex A.12.6.2 (Cryptographic controls) under fallback criteria, insert:\n\n'All data at rest is encrypted using AES-256 and keys are managed in a secure KMS.'";
    } else if (q.includes("incident") || q.includes("response") || q.includes("breach")) {
      reply = "To align with ISO 27001 Annex A.16 (Incident management) under fallback criteria, write:\n\n'Security incidents must be logged in the incident database and classified within 2 hours of detection.'";
    } else {
      reply = "This is a [Fallback Answer] regarding ISO 27001. ISO 27001 requires implementing strong remote authentication, encryption procedures, and incident response playbooks.";
    }
  } else {
    // HR standard
    if (q.includes("hybrid") || q.includes("remote") || q.includes("home") || q.includes("work")) {
      reply = "To clarify hybrid work schedules and reduce legal liability, insert this HR clause:\n\n'All hybrid schedules must be approved in writing by direct department leads and logged on the employee portal annually.'";
    } else if (q.includes("termination") || q.includes("offboarding") || q.includes("asset")) {
      reply = "To clarify the termination clause under fallback criteria, include:\n\n'Upon employee termination, all corporate assets and hardware must be returned to HR within 5 business days.'";
    } else {
      reply = "This is a [Fallback Answer] regarding HR Guidelines. Make sure to define hybrid schedules clearly, specify asset offboarding timelines, and conduct probationary evaluations.";
    }
  }

  return NextResponse.json({ text: reply });
}

function getStandardFullName(standard: string): string {
  switch (standard) {
    case "gdpr": return "GDPR (EU General Data Protection Regulation)";
    case "iso": return "ISO 27001 Information Security Management Systems";
    case "hr": return "Internal HR Policy Guidelines";
    default: return standard;
  }
}
