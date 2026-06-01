"use client";

import React, { useState, useEffect, useRef } from "react";

// Interfaces for UI Data Types
interface Risk {
  id: string;
  severity: "High" | "Medium" | "Low";
  title: string;
  article: string;
  description: string;
  remediation: string;
}

interface Citation {
  id: string;
  quote: string;
  context: string;
  article: string;
}

interface AuditResult {
  score: number;
  status: string;
  statusColor: string;
  risks: Risk[];
  citations: Citation[];
  chatbotMessage?: string;
}

interface Message {
  id: string;
  sender: "user" | "ai" | "system";
  text: string;
  timestamp: string;
}

// Sample Policy Draft Templates to auto-populate upon file selection
const POLICY_TEMPLATES: Record<string, string> = {
  gdpr: `GDPR COMPLIANCE POLICY - DRAFT V2.4

1. Purpose and Scope
This policy defines the data collection and storage rules for our digital platforms.

2. Consent Management
Consent to process user data is obtained during sign-up. If a user wishes to withdraw consent or opt out of telemetry tracking, they must contact our corporate compliance helpdesk by writing a certified letter to the main office address.

3. Data Retention and Archival
The company collects customer names, billing logs, and browsing behavior history. To support business intelligence operations and product refinement, the company shall retain user data for as long as deemed necessary for operational improvements and marketing, without general expiration dates.

4. DPO Assignment
We have appointed an internal Data Protection Officer (DPO) to oversee legal obligations.`,

  iso: `INFORMATION SECURITY MANAGEMENT SYSTEMS (ISMS) HANDBOOK

1. System Access Controls
The organization restricts access to critical databases based on department definitions. 

2. Remote Working Protocols
Employees accessing the internal VPN or server consoles from home may log in using their primary LDAP network credentials (username and password). MFA keys are optional for remote users unless access involves root database schemas.

3. Information Security Incident Management
All security events should be reported to team leads, who will decide if any action is needed. There is no mandatory logging of minor network alerts.

4. Audits & Access Reviews
User access rights are reviewed periodically, usually during annual company cleanups.`,

  hr: `CORPORATE OPERATIONS HANDBOOK - HYBRID OPERATIONS

1. Workplace Accommodations
We support flexible working options to promote work-life integration.

2. Working from Home
Arrangements for working from home are left to the discretion of individual managers and team-level verbal agreements. Formal tracking is not required for team members working less than 3 days per week remotely.

3. Remote Equipment Safety
Employees working remotely are encouraged to practice good ergonomics. Our workspace guidelines were last updated in October 2021 and are available on the old intranet repository.`
};

