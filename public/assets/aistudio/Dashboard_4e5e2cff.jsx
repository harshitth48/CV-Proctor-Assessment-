





// src/pages/Dashboard.jsx — v4 ( Complete CV Integration)
// ✓ API port 3000  ✓ Logo image in header (AIT)  ✓ Change-password fixed inputs
// ✓ Gate 1 form link  ✓ Daily Log (standup + attendance) from Workbench
// ✓ Assessments section  ✓ Absence alert links to Daily Log
// ✓ Gate 2 — Technical Deep-Dive wired to backend question bank (v4)
// ✓ Full Project Teams, Mentors Bench, Start Date Planning, Scholarships & ABC
// ✓ PROCTORED Computer Vision Integration (No simulated AI, Lifecycle-Gated, Clean PIP, Instant Focus Loss Trigger)

import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity, BookOpen, Award, Users, TrendingUp, ShieldCheck,
  LogOut, ChevronRight, CheckCircle, Circle, Zap,
  Key, X, Eye, EyeOff, AlertCircle, Star, Database,
  CreditCard, Info, Menu, Home, ClipboardList, FileText,
  Clock, CalendarCheck, UserCheck, Sparkles,
  Camera, Monitor, Lock, ShieldAlert, Check, Globe
} from "lucide-react";
import {
  internshipProcess, mentors, scholarshipProgram,
  projectDomains, abcInfoContent, interestMap, lockContent, dashboardContent,
  mentorMessageContent, getGate1CompletionFeedback,
} from "/src/data/dashboardData";
import { loginContent } from "/src/data/loginData";
import { siteConfig } from "/src/data/siteData";
import Gate2Assessment from "/src/components/Gate2Assessment";
import Gate1Assessment from "/src/components/Gate1Assessment.jsx";

import PreAssessmentConsentModal from ".src/components/PreAssessmentConsent.jsx";


const TARGET_HOURS = 320;
const MAX_CREDITS  = 20;

// ── Helpers ───────────────────────────────────────────────────────────────────

function Ring({ pct, size = 80, stroke = 7, color = "#f59e0b" }) {
  const r = (size - stroke * 2) / 2, circ = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} style={{ transform:"rotate(-90deg)" }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#E2E8F0" strokeWidth={stroke}/>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={circ} strokeDashoffset={circ-(Math.min(pct,100)/100)*circ}
        strokeLinecap="round" style={{transition:"stroke-dashoffset 0.8s ease"}}/>
    </svg>
  );
}

function KCard({ label, value, sub, color="var(--text-primary)", ring, ringColor }) {
  return (
    <div className="academic-kcard" style={{ flex:1, background:"var(--surface)", border:"1px solid var(--border)", borderRadius:"1rem",
      padding:"1.25rem", minWidth:"110px", display:"flex", flexDirection:"column", justifyContent:"space-between", gap:"0.5rem",
      boxShadow:"0 1px 3px rgba(0,0,0,0.05)" }}>
      <div>
        <p className="kcard-label" style={{ fontSize:"11.5px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.15em", color:"var(--text-secondary)", marginBottom:"8px" }}>{label}</p>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:"8px" }}>
          <p className="kcard-value" style={{ fontSize:"27.5px", fontWeight:900, color, letterSpacing:"-0.02em", margin:0 }}>{value}</p>
          {ring !== undefined && (
            <div style={{ position:"relative", width:"fit-content", flexShrink:0 }}>
              <Ring pct={ring} color={ringColor} size={48} stroke={6}/>
            </div>
          )}
        </div>
      </div>
      {sub && <p className="kcard-sub" style={{ fontSize:"12.5px", color:"var(--text-secondary)", fontWeight:600, fontStyle:"italic", margin:0 }}>{sub}</p>}
    </div>
  );
}

function SH({ icon:Icon, title, subtitle }) {
  return (
    <div style={{ display:"flex", alignItems:"center", gap:"12px", marginBottom:"1.25rem" }}>
      <div style={{ width:"38px", height:"38px", background:"#f1f5f9", border:"1px solid #cbd5e1", borderRadius:"10px", color:"#4f46e5", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
        <Icon size={18}/>
      </div>
      <div>
        <p style={{ fontSize:"13px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.12em", color:"#0f172a", margin:0, lineHeight:1.3 }}>{title}</p>
        {subtitle && <p style={{ fontSize:"11.5px", color:"#475569", fontWeight:600, marginTop:"2px", margin:0 }}>{subtitle}</p>}
      </div>
    </div>
  );
}

function FInput({ label, type="text", value, onChange, placeholder, rightSlot, rows, ...rest }) {
  const base = {
    width:"100%", background: rest.disabled ? "var(--surface)" : "var(--bg)", border:"1px solid var(--border)",
    borderRadius:"0.75rem", padding: rightSlot ? "0.75rem 2.8rem 0.75rem 1rem" : "0.75rem 1rem",
    fontSize:"15px", fontWeight:500, color: rest.disabled ? "var(--text-secondary)" : "var(--text-primary)", outline:"none",
    transition:"border-color 0.2s", fontFamily:"'Urbanist','Inter',sans-serif", boxSizing:"border-box",
    cursor: rest.disabled ? "not-allowed" : "text",
    opacity: rest.disabled ? 0.7 : 1,
  };
  return (
    <div style={{ marginBottom:"0" }}>
      {label && <label style={{ display:"block", fontSize:"11.5px", fontWeight:900, textTransform:"uppercase",
        letterSpacing:"0.1em", color:"var(--text-secondary)", marginBottom:"6px" }}>{label}</label>}
      <div style={{ position:"relative" }}>
        {rows
          ? <textarea rows={rows} value={value} onChange={onChange} placeholder={placeholder}
              {...rest}
              style={{ ...base, resize:"vertical", paddingRight:"1rem" }}
              onFocus={e=>!rest.disabled && (e.target.style.borderColor="#f59e0b")} onBlur={e=>!rest.disabled && (e.target.style.borderColor="var(--border)")}/>
          : <input type={type} value={value} onChange={onChange} placeholder={placeholder}
              {...rest}
              style={base}
              onFocus={e=>!rest.disabled && (e.target.style.borderColor="#f59e0b")} onBlur={e=>!rest.disabled && (e.target.style.borderColor="var(--border)")}/>
        }
        {rightSlot && <div style={{ position:"absolute", top:0, right:0, bottom:0, display:"flex", alignItems:"center", paddingRight:"12px" }}>{rightSlot}</div>}
      </div>
    </div>
  );
}

function IconBtn({ onClick, children }) {
  return (
    <button type="button" onClick={onClick}
      style={{ background:"none", border:"none", cursor:"pointer", color:"var(--text-secondary)", display:"flex", alignItems:"center", padding:"2px" }}>
      {children}
    </button>
  );
}

// ── Change Password Modal ─────────────────────────────────────────────────────
function ChangePwdModal({ onClose, studentId }) {
  const [f, setF]       = useState({ cur:"", nxt:"", cnf:"" });
  const [show, setShow] = useState({ cur:false, nxt:false, cnf:false });
  const [status, set]   = useState(null);
  const [msg, setMsg]   = useState("");

  const upd = k => e => setF(p=>({...p,[k]:e.target.value}));
  const tog = k => setShow(p=>({...p,[k]:!p[k]}));

  const submit = async e => {
    e.preventDefault(); setMsg(""); set(null);
    if (!f.cur.trim()) { set("error"); setMsg(loginContent.messages.errorCurrentRequired); return; }
    
    const { minLength, regex } = loginContent.validation.passwordRequirements;
    if (f.nxt.length < minLength || !regex.test(f.nxt)) {
      set("error"); setMsg(loginContent.validation.passwordPolicy); return;
    }

    if (f.nxt !== f.cnf) { set("error"); setMsg(loginContent.changePassword.errorMismatch); return; }
    set("loading");
    try {
      const res  = await fetch("/api/v1/change-password", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ studentId, currentPassword:f.cur.trim(), newPassword:f.nxt.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) { set("success"); setMsg(loginContent.changePassword.success); }
      else { set("error"); setMsg(data.error || loginContent.changePassword.errorCurrent); }
    } catch { set("error"); setMsg(loginContent.messages.errorConnection); }
  };

  const pill = (ok) => ({
    display:"flex", alignItems:"flex-start", gap:"8px", padding:"12px",
    borderRadius:"10px", fontSize:"14px", fontWeight:600,
    background: ok?"#f0fdf4":"#fff1f2", color: ok?"#166534":"#be123c",
    border:`1px solid ${ok?"#bbf7d0":"#fecdd3"}`,
  });

  return (
    <div style={{ position:"fixed", inset:0, zIndex:200, display:"flex", alignItems:"center", justifyContent:"center",
      background:"rgba(15,23,42,0.55)", backdropFilter:"blur(4px)", padding:"1rem" }}>
      <div style={{ background:"var(--bg-card, white)", width:"100%", maxWidth:"420px", borderRadius:"1.5rem", padding:"2rem",
        position:"relative", border:"1px solid var(--border)", boxShadow:"0 25px 50px -12px rgba(0,0,0,0.3)",
        fontFamily:"'Urbanist','Inter',sans-serif" }}>
        <button onClick={onClose} style={{ position:"absolute", top:"1rem", right:"1rem", padding:"6px",
          borderRadius:"50%", border:"1px solid var(--border)", background:"var(--surface)", cursor:"pointer", display:"flex" }}>
          <X size={14}/>
        </button>
        <div style={{ display:"flex", alignItems:"center", gap:"12px", marginBottom:"1.5rem" }}>
          <div style={{ padding:"10px", borderRadius:"12px", background:"rgba(245, 158, 11, 0.15)", display:"flex" }}><Key size={20} color="#f59e0b"/></div>
          <div>
            <p style={{ fontWeight:900, fontSize:"18px", color:"var(--text-primary)" }}>{loginContent.changePassword.title}</p>
            <p style={{ fontSize:"12.5px", color:"var(--text-secondary)", fontWeight:600 }}>{loginContent.changePassword.subtitle}</p>
          </div>
        </div>
        <form onSubmit={submit} style={{ display:"flex", flexDirection:"column", gap:"1rem" }}>
          <FInput label={loginContent.changePassword.currentPassword} type={show.cur?"text":"password"} value={f.cur} onChange={upd("cur")} placeholder={loginContent.placeholders.password} rightSlot={<IconBtn onClick={()=>tog("cur")}>{show.cur?<EyeOff size={16}/>:<Eye size={16}/>}</IconBtn>}/>
          <FInput label={loginContent.changePassword.newPassword} type={show.nxt?"text":"password"} value={f.nxt} onChange={upd("nxt")} placeholder={loginContent.placeholders.newPassword} rightSlot={<IconBtn onClick={()=>tog("nxt")}>{show.nxt?<EyeOff size={16}/>:<Eye size={16}/>}</IconBtn>}/>
          <FInput label={loginContent.changePassword.confirmPassword} type={show.cnf?"text":"password"} value={f.cnf} onChange={upd("cnf")} placeholder={loginContent.placeholders.confirm} rightSlot={<IconBtn onClick={()=>tog("cnf")}>{show.cnf?<EyeOff size={16}/>:<Eye size={16}/>}</IconBtn>}/>
          {msg && <div style={pill(status==="success",msg)}><AlertCircle size={14} style={{flexShrink:0,marginTop:"1px"}}/>{msg}</div>}
          <button type="submit" disabled={status==="loading"||status==="success"}
            style={{ padding:"0.9rem", borderRadius:"0.75rem", border:"none", cursor:status==="success"?"default":"pointer",
              fontWeight:900, fontSize:"12.5px", textTransform:"uppercase", letterSpacing:"0.1em",
              background:status==="success"?"#10b981":"var(--text-primary)", color:"white",
              opacity:status==="loading"?0.6:1, transition:"all 0.2s" }}>
            {status==="loading"? loginContent.changePassword.updating :status==="success"?"✓ Success": loginContent.changePassword.submit}
          </button>
        </form>
      </div>
    </div>
  );
}


// ── Candidate PIP & Active Frame Pipeline (With Instant Focus Loss Trigger) ───
function CVProctoringSession({
  studentId,
  sessionId,
  webcamStream,
  screenStream,
  isAssessmentActive,
  onEventsDispatched,
  onError
}) {
  const miniVideoRef    = useRef(null);
  const hiddenCanvasRef = useRef(null);
  const [clockStr, setClockStr] = useState("");
  const abortControllerRef = useRef(null);
  const frameCountRef = useRef(0);
  const lastBlurSentRef = useRef(0);

  // Synchronized System Clock
  useEffect(() => {
    const updateTime = () => setClockStr(new Date().toLocaleTimeString());
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Bind live camera to clean candidate PIP preview
  useEffect(() => {
    if (webcamStream && miniVideoRef.current) {
      miniVideoRef.current.srcObject = webcamStream;
      miniVideoRef.current.play().catch(() => {});
    }
  }, [webcamStream]);

  // Helper: Captures frame from live video and posts to backend
  const captureAndSend = useCallback(async (isFocused = true) => {
    try {
      const videoTrack = webcamStream?.getVideoTracks()[0];
      if (!videoTrack || videoTrack.readyState !== "live") return;

      const video = miniVideoRef.current;
      if (!video || video.videoWidth === 0) return;

      const canvas = hiddenCanvasRef.current || document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const base64Data = canvas.toDataURL("image/jpeg", 0.7);
      frameCountRef.current += 1;

      const payload = {
        student_id: studentId,
        session_id: sessionId,
        frame_id: frameCountRef.current,
        timestamp: new Date().toISOString(),
        frame_bgr_base64: base64Data,
        window_focused: isFocused,
      };

      const res = await fetch("/api/v1/proctor/process-frame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: abortControllerRef.current?.signal,
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.events) && data.events.length > 0 && onEventsDispatched) {
          onEventsDispatched(data.events);
        }
      }
    } catch (err) {
      if (err.name !== "AbortError" && onError) {
        onError("Telemetry communication interrupted");
      }
    }
  }, [webcamStream, studentId, sessionId, onEventsDispatched, onError]);

  // Regular periodic frame transmission (1.5-second sampling cadence)
  useEffect(() => {
    if (!isAssessmentActive || !webcamStream) return;

    abortControllerRef.current = new AbortController();

    const intervalId = setInterval(() => {
      captureAndSend(!document.hidden);
    }, 1500);

    return () => {
      clearInterval(intervalId);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [isAssessmentActive, webcamStream, captureAndSend]);

  // Instant Focus & Tab Switch Listener: fires immediately when focus is lost
  useEffect(() => {
    if (!isAssessmentActive || !webcamStream) return;

    const handleFocusLoss = () => {
      const now = Date.now();
      if (now - lastBlurSentRef.current < 800) return; // Throttle rapid blur events
      lastBlurSentRef.current = now;
      captureAndSend(false);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleFocusLoss();
      } else {
        captureAndSend(true);
      }
    };

    window.addEventListener("blur", handleFocusLoss);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("blur", handleFocusLoss);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isAssessmentActive, webcamStream, captureAndSend]);

  // Hardware detachment / Stream interruption monitoring
  useEffect(() => {
    if (!screenStream) return;
    const scrTrack = screenStream.getVideoTracks()[0];
    if (scrTrack) {
      const handleEnded = () => {
        if (onEventsDispatched) {
          onEventsDispatched([{
            event_name: "Screen Sharing Stopped",
            severity: "CRITICAL",
            timestamp: new Date().toISOString(),
            description: "Full-display capture interface was detached by candidate."
          }]);
        }
      };
      scrTrack.addEventListener("ended", handleEnded);
      return () => scrTrack.removeEventListener("ended", handleEnded);
    }
  }, [screenStream, onEventsDispatched]);

  return (
    <div style={{
      position: "fixed", bottom: "16px", right: "16px", zIndex: 120,
      background: "#0f172a", color: "white", padding: "10px",
      borderRadius: "14px", border: "1.5px solid #4f46e5", boxShadow: "0 10px 25px rgba(0,0,0,0.3)",
      display: "flex", flexDirection: "column", gap: "6px", width: "170px"
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: "10px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: isAssessmentActive ? "#10b981" : "#f59e0b", display: "flex", alignItems: "center", gap: "4px" }}>
          <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: isAssessmentActive ? "#10b981" : "#f59e0b", display: "inline-block" }}/>
          {isAssessmentActive ? "Proctor Live" : "Standby"}
        </span>
        <Lock size={11} color="#a5b4fc"/>
      </div>

      {/* Clean Candidate Mirror Preview (No AI landmark points, no bounding boxes) */}
      <div style={{ width: "100%", height: "105px", borderRadius: "8px", overflow: "hidden", background: "#000" }}>
        <video
          ref={miniVideoRef}
          autoPlay
          playsInline
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }}
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "9px", color: "#94a3b8" }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "90px" }}>{sessionId}</span>
        <span style={{ color: "#e2e8f0", fontFamily: "monospace" }}>{clockStr}</span>
      </div>

      <canvas ref={hiddenCanvasRef} style={{ display: "none" }} />
    </div>
  );
}

// ── Overview Tab ──────────────────────────────────────────────────────────────
function OverviewTab({ 
  studentName, studentId, progress, paid, navigate, setPwdOpen, hours, TARGET_HOURS, credits, MAX_CREDITS, pct, absStreak, card, SH, Activity, FileText, BookOpen, KCard, Key, CreditCard, badge, go 
}) {
  return (
    <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
      <div className="academic-welcome-banner" style={card({display:"flex",flexWrap:"wrap",justifyContent:"space-between",alignItems:"center",gap:"1rem",padding:"1.25rem 1.5rem"})}>
        <div>
          <p className="banner-brand" style={{fontSize:"11px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.25em",color:"#d97706",marginBottom:"4px"}}>{dashboardContent.header.portalBrand}</p>
          <h1 className="banner-title" style={{fontSize:"26px",fontWeight:900,color:"#0f172a",margin:"0 0 6px",letterSpacing:"-0.03em"}}>Welcome back, {studentName} 👋</h1>
          <div style={{display:"flex", gap:"10px", alignItems:"center", flexWrap:"wrap"}}>
            <span style={{fontSize:"11px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.08em", color:"#4f46e5", background:"#eef2ff", padding:"3px 10px", borderRadius:"6px", border:"1px solid #c7d2fe"}}>{progress?.role || "Aspiring Intern"}</span>
            <span style={{fontSize:"11px",fontFamily:"monospace",fontWeight:700,color:"#334155",background:"#f1f5f9",padding:"3px 10px",borderRadius:"6px",border:"1px solid #e2e8f0"}}>INTERN ID: {studentId}</span>
            {progress?.registeredAt && (
              <span style={{fontSize:"11px", fontWeight:700, color:"#64748b", background:"#f8fafc", padding:"3px 10px", borderRadius:"6px", border:"1px solid #e2e8f0" }}>
                Joined: {new Date(progress.registeredAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>
        <div style={{display:"flex",gap:"8px",flexWrap:"wrap",alignItems:"center"}}>
          <span style={badge(paid)}>{paid?"✓ Professional Enrollment Confirmed":"⏳ Enrollment Pending"}</span>
          {!paid && (
            <button onClick={() => {
              const sid = progress?.studentId || studentId;
              if (!sid) {
                alert("We couldn't confirm your Student ID. Please log out and log back in, then try again.");
                return;
              }
              navigate(`/payment?studentId=${sid}`);
            }}
              style={{display:"flex",alignItems:"center",gap:"6px",padding:"6px 14px",borderRadius:"8px",border:"none",
                background:"#f59e0b",color:"#0f172a",fontSize:"11px",fontWeight:900,
                textTransform:"uppercase",letterSpacing:"0.08em",cursor:"pointer",boxShadow:"0 2px 6px rgba(245, 158, 11, 0.25)"}}>
              <CreditCard size={12}/> {dashboardContent.header.enrollmentBtn}
            </button>
          )}
          <button onClick={()=>setPwdOpen(true)} style={{display:"flex",alignItems:"center",gap:"6px",padding:"6px 12px",borderRadius:"8px",border:"1px solid #cbd5e1",background:"#ffffff",fontSize:"11px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.08em",cursor:"pointer",color:"#475569"}}>
            <Key size={12}/> {dashboardContent.header.securityBtn}
          </button>
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:"0.875rem"}}>
        <KCard label={dashboardContent.stats.hoursLogged}   value={`${hours}h`}       sub={`of ${TARGET_HOURS}h target`} color="#0f172a"/>
        <KCard label={dashboardContent.stats.approvedCredits} value={(credits||0).toFixed(1)} sub={`Verified by Mentor`}   color={credits>=16?"#10b981":credits>=8?"#4f46e5":"#0f172a"}/>
        <KCard label={dashboardContent.stats.projectCompletion} value={`${pct}%`} sub={pct>=100?"Target Achieved":"Overall Progress"} color={pct>=100?"#10b981":"#d97706"} ring={pct} ringColor={pct>=100?"#10b981":"#f59e0b"}/>
        <KCard label={dashboardContent.stats.absenceStreak} value={`${absStreak}d`}    color={absStreak>=2?"#ef4444":"#0f172a"} sub={absStreak>=2?dashboardContent.stats.hrAlert:dashboardContent.stats.compliance}/>
      </div>

      <div className="academic-hover-card" style={card({padding:"1.25rem"})}>
        <SH icon={Activity} title={dashboardContent.tabs.performance} subtitle={dashboardContent.tabs.performanceSub}/>
        {[
          {label:dashboardContent.tabs.claimedHours, val:hours, max:TARGET_HOURS, p:pct, color:"linear-gradient(90deg, #f59e0b, #fbbf24)", unit:"h"},
          {label:dashboardContent.tabs.verifiedCredits, val:(credits||0).toFixed(1), max:MAX_CREDITS, p:(credits/MAX_CREDITS)*100, color:"linear-gradient(90deg, #4f46e5, #818cf8)", unit:" credits"},
        ].map(b=>(
          <div key={b.label} style={{marginBottom:"0.875rem"}}>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:"11.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.12em",color:"var(--text-secondary)",marginBottom:"6px"}}>
              <span>{b.label}</span><span>{b.val}{b.unit} / {b.max}{b.unit}</span>
            </div>
            <div style={{height:"10px",background:"#f1f5f9",borderRadius:"99px",overflow:"hidden", border:"1px solid #e2e8f0"}}>
              <div style={{height:"100%",borderRadius:"99px",width:`${Math.min(b.p,100)}%`,background:b.color,transition:"width 0.7s ease"}}/>
            </div>
          </div>
        ))}
      </div>

      {!progress?.hasGate1 && (
        <div className="academic-hover-card" style={card({padding:"1.25rem"})}>
          <SH icon={FileText} title={dashboardContent.assessments.title} subtitle={dashboardContent.assessments.subtitle}/>
          <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:"1rem",padding:"1.125rem 1.25rem",borderRadius:"0.875rem",background:"#eef2ff",border:"1.5px solid #c7d2fe"}}>
            <div>
              <p style={{fontSize:"13px",fontWeight:900,color:"#1e1b4b",margin:0,marginBottom:"3px"}}>{dashboardContent.assessments.identityTitle}</p>
              <p style={{fontSize:"11.5px",color:"#3730a3",fontWeight:700,margin:0}}>{dashboardContent.assessments.identityDesc}</p>
            </div>
            <button onClick={() => go("assessment")}
              style={{display:"inline-flex",alignItems:"center",gap:"6px",padding:"8px 16px",borderRadius:"8px",
                background:"#4f46e5",color:"white",fontSize:"11px",fontWeight:900,
                textTransform:"uppercase",letterSpacing:"0.08em",border:"none",cursor:"pointer",whiteSpace:"nowrap",flexShrink:0,boxShadow:"0 2px 6px rgba(79, 70, 229, 0.25)"}}>
              <FileText size={13}/> {dashboardContent.assessments.startBtn}
            </button>
          </div>
        </div>
      )}

      {/* Recent Activity Log in Overview */}
      {progress?.logs?.length > 0 && (
        <div className="academic-hover-card" style={card({padding:"1.25rem"})}>
          <SH icon={BookOpen} title="Recent Professional Activity" subtitle="Daily Stand-up Entries"/>
          <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
            {[...progress.logs]
              .sort((a,b) => new Date(b.isoDate).getTime() - new Date(a.isoDate).getTime())
              .slice(0,5)
              .map((l,i)=>(
              <div key={i} style={{display:"flex",gap:"12px",padding:"10px 12px",borderRadius:"10px",border:`1px solid ${l.status==="FLAGGED"?"#fecdd3":"#e2e8f0"}`,background:l.status==="FLAGGED"?"#fff1f2":"#f8fafc"}}>
                <span style={{minWidth:"70px",fontSize:"10.5px",fontWeight:900,textTransform:"uppercase",color:"var(--text-secondary)",paddingTop:"2px"}}>{l.displayDate}</span>
                <span style={{flex:1,fontSize:"13.5px",fontWeight:600,color:"var(--text-primary)"}}>{l.logEntry}</span>
                <div style={{display:"flex", alignItems:"center", gap:"8px"}}>
                  <span style={{fontSize:"11px", fontWeight:800, color:l.status==="APPROVED"?"#10b981":l.status==="FLAGGED"?"#ef4444":"#d97706"}}>{l.status === "CLAIMED" ? "PENDING" : l.status}</span>
                  <span style={{fontSize:"12px", fontWeight:900, color:"var(--text-primary)"}}>{l.hours}h</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Mentor Tab (Restored Messaging & Practitioner Bench) ──────────────────────
function MentorTab({ card, SH, Users, mentor0, mentors, Star, assignedMentorData, mentorLoading, progress }) {
  const PALETTE = ["#4f46e5","#f59e0b","#10b981","#6366f1","#ec4899","#0ea5e9","#14b8a6","#8b5cf6","#ef4444"];
  const avatarFor = (name="") =>
    (name || "").split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  const colorFor  = (name="", idx=0) => PALETTE[Math.abs((name.charCodeAt(0)||0) + idx) % PALETTE.length];

  const hasMentor = !!assignedMentorData;
  const m = assignedMentorData;

  const [msgText,    setMsgText]    = useState("");
  const [msgStatus,  setMsgStatus]  = useState(null);
  const [msgError,   setMsgError]   = useState("");

  const sendMessage = async () => {
    const trimmed = msgText.trim();
    if (trimmed.length < mentorMessageContent.minChars) { setMsgStatus("error"); setMsgError(mentorMessageContent.errorMinChars); return; }
    setMsgStatus("sending"); setMsgError("");
    try {
      const res = await fetch("/api/v1/mentor/message", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId:   progress?.studentId,
          studentName: progress?.name,
          mentorName:  hasMentor ? m.name : mentor0.name,
          message:     trimmed,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) { setMsgStatus("sent"); setMsgText(""); }
      else { setMsgStatus("error"); setMsgError(data.error || mentorMessageContent.errorFallback); }
    } catch {
      setMsgStatus("error"); setMsgError(mentorMessageContent.errorNetwork);
    }
  };

  if (mentorLoading) return (
    <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
      {[1,2].map(i => (
        <div key={i} style={{...card(), height:"160px", background:"#f8fafc", animation:"pulse 1.5s infinite"}} />
      ))}
    </div>
  );

  if (!progress?.projectName) return (
    <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
      <div style={card()}>
        <SH icon={Users} title="Your Assigned Mentor" subtitle="Assigned after project allocation"/>
        <div style={{padding:"2rem", textAlign:"center", background:"var(--surface)", borderRadius:"1rem", border:"1px dashed var(--border)"}}>
          <p style={{fontSize:"13px", fontWeight:700, color:"var(--text-secondary)", margin:"0 0 4px"}}>Mentor will appear here once your project is allocated.</p>
          <p style={{fontSize:"11px", fontWeight:600, color:"var(--text-secondary)", opacity:0.7, margin:0}}>Complete Gate 1 & Gate 2 to unlock project allocation.</p>
        </div>
      </div>
      <StaticBenchPanel card={card} SH={SH} Star={Star} mentors={mentors} />
    </div>
  );

  return (
    <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
      <div style={{borderRadius:"1.5rem", border:"2px solid #6366f1", overflow:"hidden", boxShadow:"0 4px 24px -4px rgba(99,102,241,0.12)"}}>
        <div style={{background:"#0f172a", padding:"1.5rem 1.75rem", display:"flex", flexWrap:"wrap", alignItems:"center", justifyContent:"space-between", gap:"1rem"}}>
          <div>
            <p style={{fontSize:"10px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.2em", color:"#818cf8", margin:"0 0 4px"}}>
              {hasMentor ? "Your Industry Mentor" : "Mentor Assigned"}
            </p>
            <h2 style={{fontSize:"20px", fontWeight:900, color:"white", margin:"0 0 4px"}}>
              {hasMentor ? m.name : mentor0.name}
            </h2>
            <p style={{fontSize:"12px", fontWeight:700, color:"#a5b4fc", margin:0}}>
              {hasMentor ? (m.role || "Industry Mentor") : mentor0.title}
            </p>
          </div>
          <div style={{width:"64px", height:"64px", borderRadius:"16px",
            background: hasMentor ? colorFor(m.name) : mentor0.color,
            color:"white", display:"flex", alignItems:"center", justifyContent:"center",
            fontSize:"20px", fontWeight:900, flexShrink:0}}>
            {hasMentor ? avatarFor(m.name) : mentor0.avatar}
          </div>
        </div>

        <div style={{background:"var(--bg-card, white)", padding:"1.5rem 1.75rem", display:"flex", flexDirection:"column", gap:"1.25rem"}}>
          <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))", gap:"1rem"}}>
            {(hasMentor ? [
              { label:"Domain",           value: m.domain      || "N/A",     accent:"#4f46e5", bg:"#eef2ff", border:"#c7d2fe" },
              { label:"Specialisation",   value: m.subDomain   || "N/A",     accent:"#f59e0b", bg:"#fffbeb", border:"#fcd34d" },
              { label:"Experience",       value: m.experience  || "N/A",     accent:"#059669", bg:"#f0fdf4", border:"#bbf7d0" },
              { label:"University / Org", value: m.university  || "Industry", accent:"#0284c7", bg:"#f0f9ff", border:"#bae6fd" },
            ] : [
              { label:"Domain",         value: mentor0.domain,     accent:"#4f46e5", bg:"#eef2ff", border:"#c7d2fe" },
              { label:"Specialisation", value: mentor0.expertise,  accent:"#f59e0b", bg:"#fffbeb", border:"#fcd34d" },
              { label:"Experience",     value: mentor0.experience, accent:"#059669", bg:"#f0fdf4", border:"#bbf7d0" },
            ]).map(chip => (
              <div key={chip.label} style={{background:chip.bg, border:`1px solid ${chip.border}`, borderRadius:"12px", padding:"12px 14px"}}>
                <p style={{fontSize:"9px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.15em", color:chip.accent, margin:"0 0 4px"}}>{chip.label}</p>
                <p style={{fontSize:"13px", fontWeight:900, color:"#0f172a", margin:0}}>{chip.value}</p>
              </div>
            ))}
          </div>

          {(hasMentor ? m.industryKnowledge : mentor0.expertise) && (
            <div style={{padding:"12px 16px", borderRadius:"12px", background:"var(--surface)", border:"1px solid var(--border)"}}>
              <p style={{fontSize:"9px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.15em", color:"#94a3b8", margin:"0 0 6px"}}>Industry Knowledge & Expertise</p>
              <p style={{fontSize:"13px", fontWeight:600, color:"var(--text-secondary)", lineHeight:"1.7", margin:0}}>
                {hasMentor ? m.industryKnowledge : mentor0.expertise}
              </p>
            </div>
          )}
        </div>
      </div>

      <div style={card()}>
        <SH icon={Users} title={mentorMessageContent.title}
          subtitle={mentorMessageContent.subtitle} />

        <div style={{display:"flex", flexDirection:"column", gap:"12px"}}>
          <textarea
            rows={4}
            value={msgText}
            onChange={e => { setMsgText(e.target.value); if (msgStatus) { setMsgStatus(null); setMsgError(""); } }}
            placeholder={mentorMessageContent.placeholder}
            style={{
              width:"100%", boxSizing:"border-box",
              padding:"14px 16px", borderRadius:"12px",
              border:`1px solid ${msgStatus === "error" ? "#fecdd3" : "var(--border)"}`,
              fontSize:"13px", fontWeight:500, color:"var(--text-primary)",
              background: msgStatus === "sent" ? "#f0fdf4" : "var(--surface)",
              outline:"none", resize:"vertical", fontFamily:"'Urbanist','Inter',sans-serif",
            }}
            disabled={msgStatus === "sending" || msgStatus === "sent"}
          />

          <div style={{display:"flex", alignItems:"center", gap:"12px", flexWrap:"wrap"}}>
            <button
              onClick={sendMessage}
              disabled={msgStatus === "sending" || msgStatus === "sent" || msgText.trim().length < mentorMessageContent.minChars}
              style={{
                padding:"10px 28px", borderRadius:"12px", border:"none",
                background: msgStatus === "sent" ? "#10b981" : "#0f172a",
                color:"white", fontSize:"11px", fontWeight:900,
                textTransform:"uppercase", letterSpacing:"0.1em",
                cursor: (msgStatus === "sending" || msgStatus === "sent" || msgText.trim().length < mentorMessageContent.minChars) ? "not-allowed" : "pointer",
                opacity: (msgStatus === "sending" || msgText.trim().length < mentorMessageContent.minChars) && msgStatus !== "sent" ? 0.5 : 1,
              }}>
              {msgStatus === "sending" ? mentorMessageContent.sending : msgStatus === "sent" ? mentorMessageContent.sent : mentorMessageContent.sendBtn}
            </button>

            <span style={{fontSize:"11px", fontWeight:600, color:"#94a3b8"}}>
              {msgText.trim().length} {mentorMessageContent.charsSuffix}
            </span>

            {msgStatus === "sent" && (
              <span style={{fontSize:"11px", fontWeight:900, color:"#10b981"}}>
                {mentorMessageContent.successPrefix} {hasMentor ? m.name : mentor0.name}.
              </span>
            )}
            {msgStatus === "error" && msgError && (
              <span style={{fontSize:"11px", fontWeight:900, color:"#ef4444"}}>{msgError}</span>
            )}
          </div>
        </div>
      </div>

      <StaticBenchPanel card={card} SH={SH} Star={Star} mentors={mentors} />
    </div>
  );
}

function StaticBenchPanel({ card, SH, Star, mentors }) {
  return (
    <div style={card()}>
      <SH icon={Star} title="Practitioner Bench"
        subtitle="Industry panels governing your internship programme" />
      <div style={{display:"flex", flexDirection:"column", gap:"10px"}}>
        {mentors.map((m, i) => (
          <div key={i} style={{
            display:"flex", alignItems:"center", gap:"14px",
            padding:"12px 14px", borderRadius:"12px",
            background:"var(--surface)", border:"1px solid var(--border)",
          }}>
            <div style={{
              width:"40px", height:"40px", borderRadius:"10px",
              background: m.color, color:"white", flexShrink:0,
              display:"flex", alignItems:"center", justifyContent:"center",
              fontSize:"12px", fontWeight:900,
            }}>{m.avatar}</div>

            <div style={{flex:1, minWidth:0}}>
              <p style={{fontSize:"13px", fontWeight:900, color:"var(--text-primary)", margin:"0 0 2px",
                overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>{m.name}</p>
              <p style={{fontSize:"10px", fontWeight:900, textTransform:"uppercase",
                letterSpacing:"0.06em", color: m.color, margin:0}}>{m.domain}</p>
            </div>

            <span style={{
              flexShrink:0, fontSize:"9px", fontWeight:900, textTransform:"uppercase",
              padding:"3px 10px", borderRadius:"8px",
              background:"var(--surface)", border:"1px solid var(--border)",
              color:"var(--text-secondary)",
            }}>{m.experience}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Standup Tab (Restored 8h Limit & Recent Logs Section) ──────────────────────
function StandupTab({ 
  absAlert, absStreak, attStatus, markAttendance, 
  logEntry, setLogEntry, hoursToday, setHoursToday, 
  submitting, submitStandup, standMsg, progress, card, SH, CheckCircle, ClipboardList, BookOpen, FInput, AlertCircle,
  isLocked, navigate
}) {
  if (isLocked) return <LockOverlay navigate={navigate} status={progress?.status} studentId={progress?.studentId} />;

  return (
    <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
      {(absAlert||absStreak>=2) && (
        <div style={{padding:"14px 18px",borderRadius:"12px",background:"#fff1f2",border:"1px solid #fecdd3",display:"flex",alignItems:"center",gap:"11.5px"}}>
          <AlertCircle size={16} color="#ef4444" style={{flexShrink:0}}/>
          <p style={{fontSize:"14px",color:"#be123c",fontWeight:600,margin:0}}>
            <strong>Absence Alert:</strong> {absStreak>=2?absStreak:2}+ consecutive days without a log. Your nodal officer has been notified.
          </p>
        </div>
      )}

      <div style={card()}>
        <SH icon={CheckCircle} title={dashboardContent.standup.attendanceTitle} subtitle={dashboardContent.standup.attendanceSub}/>
        <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:"1.5rem"}}>
          <p style={{fontSize:"14px",color:"var(--text-secondary)",fontWeight:600,margin:0,flex:"1 1 400px",lineHeight:"1.6"}}>
            {dashboardContent.standup.attendanceDesc}
          </p>
          <button onClick={markAttendance} disabled={attStatus==="loading"||attStatus==="success"}
            style={{padding:"12px 28px",borderRadius:"12px",border:"none",cursor:attStatus==="success"?"default":"pointer",
              fontWeight:900,fontSize:"12.5px",textTransform:"uppercase",letterSpacing:"0.1em",
              background:attStatus==="success"?"#10b981":attStatus==="error"?"#ef4444":"var(--text-primary)",
              color:"white",transition:"all 0.3s",opacity:attStatus==="loading"?0.7:1,flexShrink:0}}>
            {attStatus==="success"?dashboardContent.standup.attendanceSuccess:attStatus==="loading"?"Marking…":attStatus==="error"?"Retry — Error":dashboardContent.standup.attendanceBtn}
          </button>
        </div>
      </div>

      <div style={card()}>
        <SH icon={ClipboardList} title={dashboardContent.standup.logTitle} subtitle={dashboardContent.standup.logSub}/>
        
        {(progress?.logs) && (
          <div style={{marginBottom:"1rem", padding:"10px 14px", borderRadius:"10px", background:"#f8fafc", border:"1px solid var(--border)", display:"flex", justifyContent:"space-between", alignItems:"center"}}>
            <span style={{fontSize:"12.5px", fontWeight:900, textTransform:"uppercase", color:"var(--text-secondary)"}}>{dashboardContent.standup.todayHours}</span>
            <span style={{fontSize:"15px", fontWeight:900, color:(progress.logs.filter(l => l.isoDate && new Date(l.isoDate).toDateString() === new Date().toDateString()).reduce((sum, l) => sum + (parseFloat(l.hours) || 0), 0)) >= 8 ? "#ef4444" : "var(--text-primary)"}}>
              {progress.logs.filter(l => l.isoDate && new Date(l.isoDate).toDateString() === new Date().toDateString()).reduce((sum, l) => sum + (parseFloat(l.hours) || 0), 0).toFixed(1)}h / 8.0h
            </span>
          </div>
        )}
        <form onSubmit={submitStandup} style={{display:"flex",flexDirection:"column",gap:"1.25rem"}}>
          <div>
            <FInput label={dashboardContent.standup.logLabel} rows={5} value={logEntry} onChange={e=>setLogEntry(e.target.value)}
              placeholder={dashboardContent.standup.logPlaceholder}/>
            <p style={{fontSize:"11.5px",color:"var(--text-secondary)",marginTop:"4px"}}>{logEntry.trim().length} / 20 {dashboardContent.standup.minChars}</p>
          </div>
          <div style={{display:"flex",alignItems:"flex-end",gap:"1rem",flexWrap:"wrap"}}>
            <div style={{width:"150px"}}>
              <FInput label={dashboardContent.standup.hoursLabel} type="number" value={hoursToday} onChange={e=>setHoursToday(e.target.value)} placeholder="e.g. 4"/>
            </div>
            <button type="submit" disabled={submitting}
              style={{padding:"0.75rem 2rem",borderRadius:"0.75rem",border:"none",cursor:submitting?"not-allowed":"pointer",
                fontWeight:900,fontSize:"12.5px",textTransform:"uppercase",letterSpacing:"0.1em",
                background:"var(--text-primary)",color:"white",opacity:submitting?0.6:1,transition:"all 0.2s"}}>
              {submitting?dashboardContent.standup.submitting:dashboardContent.standup.submitBtn}
            </button>
          </div>
          {standMsg && (
            <div style={{display:"flex",alignItems:"flex-start",gap:"8px",padding:"12px 14px",borderRadius:"10px",
              fontSize:"14px",fontWeight:600,
              background:standMsg.t==="success"?"#f0fdf4":"#fff1f2",
              color:standMsg.t==="success"?"#166534":"#be123c",
              border:`1px solid ${standMsg.t==="success"?"#bbf7d0":"#fecdd3"}`}}>
              {standMsg.s}
            </div>
          )}
        </form>
      </div>

      {progress?.logs?.length>0 && (
        <div style={card()}>
          <SH icon={BookOpen} title="Recent Professional Activity" subtitle="Daily Stand-up Entries"/>
          <div style={{display:"flex",flexDirection:"column",gap:"10px"}}>
            {[...progress.logs]
              .sort((a,b) => new Date(b.isoDate).getTime() - new Date(a.isoDate).getTime())
              .slice(0,5)
              .map((l,i)=>(
              <div key={i} style={{display:"flex",gap:"12px",padding:"12px",borderRadius:"12px",border:`1px solid ${l.status==="FLAGGED"?"#fecdd3":"var(--border)"}`,background:l.status==="FLAGGED"?"#fff1f2":"var(--surface)"}}>
                <span style={{minWidth:"75px",fontSize:"11px",fontWeight:900,textTransform:"uppercase",color:"var(--text-secondary)",paddingTop:"2px"}}>{l.displayDate}</span>
                <span style={{flex:1,fontSize:"14px",fontWeight:600,color:"var(--text-primary)"}}>{l.logEntry}</span>
                <div style={{display:"flex", alignItems:"center", gap:"8px"}}>
                  <span style={{fontSize:"11.5px", fontWeight:800, color:l.status==="APPROVED"?"#10b981":l.status==="FLAGGED"?"#ef4444":"#f59e0b"}}>{l.status === "CLAIMED" ? "PENDING" : l.status}</span>
                  <span style={{fontSize:"12.5px", fontWeight:900, color:"var(--text-primary)"}}>{l.hours}h</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Project Tab (Restored Teams, Roles & Start Date Planning) ─────────────────
function ProjectTab({ progress, card, SH, Zap, projectDomains, Database, fetchProgress, interestMap, isLocked }) {
  const [interest, setInterest] = useState("");
  const [prefStart, setPrefStart] = useState("");
  const [actualStart, setActualStart] = useState("");
  const [isDateLockedServer, setIsDateLockedServer] = useState(false);
  const [fetchedProjectDetails, setFetchedProjectDetails] = useState(null);
  const [fetchedTeamMembers,    setFetchedTeamMembers]    = useState(null);
  const [teamLoading,           setTeamLoading]           = useState(false);

  const projectDetails = fetchedProjectDetails || progress?.projectDetails || null;
  const teamMembers = fetchedTeamMembers !== null ? fetchedTeamMembers : (progress?.projectTeam || []);

  useEffect(() => {
    if (!progress?.projectName) return;
    const pName = (progress.projectName || "").trim().toLowerCase();

    fetch("/api/v1/projects")
      .then(r => {
        if (!r.ok) return fetch("/api/v1/admin/projects").then(res => res.json());
        return r.json();
      })
      .then(all => {
        const found = (Array.isArray(all) ? all : []).find(
          p => (p.name || "").trim().toLowerCase() === pName
        );
        if (found) setFetchedProjectDetails(found);
      })
      .catch(err => console.error("Project details fetch failed:", err));

    if (progress?.studentId) {
      setTimeout(() => setTeamLoading(true), 0);
      fetch(`/api/v1/student/project-details/${encodeURIComponent(progress.studentId)}`)
        .then(r => {
          if (!r.ok) {
            return fetch("/api/v1/admin/all-students").then(res => res.json()).then(all => {
              return {
                assigned: true,
                teamMembers: (Array.isArray(all) ? all : []).filter(
                  s => (s.projectName || "").trim().toLowerCase() === pName &&
                       s.id !== progress.studentId
                )
              };
            });
          }
          return r.json();
        })
        .then(data => {
          if (data?.projectDetails) {
            setFetchedProjectDetails(prev => ({ ...prev, ...data.projectDetails }));
          }
          if (Array.isArray(data?.teamMembers)) {
            setFetchedTeamMembers(data.teamMembers);
          }
        })
        .catch(err => console.error("Team fetch failed:", err))
        .finally(() => setTeamLoading(false));
    }
  }, [progress?.projectName, progress?.studentId]);

  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg]               = useState(null);

  const currentAspiration = progress?.fieldOfAspiration || "";
  const interestOptions = interestMap[currentAspiration] || [];
  const getMinDateString = () => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  useEffect(() => {
    if (progress?.studentId) {
      fetch("/api/v1/internships")
        .then(r => r.json())
        .then(all => {
          const mine = all.find(i => i.studentId === progress.studentId);
          if (mine) {
            setPrefStart(mine.preferredStart || "");
            setActualStart(mine.actualStart || "");
            if (mine.preferredStart) {
              setIsDateLockedServer(true);
            }
          }
        }).catch(err => console.error("Internship fetch fail:", err));
    }
  }, [progress?.studentId]);

  const handleInternshipUpdate = async (e) => {
    e.preventDefault();
    if (!prefStart) return;

    const today = new Date();
    const minAllowed = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);
    minAllowed.setHours(0,0,0,0);

    const chosenDate = new Date(prefStart);
    chosenDate.setHours(0,0,0,0);

    if (chosenDate < minAllowed) {
      setMsg({ t:"error", s:`Error: Preferred start date must be at least 1 week in the future (on or after ${minAllowed.toLocaleDateString()}).` });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/internships/update", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ 
          studentId: progress.studentId, 
          preferredStart: prefStart 
        })
      });
      if (res.ok) {
        setMsg({ t:"success", s:"✓ Dates shared with admin." });
        setIsDateLockedServer(true);
        setTimeout(() => setMsg(null), 3500);
      } else {
        const errData = await res.json().catch(() => ({}));
        setMsg({ t:"error", s: errData.error || "Failed to save preferred start date." });
      }
    } catch {
       setMsg({ t:"error", s:"Sync failed." });
    } finally { setSubmitting(false); }
  };

  const handleInterestSubmit = async (e) => {
    e.preventDefault();
    if (!interest) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/student/interest", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ studentId: progress.studentId, interest })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ t:"success", s:"✓ Interest shared successfully." });
        setTimeout(() => fetchProgress(), 2000);
      } else {
        setMsg({ t:"error", s: data.error || "Submission failed." });
      }
    } catch {
       setMsg({ t:"error", s:"Server error." });
    } finally { setSubmitting(false); }
  };

  return (
    <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
      
      {!progress?.projectName && (
        <div style={card({background:"var(--surface)", border:"1px solid var(--warning)", padding:"1.25rem"})}>
          <div style={{display:"flex", gap:"12px", alignItems:"flex-start"}}>
            <div style={{marginTop:"2px"}}><AlertCircle size={18} color="#f59e0b"/></div>
            <div>
              <p style={{fontSize:"12px", fontWeight:900, color:"var(--text-primary)", marginBottom:"4px"}}>Next Steps for Alignment</p>
              <div style={{display:"flex", flexDirection:"column", gap:"6px"}}>
                {[
                  { label:"Gate 1 Assessment", done: progress?.gate1Status === "COMPLETED" || !!progress?.projectName, d:"Required to Understand you" },
                  { label:"Area of Interest Shared", done: !!progress?.areaOfInterest || !!progress?.projectName, d:"Refines your project track" },
                  { label:"Gate 2 Assessment", done: progress?.gate2Status === "COMPLETED" || !!progress?.projectName, d:"Final technical deep-dive" }
                ].map((step,i) => (
                  <div key={i} style={{fontSize:"11px", display:"flex", alignItems:"center", gap:"8px"}}>
                    <span style={{color:step.done?"#10b981":"#94a3b8", fontWeight:900}}>{step.done?"✓":"⏳"}</span>
                    <span style={{fontWeight:600, color:step.done?"#166534":"var(--text-secondary)"}}>{step.label}</span>
                    <span style={{fontSize:"11px", opacity:0.6}}>— {step.d}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {progress?.projectName && (
        <div style={{borderRadius:"1.5rem", border:"2px solid #6366f1", overflow:"hidden", boxShadow:"0 4px 24px -4px rgba(99,102,241,0.15)"}}>

          <div style={{background:"#0f172a", padding:"1.5rem 1.75rem", display:"flex", flexDirection:"column", gap:"1rem"}}>

            <div style={{display:"flex", flexWrap:"wrap", alignItems:"flex-start", justifyContent:"space-between", gap:"1rem"}}>
              <div style={{display:"flex", alignItems:"center", gap:"14px"}}>
                <div style={{width:"44px", height:"44px", background:"#6366f1", borderRadius:"12px", color:"white", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, boxShadow:"0 2px 8px rgba(99,102,241,0.3)"}}>
                  <Zap size={22}/>
                </div>
                <div>
                  <p style={{fontSize:"10px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.2em", color:"#818cf8", margin:"0 0 4px"}}>
                    Project Assigned
                  </p>
                  <h2 style={{fontSize:"20px", fontWeight:900, color:"white", margin:"0 0 6px", lineHeight:1.2}}>
                    {progress.projectName}
                  </h2>
                  <div style={{display:"flex", flexWrap:"wrap", gap:"8px", alignItems:"center"}}>
                    {projectDetails?.domain && (
                      <span style={{fontSize:"10px", fontWeight:900, textTransform:"uppercase", padding:"2px 10px", borderRadius:"8px", background:"rgba(255,255,255,0.08)", color:"#a5b4fc", border:"1px solid rgba(165,180,252,0.3)"}}>
                        {projectDetails.domain}
                      </span>
                    )}
                    {projectDetails?.subDomain && (
                      <span style={{fontSize:"10px", fontWeight:900, textTransform:"uppercase", padding:"2px 10px", borderRadius:"8px", background:"rgba(245,158,11,0.12)", color:"#fcd34d", border:"1px solid rgba(252,211,77,0.25)"}}>
                        {projectDetails.subDomain}
                      </span>
                    )}
                    <span style={{fontSize:"10px", fontWeight:900, textTransform:"uppercase", padding:"2px 10px", borderRadius:"8px", background:"rgba(16,185,129,0.12)", color:"#6ee7b7", border:"1px solid rgba(110,231,183,0.25)"}}>
                      {projectDetails?.status || "Active"}
                    </span>
                  </div>
                </div>
              </div>

              <div style={{background:"rgba(99,102,241,0.2)", border:"1px solid rgba(99,102,241,0.45)", borderRadius:"14px", padding:"12px 18px", textAlign:"right", flexShrink:0}}>
                <p style={{fontSize:"9px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.18em", color:"#a5b4fc", margin:"0 0 3px"}}>Your Role</p>
                <p style={{fontSize:"16px", fontWeight:900, color:"white", margin:0}}>{progress.role || "To Be Confirmed"}</p>
              </div>
            </div>

            <div style={{display:"flex", alignItems:"center", gap:"14px", padding:"12px 16px", borderRadius:"12px", background:"rgba(255,255,255,0.05)", border:"1px solid rgba(255,255,255,0.08)"}}>
              <div style={{width:"44px", height:"44px", borderRadius:"12px", background:"#f59e0b", color:"#0f172a", display:"flex", alignItems:"center", justifyContent:"center", fontSize:"13px", fontWeight:900, flexShrink:0, boxShadow:"0 2px 8px rgba(245,158,11,0.25)"}}>
                {projectDetails?.mentor && projectDetails.mentor.trim().toLowerCase() !== "to be assigned" ? (
                  projectDetails.mentor.split(" ").map(w => w[0]).slice(0,2).join("").toUpperCase()
                ) : (
                  <UserCheck size={20}/>
                )}
              </div>
              <div style={{flex:1, minWidth:0}}>
                <p style={{fontSize:"9px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.18em", color:"#94a3b8", margin:"0 0 2px"}}>Assigned Mentor</p>
                <p style={{fontSize:"13.5px", fontWeight:900, color:"white", margin:0, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>
                  {projectDetails?.mentor || "To Be Assigned"}
                </p>
              </div>
              <span style={{fontSize:"9px", fontWeight:900, textTransform:"uppercase", padding:"3px 10px", borderRadius:"8px", background:"rgba(245,158,11,0.15)", color:"#fcd34d", border:"1px solid rgba(252,211,77,0.25)", flexShrink:0}}>
                Industry Mentor
              </span>
            </div>
          </div>

          <div style={{background:"white", padding:"1.5rem 1.75rem", display:"flex", flexDirection:"column", gap:"1.25rem"}}>

            {projectDetails?.description && (
              <p style={{fontSize:"13px", fontWeight:600, color:"#475569", lineHeight:"1.7", margin:0, padding:"12px 16px", background:"#f8fafc", borderRadius:"12px", border:"1px solid #e2e8f0"}}>
                {projectDetails.description}
              </p>
            )}

            <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))", gap:"1rem"}}>
              {[
                { label:"Due Date",          value: projectDetails?.dueDate                  || "Ongoing",    accent:"#d97706", bg:"#fffbeb", border:"#fcd34d" },
                { label:"Weekly Commitment", value: projectDetails?.internWeeklyCommitment   || "40h / week", accent:"#0284c7", bg:"#f0f9ff", border:"#bae6fd" },
                { label:"Start Date",        value: projectDetails?.startDate                || "TBD",        accent:"#059669", bg:"#f0fdf4", border:"#bbf7d0" },
              ].map(chip => (
                <div key={chip.label} style={{background:chip.bg, border:`1px solid ${chip.border}`, borderRadius:"12px", padding:"12px 14px"}}>
                  <p style={{fontSize:"9px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.15em", color:chip.accent, margin:"0 0 4px"}}>{chip.label}</p>
                  <p style={{fontSize:"13px", fontWeight:900, color:"#0f172a", margin:0}}>{chip.value}</p>
                </div>
              ))}
            </div>

            {projectDetails?.roles?.length > 0 && (
              <div>
                <p style={{fontSize:"10px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.15em", color:"#94a3b8", marginBottom:"10px"}}>
                  Role Slots on This Project
                </p>
                <div style={{display:"flex", flexWrap:"wrap", gap:"8px"}}>
                  {projectDetails.roles.map((r, i) => (
                    <span key={`${r}-${i}`} style={{
                      padding:"5px 14px", borderRadius:"10px", fontSize:"11px", fontWeight:900,
                      textTransform:"uppercase", letterSpacing:"0.06em",
                      background: r === progress.role ? "#0f172a" : "#f1f5f9",
                      color:       r === progress.role ? "#f59e0b"  : "#64748b",
                      border:`1px solid ${r === progress.role ? "#334155" : "#e2e8f0"}`,
                    }}>
                      {r === progress.role && "★ "}{r}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div style={{paddingTop:"1rem", borderTop:"1px solid #f1f5f9"}}>
              <div style={{display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:"12px", flexWrap:"wrap", gap:"8px"}}>
                <p style={{fontSize:"10px", fontWeight:900, textTransform:"uppercase", letterSpacing:"0.15em", color:"#94a3b8", margin:0}}>Your Team on this Project</p>
                <span style={{fontSize:"10px", fontWeight:900, color:"#64748b", background:"#f8fafc", border:"1px solid #e2e8f0", padding:"3px 10px", borderRadius:"8px", textTransform:"uppercase"}}>
                  {teamLoading ? "Loading…" : `${teamMembers.length + 1} intern${teamMembers.length !== 0 ? "s" : ""} incl. you`}
                </span>
              </div>

              <div style={{display:"flex", alignItems:"center", gap:"12px", padding:"12px 14px", borderRadius:"12px", background:"#eef2ff", border:"2px solid #c7d2fe", marginBottom:"8px"}}>
                <div style={{width:"34px", height:"34px", borderRadius:"10px", background:"#6366f1", color:"white", display:"flex", alignItems:"center", justifyContent:"center", fontSize:"11px", fontWeight:900, flexShrink:0}}>
                  YOU
                </div>
                <div style={{flex:1, minWidth:0}}>
                  <p style={{fontSize:"13px", fontWeight:900, color:"#0f172a", margin:"0 0 2px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>{progress?.name || "You"}</p>
                  <p style={{fontSize:"10px", fontWeight:700, color:"#4f46e5", margin:0, textTransform:"uppercase", letterSpacing:"0.06em"}}>{progress?.role || "Your Role"}</p>
                </div>
                <span style={{fontSize:"9px", fontWeight:900, padding:"3px 10px", borderRadius:"8px", background:"#4f46e5", color:"white", textTransform:"uppercase", flexShrink:0}}>You</span>
              </div>

              {teamLoading ? (
                <div style={{height:"48px", borderRadius:"12px", background:"#f8fafc", border:"1px solid #e2e8f0", display:"flex", alignItems:"center", justifyContent:"center"}}>
                  <p style={{fontSize:"11px", fontWeight:700, color:"#94a3b8", margin:0}}>Loading team…</p>
                </div>
              ) : teamMembers.length === 0 ? (
                <div style={{padding:"14px", borderRadius:"12px", background:"#f8fafc", border:"1px dashed #e2e8f0", textAlign:"center"}}>
                  <p style={{fontSize:"11px", fontWeight:700, color:"#94a3b8", margin:0, fontStyle:"italic"}}>No other interns assigned to this project yet.</p>
                </div>
              ) : (
                <div style={{display:"flex", flexDirection:"column", gap:"8px"}}>
                  {teamMembers.map((tm, i) => {
                    const initials = (tm.name || "?").split(" ").map(w => w[0]).slice(0,2).join("").toUpperCase();
                    const avatarColors = ["#0ea5e9","#10b981","#f59e0b","#ef4444","#8b5cf6","#ec4899","#14b8a6"];
                    const avatarColor = avatarColors[i % avatarColors.length];
                    return (
                      <div key={tm.id} style={{display:"flex", alignItems:"center", gap:"12px", padding:"12px 14px", borderRadius:"12px", background:"#f8fafc", border:"1px solid #e2e8f0"}}>
                        <div style={{width:"34px", height:"34px", borderRadius:"10px", background:avatarColor, color:"white", display:"flex", alignItems:"center", justifyContent:"center", fontSize:"11.5px", fontWeight:900, flexShrink:0}}>
                          {initials}
                        </div>
                        <div style={{flex:1, minWidth:0}}>
                          <p style={{fontSize:"13px", fontWeight:900, color:"#0f172a", margin:"0 0 2px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>{tm.name}</p>
                          <div style={{display:"flex", flexWrap:"wrap", gap:"8px", alignItems:"center"}}>
                            <p style={{fontSize:"10px", fontWeight:700, color:avatarColor, margin:0, textTransform:"uppercase", letterSpacing:"0.06em"}}>{tm.role || "Role TBD"}</p>
                            {tm.university && <p style={{fontSize:"10px", fontWeight:600, color:"#94a3b8", margin:0}}>· {tm.university}</p>}
                            {tm.stream    && <p style={{fontSize:"10px", fontWeight:600, color:"#94a3b8", margin:0}}>· {tm.stream}</p>}
                          </div>
                        </div>
                        <div style={{display:"flex", gap:"6px", flexShrink:0}}>
                          <span style={{fontSize:"9px", fontWeight:900, padding:"2px 8px", borderRadius:"6px", background:tm.isGate1Done?"#f0fdf4":"#fff1f2", color:tm.isGate1Done?"#166534":"#be123c", border:`1px solid ${tm.isGate1Done?"#bbf7d0":"#fecdd3"}`}}>G1{tm.isGate1Done?" ✓":" ✗"}</span>
                          <span style={{fontSize:"9px", fontWeight:900, padding:"2px 8px", borderRadius:"6px", background:tm.isGate2Done?"#f0fdf4":"#fff1f2", color:tm.isGate2Done?"#166534":"#be123c", border:`1px solid ${tm.isGate2Done?"#bbf7d0":"#fecdd3"}`}}>G2{tm.isGate2Done?" ✓":" ✗"}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Available Domains */}
      <div style={card()}>
        <SH icon={Zap} title="Available Domains" subtitle="Highlighting tracks as per your academic stream"/>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:"1.8rem"}}>
          {projectDomains.map(d=>{
            const isMatch = d.label === currentAspiration;
            return (
            <div key={d.id} className={`card-executive-pillar group cursor-default ${isMatch?'ring-2 ring-amber-400':''}`}
              style={{position:"relative", border:isMatch?"2px solid #f59e0b":"1px solid var(--border)"}}>
              {isMatch && (
                <div style={{marginBottom:"8px"}}>
                  <span style={{background:"#f59e0b", color:"#0f172a", fontSize:"10px", fontWeight:900, padding:"3px 8px", borderRadius:"6px", textTransform:"uppercase", letterSpacing:"0.06em", display:"inline-block"}}>
                    Your Aspiration
                  </span>
                </div>
              )}
              <div className="pillar-glow"/>
              <div style={{display:"flex",alignItems:"center",gap:"10px",marginBottom:"10px"}}>
                <div className="pillar-icon-box"><Database size={17} color={isMatch?"#f59e0b":"currentColor"}/></div>
                <h3 style={{fontSize:"11.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.08em",color:isMatch?"#f59e0b":"var(--text-primary)"}}>{d.label}</h3>
              </div>
              {d.tracks.map((t,i)=>(
                <div key={i} style={{display:"flex",alignItems:"flex-start",gap:"8px",marginBottom:"6px"}}>
                  <span style={{width:"6px",height:"6px",borderRadius:"50%",background:isMatch?"#f59e0b":d.color,flexShrink:0,marginTop:"5px"}}/>
                  <p style={{fontSize:"12.5px",fontWeight:600,color:isMatch?"var(--text-primary)":"var(--text-secondary)",margin:0}}>{t}</p>
                </div>
              ))}
              <div className="pillar-line"/>
            </div>
          )})}
        </div>
      </div>

      {/* Start Date Planning Form */}
      {isLocked ? (
         <div style={card({opacity:0.7})}>
           <SH icon={Clock} title="Internship Start Planning" subtitle="Selection locked until Stage 1 payment verification"/>
         </div>
      ) : (
         <div style={card({border: "1px solid #10b981", background: "#f0fdf450"})}>
            <SH icon={CalendarCheck} title="Internship Start Planning" subtitle="Share your availability; Admin will finalize after assessment window"/>
            {actualStart && (
               <div style={{marginBottom: "12px", padding: "10px", background: "#6366f1", borderRadius: "11.5px", color: "white"}}>
                  <p style={{fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "2px"}}>Official Internship Commencement</p>
                  <p style={{fontSize: "14px", fontWeight: 900}}>Starts on: {actualStart}</p>
               </div>
            )}
            <form onSubmit={handleInternshipUpdate} style={{display:"flex", alignItems:"flex-end", gap:"12px"}}>
               <div style={{flex:1}}>
                  <FInput 
                    label="Preferred Start Date" 
                    type="date" 
                    value={prefStart} 
                    onChange={e => setPrefStart(e.target.value)} 
                    placeholder="YYYY-MM-DD"
                    disabled={isDateLockedServer}
                    min={getMinDateString()}
                  />
               </div>
               {!isDateLockedServer && (
                 <button type="submit" disabled={submitting || !prefStart}
                  style={{padding:"12px 24px", borderRadius:"0.75rem", border:"none", background:"#10b981", color:"white", fontWeight:900, fontSize:"12.5px", textTransform:"uppercase", letterSpacing:"0.1em", cursor:"pointer", transition:"all 0.2s"}}>
                   {submitting ? "Saving..." : "Save Date"}
                 </button>
               )}
            </form>
            {isDateLockedServer && (
               <p style={{fontSize:"12.5px", marginTop:"10px", color:"#10b981", fontWeight:800, display:"flex", alignItems:"center", gap:"6px"}}>
                  ✓ Preferred Start Date is saved & locked. (Can be shared once only)
               </p>
            )}
            <p style={{fontSize:"11.5px", marginTop:"10px", color:"#166534", fontWeight:600, fontStyle:"italic"}}>
              * Note: You are given 1 week after Stage 1 payment to complete Gate 1 & Gate 2 assessments before your internship can officially commence.
            </p>
            {msg && <p style={{fontSize:"12.5px", marginTop:"8px", color:msg.t==="success"?"#10b981":"#ef4444", fontWeight:700}}>{msg.s}</p>}
         </div>
      )}

      {/* Share Area of Interest */}
      {!progress?.projectName && !progress?.areaOfInterest && interestOptions.length > 0 && (
         <div style={card({border: isLocked ? "1px solid var(--border)" : "1px solid #6366f1", opacity: isLocked ? 0.7 : 1})}>
           <SH icon={Zap} title="Share Area of Interest" subtitle="Choose your specialization within your aspiration field"/>
           {isLocked ? (
             <div style={{padding:"1rem", background:"var(--surface)", borderRadius:"12px", border:"1px solid var(--border)"}}>
               <p style={{fontSize:"12.5px", fontWeight:700, color:"var(--text-secondary)", margin:0}}>
                 Selection locked until Stage 1 payment verification.
               </p>
             </div>
           ) : (
             <form onSubmit={handleInterestSubmit}>
               <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(180px, 1fr))", gap:"10px", marginBottom:"1.25rem"}}>
                 {interestOptions.map(opt => (
                   <button key={opt} type="button" onClick={() => setInterest(opt)}
                    style={{padding:"10px 14px", borderRadius:"10px", fontSize:"12.5px", fontWeight:700, cursor:"pointer",
                      textAlign:"center", width:"100%",
                      background:interest===opt?"#6366f1":"var(--surface)",
                      color:interest===opt?"white":"var(--text-secondary)",
                      border:`1px solid ${interest===opt?"#6366f1":"var(--border)"}`,
                      transition:"all 0.2s"
                    }}>{opt}</button>
                 ))}
               </div>
               <button type="submit" disabled={!interest || submitting}
                style={{padding:"10px 24px", borderRadius:"10px", border:"none", background:"var(--text-primary)", color:"white", fontWeight:900, fontSize:"11px", textTransform:"uppercase", letterSpacing:"0.1em", cursor:"pointer", opacity:(!interest||submitting)?0.6:1}}>
                 {submitting?"Sharing…":"Share Interest"}
               </button>
               {msg && <p style={{fontSize:"12.5px", marginTop:"12px", color:msg.t==="success"?"#10b981":"#ef4444", fontWeight:700}}>{msg.s}</p>}
             </form>
           )}
         </div>
      )}

      {progress?.areaOfInterest && !progress?.projectName && (
         <div style={card()}>
            <SH icon={Zap} title="Interest Recorded" subtitle="Your tracks are being analyzed by practitioners"/>
            <div style={{padding:"12px 14px", borderRadius:"12px", background:"#f0fdf4", border:"1px solid #bbf7d0", display:"flex", alignItems:"center", gap:"11.5px"}}>
               <CheckCircle size={16} color="#10b981"/>
               <p style={{fontSize:"14px", fontWeight:600, color:"#166534", margin:0}}>Your Interest: <strong>{progress.areaOfInterest}</strong></p>
            </div>
         </div>
      )}
    </div>
  );
}

// ── Process Tab ───────────────────────────────────────────────────────────────
function ProcessTab({ card, SH, TrendingUp, internshipProcess, CheckCircle, Zap, Circle }) {
  return (
    <div style={card()}>
      <SH icon={TrendingUp} title="Internship Journey" subtitle="6-phase high-accountability process"/>
      <div style={{position:"relative"}}>
        <div style={{position:"absolute",left:"20px",top:"24px",bottom:"24px",width:"2px",background:"var(--border)"}}/>
        <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
          {internshipProcess.map(step=>{
            const isC=step.status==="completed", isA=step.status==="active";
            return (
              <div key={step.step} style={{display:"flex",gap:"20px",opacity:isA?1:isC?0.8:0.5}}>
                <div style={{width:"40px",height:"40px",borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,zIndex:1,border:"2px solid",
                  background:isC?"#10b981":isA?"#f59e0b":"white",borderColor:isC?"#10b981":isA?"#f59e0b":"var(--border)",color:isC||isA?"white":"var(--text-secondary)"}}>
                  {isC?<CheckCircle size={18}/>:isA?<Zap size={16}/>:<Circle size={16}/>}
                </div>
                <div style={{flex:1,padding:"14px",borderRadius:"12px",border:`1px solid ${isA?"#fcd34d":isC?"#bbf7d0":"var(--border)"}`,background:isA?"#fffbeb":isC?"#f0fdf4":"var(--surface)"}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"4px"}}>
                    <p style={{fontSize:"12.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.08em",color:"var(--text-primary)",margin:0}}>{step.title}</p>
                    <span style={{fontSize:"11px",fontWeight:900,textTransform:"uppercase",padding:"2px 8px",borderRadius:"6px",background:isC?"#dcfce7":isA?"#fef3c7":"#f1f5f9",color:isC?"#166534":isA?"#92400e":"#64748b"}}>{step.week}</span>
                  </div>
                  <p style={{fontSize:"12.5px",color:"var(--text-secondary)",fontWeight:600,margin:0}}>{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── ABC Tab (Restored NCrF Metrics & Steps) ───────────────────────────────────
function ABCTab({ card, SH, CreditCard, Info, abcInfoContent, surf, credits, hours, approvedHours }) {
  return (
    <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
      <div style={card()}>
        <SH icon={CreditCard} title="Academic Bank of Credits (ABC)" subtitle="Your NCrF 2026 compliance dossier"/>
        <div style={{display:"flex",gap:"10px",padding:"16px",borderRadius:"12px",background:"#eef2ff",border:"1px solid #c7d2fe",marginBottom:"1.5rem"}}>
          <Info size={16} color="#6366f1" style={{flexShrink:0,marginTop:"2px"}}/>
          <p style={{fontSize:"14px",color:"#3730a3",fontWeight:600,lineHeight:"1.6",margin:0}}>{abcInfoContent.whatIsABC}</p>
        </div>
        <p style={{fontSize:"11.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.1em",color:"var(--text-secondary)",marginBottom:"14px"}}>How Your Credits Transfer</p>
        <div style={{display:"flex",flexDirection:"column",gap:"10px"}}>
          {abcInfoContent.howItWorks.map((pt,i)=>(
            <div key={i} style={{display:"flex",gap:"12px",padding:"12px 14px",...surf()}}>
              <div style={{width:"24px",height:"24px",borderRadius:"8px",background:"var(--text-primary)",color:"white",display:"flex",alignItems:"center",justifyContent:"center",fontSize:"11.5px",fontWeight:900,flexShrink:0}}>{i+1}</div>
              <p style={{fontSize:"14px",fontWeight:600,color:"var(--text-primary)",margin:0}}>{pt}</p>
            </div>
          ))}
        </div>
      </div>
      <div style={card()}>
        <SH icon={ShieldCheck} title="NCrF 2026 Compliance" subtitle="What the mandate requires, what Aspire delivers"/>
        <div style={{padding:"16px",borderRadius:"12px",background:"#f0fdf4",border:"1px solid #bbf7d0",marginBottom:"1.25rem"}}>
          <p style={{fontSize:"12px",color:"#166534",fontWeight:600,lineHeight:"1.6",margin:0}}>{abcInfoContent.ncrf}</p>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:"1rem"}}>
           <div style={{...surf(),textAlign:"center"}}>
              <p style={{fontSize:"22px",fontWeight:900,color:"var(--text-primary)",margin:"0 0 4px"}}>{hours}h</p>
              <p style={{fontSize:"11px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.08em",color:"var(--text-secondary)",margin:"0 0 2px"}}>Claimed Work</p>
              <p style={{fontSize:"11.5px",color:"var(--text-secondary)",fontWeight:600,fontStyle:"italic",margin:0}}>Recorded in logs</p>
            </div>
            <div style={{...surf(),textAlign:"center"}}>
              <p style={{fontSize:"22px",fontWeight:900,color:"#6366f1",margin:"0 0 4px"}}>{approvedHours || 0}h</p>
              <p style={{fontSize:"11px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.08em",color:"var(--text-secondary)",margin:"0 0 2px"}}>Approved Work</p>
              <p style={{fontSize:"11.5px",color:"var(--text-secondary)",fontWeight:600,fontStyle:"italic",margin:0}}>Verified by Mentor</p>
            </div>
            <div style={{...surf(),textAlign:"center"}}>
              <p style={{fontSize:"22px",fontWeight:900,color:"#6366f1",margin:"0 0 4px"}}>{(credits||0).toFixed(1)}</p>
              <p style={{fontSize:"11px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.08em",color:"var(--text-secondary)",margin:"0 0 2px"}}>Verified Credits</p>
              <p style={{fontSize:"11.5px",color:"var(--text-secondary)",fontWeight:600,fontStyle:"italic",margin:0}}>NCrF compliant</p>
            </div>
        </div>
      </div>
    </div>
  );
}

// ── Scholarship Tab (Restored Tiers & Phased Payment Cards) ───────────────────
function ScholarshipTab({ card, SH, Award, scholarshipProgram, status, CreditCard }) {
  const isNoDues = (status || "").toString().toLowerCase().replace(/[^a-z]/g, "") === "nodues";

  return (
    <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
      <div style={card()}>
        <SH icon={Award} title={scholarshipProgram.title} subtitle="Performance-linked recognition and fee waivers"/>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:"1rem",marginBottom:"1.25rem"}}>
          {scholarshipProgram.tiers.map((tier,i)=>(
            <div key={i} className="card-executive-pillar group cursor-default"
              onMouseEnter={e=>e.currentTarget.style.borderColor=tier.color}
              onMouseLeave={e=>e.currentTarget.style.borderColor="transparent"}
              style={{borderWidth:"2px",borderStyle:"solid",borderColor:"transparent"}}>
              <div className="pillar-glow"/>
              <div style={{display:"flex",alignItems:"center",gap:"11.5px",marginBottom:"11.5px"}}>
                <span style={{fontSize:"28px"}}>{tier.icon}</span>
                <div>
                  <p style={{fontSize:"14px",fontWeight:900,color:"var(--text-primary)",margin:"0 0 2px"}}>{tier.grade}</p>
                  <p style={{fontSize:"11.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.1em",color:tier.color,margin:0}}>{tier.label}</p>
                </div>
              </div>
              <div style={{padding:"12px",borderRadius:"12px",marginBottom:"12px",background:tier.color+"18"}}>
                <p style={{fontSize:"12px",fontWeight:900,color:"var(--text-primary)",margin:0}}>{tier.benefit}</p>
              </div>
              <p style={{fontSize:"11px",color:"var(--text-secondary)",fontWeight:600,fontStyle:"italic"}}>Threshold: {tier.threshold}</p>
              <div className="pillar-line"/>
            </div>
          ))}
        </div>
        <div style={{padding:"16px",borderRadius:"12px",background:"#fffbeb",border:"1px solid #fcd34d"}}>
          <p style={{fontSize:"12px",color:"#92400e",fontWeight:600,lineHeight:"1.6",margin:0}}><strong>Junior Team Lead Pipeline:</strong> {scholarshipProgram.note}</p>
        </div>
      </div>
      <div style={card()}>
        <SH icon={CreditCard} title="Phased Payment Model" subtitle="50% at enrollment · 50% at 320h completion"/>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:"1rem",marginBottom:"1rem"}}>
          {[{ph:"01",l:"Week 0 — 50%",d:"ID generation and testing initiated.",done:true},
            {ph:"02",l:"Week 10 — 50%",d:"Paid upon 320h verification.",done:isNoDues}].map(ph=>(
            <div key={ph.ph} style={{padding:"1.25rem",borderRadius:"1rem",border:`1px solid ${ph.done?"#bbf7d0":"var(--border)"}`,background:ph.done?"#f0fdf4":"var(--surface)"}}>
              <div style={{display:"flex",alignItems:"center",gap:"12px",marginBottom:"11.5px"}}>
                <span style={{fontSize:"24px",fontWeight:900,color:"var(--text-secondary)",opacity:0.3}}>{ph.ph}</span>
                <div><p style={{fontSize:"12px",fontWeight:900,textTransform:"uppercase",color:"var(--text-primary)",margin:"0 0 2px",letterSpacing:"0.05em"}}>{ph.l}</p>
                <span style={{fontSize:"11.5px",fontWeight:900,padding:"3px 10px",borderRadius:"6px",background:ph.done?"#dcfce7":"#fef3c7",color:ph.done?"#166534":"#92400e"}}>{ph.done?"✓ Confirmed":"Pending"}</span></div>
              </div>
              <p style={{fontSize:"12px",color:"var(--text-secondary)",fontWeight:600,margin:0}}>{ph.d}</p>
            </div>
          ))}
        </div>
        <div style={{padding:"14px",borderRadius:"12px",background:"var(--text-primary)",textAlign:"center"}}>
          <p style={{fontSize:"11.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.1em",color:"rgba(255,255,255,0.5)",margin:"0 0 4px"}}>Important Notice</p>
          <p style={{fontSize:"12px",fontWeight:600,color:"white",margin:0}}>Experience Transcript & ABC Credit Transfer initiated <span style={{color:"#f59e0b",fontWeight:900}}>only upon 100% payment settlement (No Dues stage).</span></p>
        </div>
      </div>
    </div>
  );
}

function LockOverlay({ navigate, status, studentId }) {
  const handlePayClick = () => {
    const sid = studentId || localStorage.getItem("studentId");
    if (!sid) {
      alert("We couldn't confirm your Student ID. Please log out and log back in, then try again.");
      return;
    }
    navigate(`/payment?studentId=${sid}`);
  };

  return (
    <div style={{ padding: "2.5rem", borderRadius: "1.5rem", background: "var(--bg-card, white)", border: "1px solid var(--border)", textAlign: "center", boxShadow: "0 10px 25px -5px rgba(0,0,0,0.05)" }}>
      <div style={{ width: "64px", height: "64px", background: "rgba(245, 158, 11, 0.15)", borderRadius: "20px", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.5rem" }}>
        <ShieldCheck size={32} color="#f59e0b" />
      </div>
      <h3 style={{ fontSize: "18px", fontWeight: 900, color: "var(--text-primary)", marginBottom: "0.75rem" }}>{lockContent.title}</h3>
      <p style={{ fontSize: "13px", color: "var(--text-secondary)", fontWeight: 600, lineHeight: "1.6", maxWidth: "400px", margin: "0 auto 1.5rem" }}>
        {lockContent.description}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: "11.5px", alignItems: "center" }}>
        <button onClick={handlePayClick}
          style={{ padding: "12px 24px", borderRadius: "12px", border: "none", background: "var(--text-primary)", color: "white", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.1em", cursor: "pointer" }}>
          {lockContent.actionLabel}
        </button>
        {status && (
          <p style={{ fontSize: "11.5px", fontWeight: 900, textTransform:"uppercase", letterSpacing: "0.05em", color: "#f59e0b", marginTop: "11.5px" }}>
            {lockContent.statusPrefix} {status}
          </p>
        )}
      </div>
    </div>
  );
}

// ── Assessment Tab (Session Lifecycle Orchestrator) ───────────────────────────
function AssessmentTab({ card, SH, FileText, ShieldCheck, surf, progress, isLocked, navigate, fetchProgress, go }) {
  const [showGate1Test, setShowGate1Test]       = useState(false);
  const [showGate2Test, setShowGate2Test]       = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);

  // Active hardware streams & monitoring lifecycle
  const [activeProctorStreams, setActiveProctorStreams] = useState({
    webcamStream: null,
    screenStream: null,
    sessionId: null
  });
  const [isAssessmentMonitoringActive, setIsAssessmentMonitoringActive] = useState(false);
  const [receivedEvents, setReceivedEvents] = useState([]);
  const [pipelineError, setPipelineError]   = useState("");

  const gate1ContainerRef = useRef(null);

  useEffect(() => {
    if (showGate1Test && gate1ContainerRef.current) {
      gate1ContainerRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [showGate1Test]);

  // Clean stream track shutdown
  const stopAllProctorStreams = useCallback(() => {
    if (activeProctorStreams.webcamStream) {
      activeProctorStreams.webcamStream.getTracks().forEach(t => t.stop());
    }
    if (activeProctorStreams.screenStream) {
      activeProctorStreams.screenStream.getTracks().forEach(t => t.stop());
    }
    setActiveProctorStreams({ webcamStream: null, screenStream: null, sessionId: null });
    setIsAssessmentMonitoringActive(false);

    // Notify backend session close
    if (activeProctorStreams.sessionId) {
      fetch("/api/v1/proctor/session-stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: activeProctorStreams.sessionId,
          student_id: progress?.studentId || "candidate_01"
        })
      }).catch(() => {});
    }
  }, [activeProctorStreams, progress?.studentId]);

  useEffect(() => {
    return () => stopAllProctorStreams();
  }, [stopAllProctorStreams]);

  if (isLocked) return <LockOverlay navigate={navigate} status={progress?.status} studentId={progress?.studentId} />;

  const gate1Done       = progress?.hasGate1 || !!progress?.projectName;
  const interestShared  = !!progress?.areaOfInterest || !!progress?.projectName;
  const gate2Score      = parseFloat(progress?.gate2Score);
  const gate2Done       = (!isNaN(gate2Score) && gate2Score > 0) || !!progress?.projectName;
  const isGate2Unlocked = gate1Done && interestShared;

  const handleGate1Complete = () => {
    setShowGate1Test(false);
    stopAllProctorStreams();
    if (fetchProgress) fetchProgress();
  };

  const handleGate2Complete = () => {
    setShowGate2Test(false);
    if (fetchProgress) fetchProgress();
  };

  const handleInitiateGate1 = () => {
    setShowConsentModal(true);
  };

  const handleConsentProceed = ({ webcamStream, screenStream, sessionId }) => {
    setActiveProctorStreams({ webcamStream, screenStream, sessionId });
    setShowConsentModal(false);
    setShowGate1Test(true);
    setIsAssessmentMonitoringActive(false);
  };

  const handleRealEventsReceived = (newEvents) => {
    setReceivedEvents(prev => {
      const updated = [...prev];
      newEvents.forEach(ev => {
        const exists = updated.some(u => u.event_name === ev.event_name && Math.abs(new Date(u.timestamp) - new Date(ev.timestamp)) < 2000);
        if (!exists) updated.unshift(ev);
      });
      return updated.slice(0, 30);
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {showConsentModal && (
        <PreAssessmentConsentModal
          internName={progress?.name || "Student"}
          internId={progress?.studentId || "candidate_01"}
          onClose={() => setShowConsentModal(false)}
          onProceed={handleConsentProceed}
        />
      )}

      {/* Pathway Status Banner */}
      <div style={{ padding: "1.25rem 1.5rem", borderRadius: "1.25rem", background: "var(--surface)", border: "1px solid var(--border)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <p style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.12em", color: "#6366f1", margin: "0 0 2px" }}>Selection Pathway Status</p>
            <h3 style={{ fontSize: "16px", fontWeight: 900, color: "var(--text-primary)", margin: 0 }}>
              {gate2Done ? "🎉 Dual-Gate Selection Completed — Ready for Allocation" : isGate2Unlocked ? "⚡ Stage 2 Active: Ready for Technical Assessment" : gate1Done ? "📌 Stage 1 Complete: Next Share Area of Interest" : "🚀 Stage 1 Active: Gate 1 Assessment Pending"}
            </h3>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "11.5px", fontWeight: 800, padding: "4px 12px", borderRadius: "8px", background: gate1Done ? "#dcfce7" : "#fef3c7", color: gate1Done ? "#166534" : "#92400e", border: `1px solid ${gate1Done ? "#bbf7d0" : "#fcd34d"}` }}>
              Step 1 (Gate 1): {gate1Done ? "✓ Cleared" : "Pending"}
            </span>
            <span style={{ fontSize: "11.5px", fontWeight: 800, padding: "4px 12px", borderRadius: "8px", background: interestShared ? "#dcfce7" : "#fef3c7", color: interestShared ? "#166534" : "#92400e", border: `1px solid ${interestShared ? "#bbf7d0" : "#fcd34d"}` }}>
              Step 2 (Interest): {interestShared ? `✓ ${progress?.areaOfInterest || "Shared"}` : "Pending"}
            </span>
            <span style={{ fontSize: "11.5px", fontWeight: 800, padding: "4px 12px", borderRadius: "8px", background: gate2Done ? "#dcfce7" : isGate2Unlocked ? "#c7d2fe" : "#f1f5f9", color: gate2Done ? "#166534" : isGate2Unlocked ? "#3730a3" : "#64748b", border: `1px solid ${gate2Done ? "#bbf7d0" : isGate2Unlocked ? "#818cf8" : "#cbd5e1"}` }}>
              Step 3 (Gate 2): {gate2Done ? "✓ Passed" : isGate2Unlocked ? "Unlocked" : "Locked"}
            </span>
          </div>
        </div>
      </div>

      <div style={card()}>
        <SH icon={FileText} title="Dual-Gate Selection" subtitle="Two assessments unlock your project allocation"/>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: "1.25rem" }}>

          {/* Gate 1 Card */}
          <div style={{ padding: "1.5rem", borderRadius: "1rem", border: gate1Done ? "2px solid #bbf7d0" : "2px solid var(--warning)", background: gate1Done ? "#f0fdf4" : "#fffbeb" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "1rem" }}>
              <div style={{ width: "40px", height: "40px", borderRadius: "11.5px", background: gate1Done ? "#10b981" : "#f59e0b", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: "18px" }}>1</div>
              <div>
                <p style={{ fontWeight: 900, fontSize: "13px", color: "var(--text-primary)", margin: 0 }}>Gate 1 — Aptitude & Identity</p>
                <span style={{ fontSize: "11px", fontWeight: 900, padding: "2px 8px", borderRadius: "6px", background: gate1Done ? "#dcfce7" : "#fef3c7", color: gate1Done ? "#166534" : "#92400e" }}>{gate1Done ? "✓ Completed" : "Open Now"}</span>
              </div>
            </div>
            <p style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 600, lineHeight: "1.6", marginBottom: "1.25rem" }}>
              Behavioural aptitude, identity verification, and professional readiness evaluation.
            </p>
            {gate1Done ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "10px 18px", borderRadius: "11.5px", background: "#10b981", color: "white", fontSize: "11.5px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", width: "fit-content" }}>
                  ✓ Gate 1 Assessment Completed
                </div>
                {(() => {
                  const fb = getGate1CompletionFeedback({
                    aptitudeScorePct: progress?.gate1Score || 85,
                    dynamicScores: progress?.gate1Traits || {},
                    strength: progress?.strength,
                    weakness: progress?.weakness,
                  });
                  return (
                    <div style={{padding:"14px 16px", background:"white", borderRadius:"14px", color:"#14532D", border:"1px solid #A7F3D0", boxShadow:"0 4px 12px rgba(16, 185, 129, 0.08)"}}>
                      <div style={{display:"flex", alignItems:"center", gap:"6px", marginBottom:"6px"}}>
                        <Sparkles size={16} color="#059669" />
                        <span style={{fontSize:"13.5px", fontWeight:900, color:"#047857", textTransform:"uppercase", letterSpacing:"0.08em"}}>
                          {fb.tagline}
                        </span>
                      </div>
                      <p style={{fontSize:"16px", color:"#065F46", fontWeight:700, margin:0, lineHeight:1.5, fontStyle:"italic"}}>
                        &ldquo;{fb.remark}&rdquo;
                      </p>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <button
                onClick={handleInitiateGate1}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "10px 18px", borderRadius: "11.5px", background: "#4f46e5", color: "white", fontSize: "11.5px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", border: "none", cursor: "pointer" }}>
                <FileText size={13}/> Start Gate 1 Quiz
              </button>
            )}
          </div>

          {/* Gate 2 Card */}
          <div style={{ padding: "1.5rem", borderRadius: "1rem", border: gate2Done ? "2px solid #bbf7d0" : `2px solid ${isGate2Unlocked ? "#c7d2fe" : "var(--border)"}`, background: gate2Done ? "#f0fdf4" : isGate2Unlocked ? "#eef2ff" : "var(--surface)", opacity: isGate2Unlocked || gate2Done ? 1 : 0.85 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "0.75rem" }}>
              <div style={{ width: "40px", height: "40px", borderRadius: "11.5px", background: gate2Done ? "#10b981" : isGate2Unlocked ? "#4f46e5" : "#cbd5e1", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: "18px" }}>2</div>
              <div>
                <p style={{ fontWeight: 900, fontSize: "13px", color: "var(--text-primary)", margin: 0 }}>Gate 2 — Technical Deep-Dive</p>
                <span style={{ fontSize: "11px", fontWeight: 900, padding: "2px 8px", borderRadius: "6px", background: gate2Done ? "#dcfce7" : isGate2Unlocked ? "#c7d2fe" : "#f1f5f9", color: gate2Done ? "#166534" : isGate2Unlocked ? "#3730a3" : "#64748b" }}>
                  {gate2Done ? "✓ Completed" : isGate2Unlocked ? "Open Now" : "🔒 Locked"}
                </span>
              </div>
            </div>
            <p style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 600, lineHeight: "1.6", marginBottom: "1rem" }}>
              Domain-specific technical assessment mapped to your specialization stream.
            </p>

            {gate2Done ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "10px 18px", borderRadius: "11.5px", background: "#10b981", color: "white", fontSize: "11.5px", fontWeight: 900, textTransform: "uppercase" }}>
                ✓ Gate 2 Assessment Completed
              </div>
            ) : isGate2Unlocked ? (
              <button
                onClick={() => setShowGate2Test(true)}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "10px 18px", borderRadius: "11.5px", background: "#4f46e5", color: "white", fontSize: "11.5px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", border: "none", cursor: "pointer" }}>
                <FileText size={13}/> Start Technical Assessment
              </button>
            ) : (
              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "10px 18px", borderRadius: "11.5px", background: "#e2e8f0", color: "#64748b", fontSize: "11.5px", fontWeight: 900 }}>
                🔒 Locked — Complete Prerequisites
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Gate 1 Test Container */}
      {showGate1Test && !gate1Done && (
        <div ref={gate1ContainerRef} style={{ ...card({ border: "2px solid #D97706", background: "#FFFDF9", position: "relative" }), scrollMarginTop: "100px" }}>
          
          {/* Active Candidate PIP Stream Monitor */}
          <CVProctoringSession
            studentId={progress?.studentId || "candidate_01"}
            sessionId={activeProctorStreams.sessionId || "SES_ACTIVE"}
            webcamStream={activeProctorStreams.webcamStream}
            screenStream={activeProctorStreams.screenStream}
            isAssessmentActive={isAssessmentMonitoringActive}
            onEventsDispatched={handleRealEventsReceived}
            onError={err => setPipelineError(err)}
          />

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.5rem", flexWrap: "gap", gap: "10px" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "10px", fontWeight: 900, padding: "2px 8px", borderRadius: "6px", background: isAssessmentMonitoringActive ? "#dcfce7" : "#fef3c7", color: isAssessmentMonitoringActive ? "#166534" : "#92400e" }}>
                  {isAssessmentMonitoringActive ? "● AI Proctor Active" : "Waiting for Assessment Start"}
                </span>
                <p style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.15em", color: "#D97706", margin: 0 }}>Live Session</p>
              </div>
              <p style={{ fontSize: "16px", fontWeight: 900, color: "var(--text-primary)", margin: "4px 0 0" }}>Gate 1 — Adaptive Readiness Feedback</p>
            </div>
            
            <button
              onClick={() => {
                setShowGate1Test(false);
                stopAllProctorStreams();
              }}
              style={{ padding: "6px 14px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--surface)", fontSize: "11px", fontWeight: 900, cursor: "pointer", color: "var(--text-secondary)", textTransform: "uppercase" }}>
              ✕ Close
            </button>
          </div>

          {/* Assessment Component */}
          <div onClickCapture={() => {
            if (!isAssessmentMonitoringActive) {
              setIsAssessmentMonitoringActive(true);
            }
          }}>
            <Gate1Assessment
              studentId={progress?.studentId}
              onStart={() => setIsAssessmentMonitoringActive(true)}
              onComplete={handleGate1Complete}
            />
          </div>

          {pipelineError && (
            <div style={{ marginTop: "1rem", padding: "10px", borderRadius: "8px", background: "#fee2e2", color: "#991b1b", fontSize: "12px", fontWeight: 700 }}>
              {pipelineError}
            </div>
          )}
        </div>
      )}

      {/* Verified Integrity Event Stream Panel */}
      {receivedEvents.length > 0 && (
        <div style={card({ border: "1px solid #e2e8f0" })}>
          <SH icon={ShieldAlert} title="Assessment Integrity Log" subtitle="Real-time verification telemetry for nodal review" />
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "240px", overflowY: "auto" }}>
            {receivedEvents.map((ev, idx) => (
              <div key={idx} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", borderRadius: "8px", background: ev.severity === "CRITICAL" ? "#fff1f2" : "#f8fafc", border: `1px solid ${ev.severity === "CRITICAL" ? "#fecdd3" : "#e2e8f0"}` }}>
                <div>
                  <span style={{ fontSize: "12px", fontWeight: 800, color: ev.severity === "CRITICAL" ? "#be123c" : "#0f172a" }}>{ev.event_name}</span>
                  <p style={{ fontSize: "11px", color: "#64748b", margin: "2px 0 0" }}>{ev.description || "Activity logged during session window"}</p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: "10px", fontWeight: 800, color: "#94a3b8" }}>{new Date(ev.timestamp).toLocaleTimeString()}</span>
                  {ev.evidence_ref && (
                    <span style={{ display: "block", fontSize: "10px", color: "#4f46e5", fontWeight: 700 }}>Evidence Logged</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <p style={{ fontSize: "10.5px", color: "#94a3b8", fontStyle: "italic", margin: "10px 0 0" }}>
            * Integrity logs represent proctor review flags and do not constitute an automated determination of misconduct.
          </p>
        </div>
      )}

      {/* Inline Gate 2 Test */}
      {showGate2Test && !gate2Done && isGate2Unlocked && (
        <div style={card({ border: "2px solid #6366F1", background: "#FAFAFE" })}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.5rem", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <p style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.15em", color: "#6366F1", margin: "0 0 2px" }}>Live Assessment</p>
              <p style={{ fontSize: "16px", fontWeight: 900, color: "var(--text-primary)", margin: 0 }}>Gate 2 — Technical Deep-Dive</p>
            </div>
            <button onClick={() => setShowGate2Test(false)}
              style={{ padding: "6px 14px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--surface)", fontSize: "11px", fontWeight: 900, cursor: "pointer", color: "var(--text-secondary)", textTransform: "uppercase" }}>
              ✕ Close
            </button>
          </div>
          <Gate2Assessment
            studentId={progress?.studentId}
            aspiration={progress?.fieldOfAspiration}
            areaOfInterest={progress?.areaOfInterest}
            onComplete={handleGate2Complete}
          />
        </div>
      )}
    </div>
  );
}

// ── Navigation Registry ───────────────────────────────────────────────────────
const NAV = [
  { id:"overview",    label:"Overview",     icon:Home },
  { id:"standup",     label:"Daily Log",    icon:ClipboardList },
  { id:"project",     label:"My Project",   icon:Zap },
  { id:"process",     label:"Journey",      icon:TrendingUp },
  { id:"mentor",      label:"My Mentor",    icon:Users },
  { id:"abc",         label:"ABC & NCrF",   icon:CreditCard },
  { id:"scholarship", label:"Scholarship",  icon:Award },
  { id:"assessment",  label:"Assessments",  icon:FileText },
];

// ── Main Dashboard ────────────────────────────────────────────────────────────
export default function Dashboard() {
  const navigate = useNavigate();
  const studentId   = localStorage.getItem("studentId");
  const studentName = localStorage.getItem("studentName") || "Student";

  const [progress,      setProgress]      = useState(null);
  const [loading,       setLoading]       = useState(true);
  const [section,       setSection]       = useState("overview");
  const [pwdOpen,       setPwdOpen]       = useState(false);
  const [menuOpen,      setMenuOpen]      = useState(false);
  const [payStatus,     setPayStatus]     = useState(null);
  
  const [logEntry,      setLogEntry]      = useState("");
  const [hoursToday,    setHoursToday]    = useState("");
  const [submitting,    setSubmitting]    = useState(false);
  const [standMsg,      setStandMsg]      = useState(null);
  const [attStatus,     setAttStatus]     = useState("idle");
  const [absAlert,      setAbsAlert]      = useState(false);
  const [assignedMentorData, setAssignedMentorData] = useState(null);
  const [allMentorsData,     setAllMentorsData]     = useState([]);
  const [mentorLoading,      setMentorLoading]      = useState(false);

  useEffect(() => { if (!studentId) navigate("/login"); }, [studentId, navigate]);

  const fetchProgress = useCallback(async () => {
    if (!studentId) return;
    try {
      const r = await fetch(`/api/progress/${studentId}`);
      if (r.ok) setProgress(await r.json());
    } catch (err) {
      console.error("fetchProgress error:", err);
    } finally { setLoading(false); }
  }, [studentId]);

  const fetchPay = useCallback(async () => {
    if (!studentId) return;
    try {
      const r = await fetch(`/api/v1/payment/status/${studentId}`);
      if (r.ok) setPayStatus(await r.json());
    } catch (err) {
      console.error("fetchPay error:", err);
    }
  }, [studentId]);

  useEffect(() => {
    fetchProgress();
    fetchPay();
  }, [fetchProgress, fetchPay]);

  // Mentor fetch effect
  useEffect(() => {
    if (!progress?.projectName) return;
    setTimeout(() => setMentorLoading(true), 0);
    const pName = (progress.projectName || "").trim().toLowerCase();
    Promise.all([
      fetch("/api/v1/admin/projects").then(r => r.json()),
      fetch("/api/v1/admin/mentors").then(r => r.json()),
    ]).then(([projects, mentorsList]) => {
      const proj = (Array.isArray(projects) ? projects : []).find(
        p => (p.name || "").trim().toLowerCase() === pName
      );
      const mentorName = (proj?.mentor || "").trim().toLowerCase();
      const allM = Array.isArray(mentorsList) ? mentorsList : [];
      setAllMentorsData(allM);
      if (mentorName) {
        const found = allM.find(m => (m.name || "").trim().toLowerCase() === mentorName);
        if (found) setAssignedMentorData(found);
      }
    })
    .catch(err => console.error("Mentor data fetch failed:", err))
    .finally(() => setMentorLoading(false));
  }, [progress?.projectName]);

  const markAttendance = async () => {
    if (attStatus==="loading"||attStatus==="success") return;
    setAttStatus("loading");
    try {
      const r = await fetch("/api/attendance",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({studentId,name:studentName})});
      const d = await r.json();
      if (r.ok && d.success) setAttStatus("success");
      else { setAttStatus("error"); setTimeout(()=>setAttStatus("idle"),3000); }
    } catch { setAttStatus("error"); setTimeout(()=>setAttStatus("idle"),3000); }
  };

  const submitStandup = async e => {
    e.preventDefault(); setStandMsg(null); setAbsAlert(false);
    if (logEntry.trim().length<20) { setStandMsg({t:"error",s:"Stand-up must be at least 20 characters."}); return; }
    
    const hrs = parseFloat(hoursToday);
    if (isNaN(hrs)||hrs<=0||hrs>8) { 
      setStandMsg({t:"error",s:hrs>8?"⚠️ Single entry cannot exceed 8 hours.":"Hours must be greater than 0."}); return; 
    }

    const todayStr = new Date().toDateString();
    const hoursAlreadyToday = (progress?.logs || [])
      .filter(l => l.isoDate && new Date(l.isoDate).toDateString() === todayStr)
      .reduce((sum, l) => sum + (parseFloat(l.hours) || 0), 0);

    if (hoursAlreadyToday + hrs > 8) {
      setStandMsg({ t:"error", s: `⚠️ 8-hour Daily Limit Reached. You have already logged ${hoursAlreadyToday.toFixed(1)}h today. Maximum remaining allowed: ${(8 - hoursAlreadyToday).toFixed(1)}h.` });
      return;
    }

    setSubmitting(true);
    try {
      const r = await fetch("/api/standup",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({studentId,logEntry:logEntry.trim(),hoursToday:hrs})});
      const d = await r.json();
      if (!r.ok) throw new Error(d.error||"Submission failed");
      if (d.absenceFlag) setAbsAlert(true);
      setStandMsg({t:"success",s:`✓ Logged ${hrs}h for verification.`});
      setLogEntry(""); setHoursToday(""); fetchProgress();
      if (attStatus !== "success") setAttStatus("success");
    } catch(err) { setStandMsg({t:"error",s:err.message}); }
    finally { setSubmitting(false); }
  };

  const logout = useCallback(() => {
    localStorage.removeItem("studentId");
    localStorage.removeItem("studentName");
    localStorage.removeItem("studentStatus");
    localStorage.removeItem("studentData");
    navigate("/login", { replace: true });
  }, [navigate]);

  const go = id => { setSection(id); setMenuOpen(false); };

  if (loading) return (
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:"var(--surface)"}}>
      <p style={{fontSize:"12.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.15em",color:"var(--text-secondary)"}}>Loading your dashboard…</p>
    </div>
  );

  const hours    = progress?.cumulativeHours ?? 0;
  const credits  = progress?.credits ?? 0;
  const pct      = progress?.progressPct ?? 0;
  const absStreak= progress?.absenceStreak ?? 0;
  const payStatusStr = (progress?.status || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const paid         = payStatus?.isFullyPaid ?? ["stage1", "stage2", "confirmed", "nodues", "activepartial", "approved", "paid"].includes(payStatusStr);
  const isLocked     = !paid;
  const mentor0  = mentors[0];

  const card = (extra={}) => ({background:"white",border:"1px solid var(--border)",borderRadius:"1rem",padding:"1.25rem",boxShadow:"0 1px 3px rgba(0,0,0,0.04)",...extra});
  const surf = (extra={}) => ({background:"var(--surface)",border:"1px solid var(--border)",borderRadius:"0.875rem",padding:"1rem",...extra});
  const badge = (ok) => ({fontSize:"11px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.08em",padding:"3px 10px",borderRadius:"8px",
    background:ok?"#f0fdf4":"#fffbeb", color:ok?"#166534":"#92400e", border:`1px solid ${ok?"#bbf7d0":"#fcd34d"}`});

  const activeContent = section === "overview" ? (
    <OverviewTab {...{ studentName, studentId, progress, paid, navigate, setPwdOpen, hours, TARGET_HOURS, credits, MAX_CREDITS, pct, absStreak, card, SH, Activity, FileText, BookOpen, KCard, Key, CreditCard, badge, go }} />
  ) : section === "standup" ? (
    <StandupTab {...{ absAlert, absStreak, attStatus, markAttendance, logEntry, setLogEntry, hoursToday, setHoursToday, submitting, submitStandup, standMsg, progress, card, SH, CheckCircle, ClipboardList, BookOpen, FInput, AlertCircle, isLocked, navigate }} />
  ) : section === "assessment" ? (
    <AssessmentTab {...{ card, SH, FileText, ShieldCheck, surf, progress, isLocked, navigate, fetchProgress, go }} />
  ) : section === "project" ? (
    <ProjectTab {...{ progress, card, SH, Zap, projectDomains, Database, fetchProgress, interestMap, isLocked }} />
  ) : section === "process" ? (
    <ProcessTab {...{ card, SH, TrendingUp, internshipProcess, CheckCircle, Zap, Circle }} />
  ) : section === "mentor" ? (
    <MentorTab {...{ card, SH, Users, mentor0, mentors, Star, assignedMentorData, mentorLoading, progress }} />
  ) : section === "abc" ? (
    <ABCTab {...{ card, SH, CreditCard, Info, abcInfoContent, surf, credits, hours, approvedHours: progress?.approvedHours }} />
  ) : section === "scholarship" ? (
    <ScholarshipTab {...{ card, SH, Award, scholarshipProgram, status: progress?.status, CreditCard }} />
  ) : <OverviewTab {...{ studentName, studentId, progress, paid, navigate, setPwdOpen, hours, TARGET_HOURS, credits, MAX_CREDITS, pct, absStreak, card, SH, Activity, FileText, BookOpen, KCard, Key, CreditCard, badge, go }} />;

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-light)", display: "flex", flexDirection: "column", fontFamily: "'Urbanist','Inter',sans-serif" }}>
      <header style={{background:"white",borderBottom:"1px solid var(--border)",boxShadow:"0 1px 3px rgba(0,0,0,0.04)",position:"sticky",top:0,zIndex:50}}>
        <div style={{width:"100%",padding:"0.5rem 1rem",display:"flex",alignItems:"center",justifyContent:"space-between",gap:"1rem"}}>
          <div style={{display:"flex",alignItems:"center",gap:"12px",cursor:"pointer"}} onClick={()=>navigate("/")}>
            <img src={siteConfig.logoPath} alt="AIT" style={{height:"44px",width:"auto",objectFit:"contain"}} referrerPolicy="no-referrer"/>
            <div style={{display:"none"}} className="md:block">
              <p style={{fontSize:"12.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.2em",color:"var(--text-primary)",margin:0}}>
                {siteConfig.shortName} <span style={{color:"var(--warning)"}}>{siteConfig.brandAccent}</span>
              </p>
              <p style={{fontSize:"10.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.15em",color:"var(--text-secondary)",margin:0}}>Professional Intern Portal</p>
            </div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:"8px"}}>
            <button onClick={()=>setPwdOpen(true)} style={{display:"flex",alignItems:"center",gap:"6px",padding:"6px 12px",borderRadius:"8px",border:"1px solid var(--border)",background:"var(--surface)",fontSize:"11px",fontWeight:900,textTransform:"uppercase",cursor:"pointer",color:"var(--text-secondary)"}}>
              <Key size={12}/> Password
            </button>
            <button onClick={logout} style={{display:"flex",alignItems:"center",gap:"6px",padding:"6px 12px",borderRadius:"8px",border:"1px solid #fecdd3",background:"#fff1f2",fontSize:"11px",fontWeight:900,textTransform:"uppercase",cursor:"pointer",color:"#ef4444"}}>
              <LogOut size={12}/> Logout
            </button>
            <button onClick={()=>setMenuOpen(v=>!v)} className="md:hidden" style={{padding:"6px",borderRadius:"8px",border:"1px solid var(--border)",background:"var(--surface)",cursor:"pointer",display:"flex"}}>
              <Menu size={18}/>
            </button>
          </div>
        </div>
      </header>

      <div style={{flex:1,display:"flex",width:"100%",margin:"0 auto",padding:"0 0.5rem"}}>
        <aside style={{width:"220px",background:"white",borderRight:"1px solid var(--border)",display:"flex",flexDirection:"column",overflow:"auto",flexShrink:0}}
          className={`${menuOpen?"translate-x-0":"-translate-x-full"} md:translate-x-0 fixed md:sticky top-[60px] left-0 h-[calc(100vh-60px)] md:h-auto z-40 transition-transform duration-300`}>
          <div style={{padding:"1rem 0.75rem",display:"flex",flexDirection:"column",gap:"4px"}}>
            <div style={{padding:"10px 12px",borderRadius:"12px",background:"var(--surface)",border:"1px solid var(--border)",marginBottom:"10px"}}>
              <p style={{fontSize:"10.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.1em",color:"var(--text-secondary)",margin:"0 0 2px"}}>Authenticated as</p>
              <p style={{fontSize:"14px",fontWeight:900,color:"var(--text-primary)",margin:"0 0 1px",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{studentName}</p>
              <p style={{fontSize:"11px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.1em",color:"#f59e0b",marginTop:"2px"}}>{progress?.role || "Aspiring Intern"}</p>
              <p style={{fontSize:"10.5px",fontFamily:"monospace",color:"var(--text-secondary)",margin:0,opacity:0.7}}>ID: {studentId}</p>
            </div>
            {NAV.map(({id,label,icon:Icon})=>{
              const active = section===id;
              return (
                <button key={id} onClick={()=>go(id)}
                  style={{width:"100%",display:"flex",alignItems:"center",gap:"10px",padding:"9px 12px",borderRadius:"10px",
                    fontSize:"11.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.06em",cursor:"pointer",border:"none",
                    background:active?"#4f46e5":"transparent",color:active?"white":"var(--text-secondary)",
                    transition:"all 0.2s"}}>
                  <Icon size={14} color={active?"#fbbf24":"currentColor"}/>
                  {label}
                  <ChevronRight size={11} style={{marginLeft:"auto",opacity:active?1:0.3,color:active?"#fbbf24":"currentColor"}}/>
                </button>
              );
            })}
          </div>
        </aside>

        <main style={{flex:1,padding:"0.875rem 0.75rem",overflowY:"auto",minWidth:0}}>
          {activeContent}
        </main>
      </div>

      <footer style={{background:"white",borderTop:"1px solid var(--border)",padding:"0.75rem 1rem",textAlign:"center"}}>
        <p style={{fontSize:"10.5px",fontWeight:900,textTransform:"uppercase",letterSpacing:"0.25em",color:"var(--text-secondary)",margin:0}}>
          © {siteConfig.copyrightYear} {siteConfig.instituteName} | Institutional Excellence Unit
        </p>
      </footer>

      {pwdOpen && <ChangePwdModal onClose={()=>setPwdOpen(false)} studentId={studentId}/>}
    </div>
  );
}

2