export default function Home() {
  const [activeStandard, setActiveStandard] = useState<string>("gdpr");
  const [policyText, setPolicyText] = useState<string>("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState<boolean>(false);
  
  // Auditing States
  const [auditState, setAuditState] = useState<"idle" | "loading" | "done">("idle");
  const [loadingProgress, setLoadingProgress] = useState<string>("");
  const [currentResults, setCurrentResults] = useState<AuditResult | null>(null);
  
  // Q&A States
  const [qaHistory, setQaHistory] = useState<Message[]>([]);
  const [chatInput, setChatInput] = useState<string>("");
  const [isBotTyping, setIsBotTyping] = useState<boolean>(false);
  
  // Toast Alert Notification State
  const [toast, setToast] = useState<{ message: string; type: "error" | "success" | "info" } | null>(null);
  
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Auto-populate document editor when the selected standard changes
  useEffect(() => {
    if (auditState !== "loading") {
      setPolicyText(POLICY_TEMPLATES[activeStandard] || "");
      setFileName(null);
    }
  }, [activeStandard]);

  // Auto-scroll chat window when messages update
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [qaHistory, isBotTyping]);

  // Auto-dismiss toast alerts after 4 seconds
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        setToast(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (message: string, type: "error" | "success" | "info" = "error") => {
    setToast({ message, type });
  };

  // Drag and Drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      setFileName(file.name);
      setPolicyText(POLICY_TEMPLATES[activeStandard] || "");
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setFileName(file.name);
      setPolicyText(POLICY_TEMPLATES[activeStandard] || "");
    }
  };

  // Real fetch implementation connecting to Gemini API & Fallback
  const triggerAudit = async () => {
    if (!policyText.trim() && !fileName) return;

    setAuditState("loading");
    setLoadingProgress("Initializing compliance analysis...");

    const stages = [
      "Analyzing policy text structure...",
      "Scanning standard regulations...",
      "Evaluating potential risk boundaries..."
    ];
    
    let stageIndex = 0;
    const progressTimer = setInterval(() => {
      if (stageIndex < stages.length) {
        setLoadingProgress(stages[stageIndex]);
        stageIndex++;
      }
    }, 1100);

    try {
      const response = await fetch("/api/audit-policy", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          policyText,
          complianceStandard: activeStandard
        })
      });

      clearInterval(progressTimer);

      if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(errorBody.error || `HTTP error! Status: ${response.status}`);
      }

      const resultsData: AuditResult = await response.json();
      
      setCurrentResults(resultsData);
      setAuditState("done");
      
      // Set chatbot message based on backend analysis
      setQaHistory([
        {
          id: "welcome-ai",
          sender: "ai",
          text: resultsData.chatbotMessage || `Audit completed for ${
            activeStandard === "gdpr" ? "GDPR Compliance" : activeStandard === "iso" ? "ISO 27001 Security" : "Internal HR Guidelines"
          }. Let's discuss how to resolve the identified risk gaps.`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
      
      showToast("Compliance audit completed successfully.", "success");

    } catch (err: any) {
      clearInterval(progressTimer);
      setAuditState("idle");
      showToast(err.message || "Failed to process compliance audit. Verify server connection.");
    }
  };

  // Real Q&A chat endpoint connection
  const submitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: chatInput,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };

    setQaHistory(prev => [...prev, userMessage]);
    const questionText = chatInput;
    setChatInput("");
    setIsBotTyping(true);

    try {
      const response = await fetch("/api/audit-policy", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          policyText,
          complianceStandard: activeStandard,
          question: questionText,
          chatHistory: qaHistory.map(msg => ({ sender: msg.sender, text: msg.text }))
        })
      });

      if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(errorBody.error || `HTTP error! Status: ${response.status}`);
      }

      const resData = await response.json();

      const aiReply: Message = {
        id: `ai-${Date.now()}`,
        sender: "ai",
        text: resData.text || "I was unable to analyze this question. Please try again.",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };

      setQaHistory(prev => [...prev, aiReply]);

    } catch (err: any) {
      showToast(`Chat error: ${err.message || "Failed to connect to AI Auditor."}`);
    } finally {
      setIsBotTyping(false);
    }
  };

  const score = currentResults?.score || 0;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  const getScoreColorClass = (sc: number) => {
    if (sc >= 90) return "stroke-emerald-500 text-emerald-500 shadow-emerald-500/20";
    if (sc >= 80) return "stroke-amber-500 text-amber-500 shadow-amber-500/20";
    return "stroke-rose-500 text-rose-500 shadow-rose-500/20";
  };

  return (
    <div className="flex-1 bg-slate-950 text-slate-100 flex flex-col font-sans select-none antialiased min-h-screen">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-md px-6 py-4 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-tr from-indigo-600 to-blue-500 p-2 rounded-lg shadow-lg">
            <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-slate-100 via-indigo-200 to-slate-200 bg-clip-text text-transparent">
              AI Corporate Policy & Compliance Auditor
            </h1>
            <p className="text-xs text-slate-400">Secure Enterprise Risk Assessment Engine</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1 bg-slate-800 border border-slate-700 rounded-full">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-xs font-medium text-slate-300">Auditor-L4 Active</span>
          </div>
        </div>
      </header>

      {/* Main Grid Layout */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Input Section */}
        <section className="lg:col-span-6 flex flex-col gap-6 h-full">
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 shadow-2xl flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-semibold text-slate-200 flex items-center gap-2">
                <svg className="w-5 h-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Document Input & Setup
              </h2>
              <span className="text-xs text-slate-400">PDF, DOCX, TXT</span>
            </div>

            {/* Compliance Selector */}
            <div className="flex flex-col gap-2">
              <label htmlFor="standard-selector" className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Select Compliance Target Standard
              </label>
              <div className="relative">
                <select
                  id="standard-selector"
                  disabled={auditState === "loading"}
                  value={activeStandard}
                  onChange={(e) => setActiveStandard(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg py-3 px-4 text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition appearance-none text-sm cursor-pointer disabled:opacity-50"
                >
                  <option value="gdpr">GDPR Compliance (EU Personal Data protection)</option>
                  <option value="iso">ISO 27001 Security Standard (Information Security)</option>
                  <option value="hr">Internal HR Policy Guidelines (Workplace Safety & Hybrid)</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-slate-400">
                  <svg className="fill-current h-4 w-4" viewBox="0 0 20 20">
                    <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                  </svg>
                </div>
              </div>
            </div>

            {/* File Upload zone */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Upload Policy Document
              </span>
              <div
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-lg p-6 flex flex-col items-center justify-center gap-3 transition-all duration-300 cursor-pointer ${
                  dragActive 
                    ? "border-indigo-500 bg-indigo-500/5" 
                    : fileName 
                      ? "border-emerald-500/60 bg-emerald-500/5" 
                      : "border-slate-700 hover:border-slate-600 bg-slate-950"
                }`}
              >
                <input
                  id="file-upload"
                  type="file"
                  accept=".txt,.pdf,.docx"
                  onChange={handleFileSelect}
                  disabled={auditState === "loading"}
                  className="hidden"
                />
                <label htmlFor="file-upload" className="flex flex-col items-center cursor-pointer w-full h-full justify-center">
                  {fileName ? (
                    <>
                      <div className="bg-emerald-500/10 p-3 rounded-full text-emerald-400 mb-1 border border-emerald-500/20">
                        <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      <span className="text-sm font-semibold text-emerald-400">{fileName}</span>
                      <span className="text-xs text-slate-400 mt-1">Ready for analysis. Click to replace.</span>
                    </>
                  ) : (
                    <>
                      <div className="bg-slate-800 p-3 rounded-full text-slate-400 mb-1 border border-slate-700">
                        <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                        </svg>
                      </div>
                      <span className="text-sm text-slate-300 font-medium">Drag & drop policy document, or <span className="text-indigo-400 underline decoration-indigo-400/30">browse</span></span>
                      <span className="text-xs text-slate-500">Supports PDF, DOCX or TXT</span>
                    </>
                  )}
                </label>
              </div>
            </div>

            {/* Policy Input Textarea */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label htmlFor="policy-text-area" className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Or Paste Policy Content
                </label>
                {policyText && (
                  <button 
                    onClick={() => { setPolicyText(""); setFileName(null); }}
                    disabled={auditState === "loading"}
                    className="text-xs text-rose-400 hover:text-rose-300 font-medium transition disabled:opacity-50"
                  >
                    Clear Text
                  </button>
                )}
              </div>
              <textarea
                id="policy-text-area"
                rows={10}
                disabled={auditState === "loading"}
                value={policyText}
                onChange={(e) => setPolicyText(e.target.value)}
                placeholder="Paste the draft corporate policy clause here..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-4 text-sm text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition font-mono resize-none"
              />
            </div>

            {/* Submit Button */}
            <button
              onClick={triggerAudit}
              disabled={auditState === "loading" || (!policyText.trim() && !fileName)}
              className="w-full mt-2 bg-gradient-to-r from-indigo-600 to-blue-600 text-white font-semibold py-3 rounded-lg hover:from-indigo-500 hover:to-blue-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900 transition-all flex items-center justify-center gap-3 cursor-pointer shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {auditState === "loading" ? (
                <>
                  <svg className="animate-spin h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  <span>{loadingProgress}</span>
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 002-2h-2" />
                  </svg>
                  <span>Run Compliance Audit</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Right Output Results / Placeholder Section */}
        <section className="lg:col-span-6 flex flex-col gap-6 h-full min-h-[600px] lg:h-[750px]">
          {auditState === "idle" && (
            <div className="flex-1 bg-slate-900/40 border border-slate-800 border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center gap-6 shadow-2xl h-full">
              <div className="bg-indigo-950/40 border border-indigo-900/30 p-5 rounded-full text-indigo-400">
                <svg className="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-200">Compliance Scanner Ready</h3>
                <p className="text-sm text-slate-400 max-w-sm mt-2">
                  Upload or paste corporate policies on the left, choose a standard, and click the audit button to verify alignment.
                </p>
              </div>
            </div>
          )}

          {auditState === "loading" && (
            <div className="flex-1 bg-slate-900/60 border border-slate-800 rounded-xl p-8 flex flex-col items-center justify-center text-center gap-6 shadow-2xl h-full">
              <div className="relative flex items-center justify-center">
                <div className="w-16 h-16 rounded-full border-4 border-indigo-600/10 border-t-indigo-500 animate-spin"></div>
                <div className="absolute w-8 h-8 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center">
                  <svg className="w-4 h-4 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-indigo-400 animate-pulse">{loadingProgress}</h3>
                <p className="text-xs text-slate-500 mt-2 font-mono">
                  Engine verifying standard rulesets against parsed clauses...
                </p>
              </div>
            </div>
          )}

          {auditState === "done" && currentResults && (
            <div className="flex-1 bg-slate-900/70 border border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden h-full">
              
              {/* Score and Overview Block */}
              <div className="p-5 border-b border-slate-800 bg-slate-900/40 flex items-center gap-6">
                
                {/* SVG Progress Circle */}
                <div className="relative flex items-center justify-center w-24 h-24">
                  <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                    <circle
                      className="text-slate-800"
                      strokeWidth="8"
                      stroke="currentColor"
                      fill="transparent"
                      r={radius}
                      cx="50"
                      cy="50"
                    />
                    <circle
                      className={`transition-all duration-1000 ease-out ${getScoreColorClass(score)}`}
                      strokeWidth="8"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      stroke="currentColor"
                      fill="transparent"
                      r={radius}
                      cx="50"
                      cy="50"
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold text-slate-100">{score}</span>
                    <span className="text-[10px] uppercase text-slate-400 font-semibold leading-3">Score</span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Audit Assessment</h3>
                  <div className="flex items-center gap-2">
                    <span className={`text-base font-bold ${getScoreColorClass(score)}`}>
                      {activeStandard === "gdpr" ? "GDPR Standard Alignment" : activeStandard === "iso" ? "ISO 27001 ISMS Alignment" : "HR Policy Guidelines Alignment"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-xs px-2.5 py-0.5 font-semibold rounded-full border ${currentResults.statusColor}`}>
                      {currentResults.status}
                    </span>
                    <span className="text-xs text-slate-400">
                      {currentResults.risks.length} Risk Gaps Detected
                    </span>
                  </div>
                </div>
              </div>

              {/* Scrollable Audit Report Content */}
              <div className="flex-1 overflow-y-auto p-5 space-y-6 max-h-[350px] lg:max-h-[380px]">
                
                {/* Risks Section */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-300 uppercase tracking-widest flex items-center gap-2">
                    <svg className="w-4 h-4 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    Detected Risk Gaps
                  </h4>
                  
                  <div className="space-y-3">
                    {currentResults.risks.map((risk) => (
                      <div
                        key={risk.id}
                        className={`border-l-4 rounded-r-lg bg-slate-950/60 p-4 border border-slate-800/80 transition-all ${
                          risk.severity === "High" 
                            ? "border-l-rose-500 hover:border-l-rose-400" 
                            : risk.severity === "Medium" 
                              ? "border-l-amber-500 hover:border-l-amber-400" 
                              : "border-l-blue-500 hover:border-l-blue-400"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3 mb-1.5">
                          <h5 className="text-sm font-semibold text-slate-200">{risk.title}</h5>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                            risk.severity === "High" 
                              ? "bg-rose-500/10 text-rose-400 border border-rose-500/20" 
                              : risk.severity === "Medium" 
                                ? "bg-amber-500/10 text-amber-400 border border-amber-500/20" 
                                : "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                          }`}>
                            {risk.severity}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed mb-3">{risk.description}</p>
                        <div className="bg-slate-900/60 rounded p-2.5 border border-slate-800/50">
                          <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest block mb-1">Proposed Correction:</span>
                          <p className="text-xs text-slate-300 font-mono italic">“{risk.remediation}”</p>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-500">
                          <span className="font-semibold">{risk.article}</span>
                          <span>Remediation Priority: {risk.severity === "High" ? "Immediate" : risk.severity === "Medium" ? "High" : "Standard"}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Citations Section */}
                <div className="space-y-3 pt-2">
                  <h4 className="text-xs font-bold text-slate-300 uppercase tracking-widest flex items-center gap-2">
                    <svg className="w-4 h-4 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                    </svg>
                    Flagged Source Citations
                  </h4>

                  <div className="space-y-2.5">
                    {currentResults.citations.length > 0 ? (
                      currentResults.citations.map((cite) => (
                        <div key={cite.id} className="bg-slate-950/40 border border-slate-800 rounded-lg p-3.5 relative overflow-hidden">
                          <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/5 rounded-full blur-xl pointer-events-none"></div>
                          <p className="text-xs text-slate-300 italic font-medium leading-relaxed mb-2 bg-slate-900/50 p-2.5 rounded border border-slate-800/50">{cite.quote}</p>
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="text-indigo-400 font-medium">{cite.context}</span>
                            <span className="font-mono bg-slate-800 px-2 py-0.5 rounded text-slate-300 border border-slate-700">{cite.article}</span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-500 italic p-2.5">No direct matching citation strings extracted.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Chat Interface Grounded Q&A */}
              <div className="border-t border-slate-800 bg-slate-900/80 flex flex-col p-4 gap-3 relative mt-auto">
                <div className="text-xs font-bold text-slate-300 flex items-center gap-1.5 uppercase tracking-wide">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-ping"></span>
                  Grounded Q&A: Resolve Findings
                </div>
                
                {/* Chat Message Logs */}
                <div className="h-40 overflow-y-auto space-y-3 bg-slate-950/70 p-3 rounded-lg border border-slate-800/60">
                  {qaHistory.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col max-w-[85%] ${
                        msg.sender === "user" ? "ml-auto items-end" : "mr-auto items-start"
                      }`}
                    >
                      <div
                        className={`rounded-lg p-2.5 text-xs leading-relaxed ${
                          msg.sender === "user"
                            ? "bg-indigo-600 text-white rounded-br-none"
                            : "bg-slate-800 text-slate-200 rounded-bl-none border border-slate-700/50"
                        }`}
                      >
                        {msg.text.split("\n\n").map((chunk, i) => (
                          <p key={i} className={i > 0 ? "mt-2 font-sans" : ""}>
                            {chunk}
                          </p>
                        ))}
                      </div>
                      <span className="text-[9px] text-slate-500 mt-1">{msg.timestamp}</span>
                    </div>
                  ))}
                  
                  {isBotTyping && (
                    <div className="flex items-center gap-2 bg-slate-800 text-slate-300 text-xs px-3 py-2 rounded-lg mr-auto border border-slate-700/50">
                      <span className="flex gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce"></span>
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce delay-100"></span>
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce delay-200"></span>
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">Analyzing context...</span>
                    </div>
                  )}
                  <div ref={chatBottomRef} />
                </div>

                {/* Input form */}
                <form onSubmit={submitQuestion} className="flex gap-2">
                  <input
                    type="text"
                    disabled={isBotTyping}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask about fixing these findings (e.g. 'How do I fix retention?')"
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-300 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-transparent transition"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim() || isBotTyping}
                    className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:hover:bg-indigo-600 text-white px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition flex items-center justify-center gap-1.5"
                  >
                    Send
                  </button>
                </form>
              </div>

            </div>
          )}
        </section>
      </main>
      
      {/* Toast Alert Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 transition-all duration-300 transform scale-100">
          <div className={`flex items-center gap-3 px-4 py-3 rounded-lg border shadow-2xl backdrop-blur-md max-w-sm ${
            toast.type === "error" 
              ? "bg-rose-950/95 border-rose-500/50 text-rose-200" 
              : toast.type === "success" 
                ? "bg-emerald-950/95 border-emerald-500/50 text-emerald-200" 
                : "bg-slate-900/95 border-indigo-500/50 text-slate-200"
          }`}>
            {toast.type === "error" ? (
              <svg className="w-5 h-5 text-rose-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            ) : (
              <svg className="w-5 h-5 text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )}
            <div className="text-xs font-medium leading-relaxed">{toast.message}</div>
            <button 
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-slate-200 transition shrink-0 ml-auto"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="mt-auto py-4 border-t border-slate-900 bg-slate-950 flex items-center justify-between px-8 text-[11px] text-slate-500">
        <div>© 2026 Corporate Compliance Auditor Inc. Confidential.</div>
        <div className="flex items-center gap-4">
          <a href="#" className="hover:text-slate-400">Security Policy</a>
          <a href="#" className="hover:text-slate-400">API Access</a>
          <a href="#" className="hover:text-slate-400">Service Status</a>
        </div>
      </footer>
    </div>
  );
}
