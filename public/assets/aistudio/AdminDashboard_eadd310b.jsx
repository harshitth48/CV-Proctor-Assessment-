// src/pages/AdminDashboard.jsx
// Full institute management dashboard for Founder/Admin
// Sections: Overview · Payments · Students · Universities · Projects · Mentors · Alerts
// Theme: exact home-page CSS variables, Urbanist font, executive card style

import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  LayoutDashboard, CreditCard, Users, Building, BookOpen,
  Star, AlertTriangle, LogOut, ChevronRight, TrendingUp,
  CheckCircle, ShieldCheck, Menu, X, ClipboardList,
  Bell, Search, Eye, RefreshCw, Bookmark, Briefcase, Upload,
  Award, Database, MessageSquareQuote, ChevronUp, ChevronDown, UserPlus,
} from "lucide-react";
import { siteConfig } from "/src/data/siteData";
import ProctorDashboard from ".src/components/ProctorDashboard.jsx";

// Navigation labels

function statusBadge(status) {
  const map = {
    Confirmed: { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
    "No Dues": { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" }, // New
    "Stage 1": { bg: "#eff6ff", color: "#1e40af", border: "#bfdbfe" }, // New
    Initiated: { bg: "#eff6ff", color: "#1e40af", border: "#bfdbfe" },
    Pending:   { bg: "#fffbeb", color: "#92400e", border: "#fcd34d" },
    Active:    { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
    "On Track": { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
    "At Risk": { bg: "#fff1f2", color: "#be123c", border: "#fecdd3" },
    "Gate 1 Awaited": { bg: "#fff1f2", color: "#be123c", border: "#fecdd3" },
    "Gate 2 Awaited": { bg: "#fef3c7", color: "#d97706", border: "#fde68a" },
    "Proj. Alloc. Pending": { bg: "#faf5ff", color: "#7c3aed", border: "#ddd6fe" },
    "Payment Pending": { bg: "#f8fafc", color: "#64748b", border: "#e2e8f0" },
    Inactive:  { bg: "#f1f5f9", color: "#475569", border: "#cbd5e1" },
    Signed:    { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
    "In Progress": { bg: "#eff6ff", color: "#1e40af", border: "#bfdbfe" },
    Negotiation: { bg: "#fffbeb", color: "#92400e", border: "#fcd34d" },
    Distinction: { bg: "#faf5ff", color: "#6b21a8", border: "#e9d5ff" },
    Merit:     { bg: "#eff6ff", color: "#1e40af", border: "#bfdbfe" },
    Pass:      { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
    "Fully Paid": { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
    "50% Paid": { bg: "#eff6ff", color: "#1e40af", border: "#bfdbfe" },
    "Expert Mentor": { bg: "#faf5ff", color: "#7c3aed", border: "#ddd6fe" },
    "Nodal Officer": { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
    Mentor: { bg: "#faf5ff", color: "#7c3aed", border: "#ddd6fe" },
    Nodal: { bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
  };
  const s = map[status] || { bg: "#f8fafc", color: "#64748b", border: "#e2e8f0" };
  return (
    <span style={{
      background: s.bg, color: s.color,
      border: `1px solid ${s.border}`,
      fontSize: "9px", fontWeight: 900,
      textTransform: "uppercase", letterSpacing: "0.08em",
      padding: "3px 8px", borderRadius: "8px", whiteSpace: "nowrap",
    }}>{status}</span>
  );
}

// ─── Section Header ────────────────────────────────────────────────────────────
function SH({ icon: Icon, title, subtitle, children }) {
  return (
    <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-[var(--text-secondary)]">
          <Icon size={17} />
        </div>
        <div>
          <h2 className="text-[12px] font-black uppercase tracking-widest text-[var(--text-primary)]">{title}</h2>
          {subtitle && <p className="text-[10px] text-[var(--text-secondary)] font-semibold italic">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

// ─── Table wrapper ─────────────────────────────────────────────────────────────
function TableWrap({ children }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--border)]">
      <table style={{
        width: "100%", borderCollapse: "collapse",
        fontSize: "11px", fontFamily: "'Urbanist','Inter',sans-serif",
      }}>{children}</table>
    </div>
  );
}
function TH({ children, align = "left" }) {
  return (
    <th style={{
      textAlign: align, padding: "10px 14px",
      background: "var(--surface)",
      fontSize: "9px", fontWeight: 900,
      textTransform: "uppercase", letterSpacing: "0.1em",
      color: "var(--text-secondary)", whiteSpace: "nowrap",
      borderBottom: "1px solid var(--border)",
    }}>{children}</th>
  );
}
function TD({ children, align = "left", bold, wrap }) {
  return (
    <td style={{
      textAlign: align, padding: "10px 14px",
      color: bold ? "var(--text-primary)" : "var(--text-secondary)",
      fontWeight: bold ? 700 : 500,
      borderBottom: "1px solid var(--border)",
      whiteSpace: wrap ? "normal" : "nowrap",
    }}>{children}</td>
  );
}

import {
  universities, mentorRolesLOV, projectLaunchDefaults, adminDashboardLabels as labels
} from "/src/data/adminData";

import { universityLOV } from "/src/data/assessmentData";
import { interestMap } from "/src/data/dashboardData";

const interestLOV = Object.keys(interestMap);

// ── Single canonical helper — matches every variant stored in the Mentors sheet ──
// mentorRolesLOV uses "Nodal Officer"; legacy rows may say "Nodal".
// Using this everywhere eliminates string-mismatch bugs when switching tabs.
const isNodalRole = (role = "") => {
  const r = role.toString().trim().toLowerCase();
  return r === "nodal officer" || r === "nodal";
};

// Navigation labels
const NAV = [
  { id: "overview",     label: "Overview",     icon: LayoutDashboard },
  { id: "approvals",    label: "Verification", icon: ShieldCheck },
  { id: "hours",        label: "Verification of Work", icon: ClipboardList },
  { id: "allocation",   label: "Allocation",   icon: Bookmark },
  { id: "payments",     label: "Payments History", icon: CreditCard },
  { id: "students",     label: "Intern Roster", icon: Users },
  { id: "milestones",   label: "Milestones",   icon: Award },
  { id: "universities", label: "Partnerships", icon: Building },
  { id: "projects",     label: "Project Tracks", icon: BookOpen },
  { id: "testimonials", label: "Testimonials", icon: MessageSquareQuote },
  { id: "mentorApplications", label: "Mentor Applications", icon: UserPlus },
  { id: "institutionInquiries", label: "Institutional Inquiries", icon: Building },
  { id: "mentors",      label: "Expert Mentors", icon: Star },
  { id: "alerts",       label: "Inactivity Alerts", icon: AlertTriangle },
  { id: "settings",     label: "Settings",      icon: RefreshCw },
];

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
export default function AdminDashboard() {
  const navigate = useNavigate();
  const [section, setSection] = useState("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [payFilter, setPayFilter] = useState("All");
  const [mentorFilter, setMentorFilter] = useState("Expert Mentor");
  const [approvalData, setApprovalData] = useState(null); 
  const [allStudents, setAllStudents] = useState([]);
  const [config, setConfig] = useState({ upiId: "", upiName: "", baseFee: "", bankName: "", accountNumber: "", ifsc: "" });
  const [isConfigSaving, setIsConfigSaving] = useState(false);
  const [allPayments, setAllPayments] = useState([]);
  const [liveStats, setLiveStats] = useState(null);
  const [allocationPool, setAllocationPool] = useState(null);
  const [allocating, setAllocating] = useState(null);
  const [fetching, setFetching] = useState(false);
  const [hoursClaims, setHoursClaims] = useState([]);
  const [projectsList, setProjectsList] = useState([]);
  const [mentorsList, setMentorsList] = useState([]);
  const [alertData, setAlertData] = useState([]);
  const [internships, setInternships] = useState([]);
  const [allocationDetail, setAllocationDetail] = useState(null);
  
  // Filters for Verification of Work
  const [workFilterProject, setWorkFilterProject] = useState("All");
  const [workFilterIntern, setWorkFilterIntern] = useState("All");
  
  const [newProject, setNewProject] = useState({ 
    name: "", 
    domain: interestLOV[0] || "Technology & IT Field", 
    subDomain: "", 
    description: "", 
    parentProject: "", 
    startDate: "",
    dueDate: "", 
    mentor: "",
    internWeeklyCommitment: projectLaunchDefaults.internWeeklyCommitment,
    batchSize: projectLaunchDefaults.batchSize,
    roles: ""
  });
  const [newMentor, setNewMentor] = useState({ 
    name: "", 
    role: "Expert Mentor", 
    email: "", 
    mobile: "", 
    domain: interestLOV[0] || "Technology & IT Field", 
    subDomain: "", 
    experience: "", 
    industryKnowledge: "", 
    picture: "",
    university: universityLOV[0]
  });
  
  const [alertMessages, setAlertMessages] = useState({}); // studentId -> msg
  const [alertUniversityFilter, setAlertUniversityFilter] = useState("All");
  const [alertStreamFilter, setAlertStreamFilter] = useState("All");
  const [alertInterestFilter, setAlertInterestFilter] = useState("All");
  const [alertTypeFilter, setAlertTypeFilter] = useState("All");
  const [selectedAlerts, setSelectedAlerts] = useState([]); // List of student IDs
  
  const [selectedUniversity, setSelectedUniversity] = useState(null); // Detailed view for a university
  const [selectedProject, setSelectedProject]       = useState(null); // Detail view
  const [editProject, setEditProject] = useState(null);
  const [isProjectSaving, setIsProjectSaving] = useState(false);
  const [projectInputs, setProjectInputs] = useState({});
  
  // Filters for allocation
  const [filterAspiration, setFilterAspiration] = useState("All");
  const [filterStream, setFilterStream] = useState("All");
  const [filterGate2Range, setFilterGate2Range] = useState("All");

  const adminName = localStorage.getItem("adminName") || "Admin";

  // Testimonial pipeline review state
  const [testimonialsList, setTestimonialsList] = useState([]);
  const [testimonialFilter, setTestimonialFilter] = useState("PENDING");
  const [testimonialActionId, setTestimonialActionId] = useState(null);
  const [testimonialDrafts, setTestimonialDrafts] = useState({}); // id -> edited message text
  const [selectedTestimonialId, setSelectedTestimonialId] = useState(null); // row -> detail modal
  const [testimonialSort, setTestimonialSort] = useState({ key: "timestamp", dir: "desc" });
  const [testimonialHeroBusyId, setTestimonialHeroBusyId] = useState(null);
  const [selectedTestimonialIds, setSelectedTestimonialIds] = useState([]); // bulk checkbox selection
  const [testimonialBulkBusy, setTestimonialBulkBusy] = useState(false);

  // Mentor application ("Join the Circle") review state
  const [applicationsList, setApplicationsList] = useState([]);
  const [applicationFilter, setApplicationFilter] = useState("NEW");
  const [applicationActionId, setApplicationActionId] = useState(null);
  const [selectedApplicationId, setSelectedApplicationId] = useState(null); // row -> detail modal

  // Institutional inquiry ("Discuss Institutional Partnership") review state
  const [inquiriesList, setInquiriesList] = useState([]);
  const [inquiryFilter, setInquiryFilter] = useState("NEW");
  const [inquiryActionId, setInquiryActionId] = useState(null);
  const [selectedInquiryId, setSelectedInquiryId] = useState(null); // row -> detail modal

  const navTo = (id) => { 
    setSection(id); 
    setMobileOpen(false); 
    if (id === "hours") fetchHoursClaims();
    if (id === "approvals") fetchApprovals();
    if (id === "students") {
      fetchAllStudents();
      fetchInternships();
    }
    if (id === "payments") fetchAllPayments();
    if (id === "allocation") {
      fetchAllocationPool();
      fetchInternships();
    }
    if (id === "projects") fetchProjects();
    if (id === "mentors") fetchMentors();
    if (id === "mentorApplications") fetchApplications();
    if (id === "institutionInquiries") fetchInquiries();
    if (id === "alerts") fetchAlerts();
    if (id === "milestones") {
      fetchAllStudents();
      fetchInternships();
    }
    if (id === "settings") {
      fetch("/api/v1/payment/config")
        .then(r => r.ok ? r.json() : null)
        .then(d => d && setConfig(d));
    }
  };

  const handleConfigUpdate = async (e) => {
    e.preventDefault();
    setIsConfigSaving(true);
    try {
      const res = await fetch("/api/v1/payment/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
      });
      if (res.ok) alert("Organization settings updated.");
    } catch {
      alert("Failed to update config.");
    } finally {
      setIsConfigSaving(false);
    }
  };

  const fetchInternships = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/internships");
      if (res.ok) {
        const data = await res.json();
        setInternships(data || []);
      }
    } catch (err) {
      console.error("Fetch internships error:", err);
    }
  }, []);

  const fetchApprovals = useCallback(async () => {
    setFetching(true);
    try {
      const res = await fetch("/api/v1/admin/pending-approvals");
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      setApprovalData(data);
    } catch (err) {
      console.error("Fetch error:", err);
      setApprovalData([]);
    } finally {
      setFetching(false);
    }
  }, []);

  const fetchAllStudents = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/all-students");
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      setAllStudents(data);
    } catch (err) {
      console.error("Fetch students error:", err);
    }
  }, []);

  const fetchAllPayments = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/all-payments");
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      setAllPayments(data);
    } catch (err) {
      console.error("Fetch payments error:", err);
    }
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/stats");
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      setLiveStats(data);
    } catch (err) {
      console.error("Fetch stats error:", err);
    }
  }, []);

  const fetchTestimonials = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/admin/testimonials?status=${testimonialFilter}`);
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      setTestimonialsList(data);
    } catch (err) {
      console.error("Fetch testimonials error:", err);
    }
  }, [testimonialFilter]);

  const reviewTestimonial = async (id, status, editedMessage) => {
    setTestimonialActionId(id);
    try {
      const res = await fetch("/api/v1/admin/testimonials/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, reviewedBy: adminName, editedMessage }),
      });
      if (res.ok) {
        setTestimonialDrafts((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setSelectedTestimonialId((cur) => (cur === id ? null : cur));
        await fetchTestimonials();
      } else {
        alert("Action failed. Please try again.");
      }
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setTestimonialActionId(null);
    }
  };

  const toggleHero = async (id, nextIsHero) => {
    setTestimonialHeroBusyId(id);
    try {
      const res = await fetch("/api/v1/admin/testimonials/hero", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isHero: nextIsHero }),
      });
      if (res.ok) {
        await fetchTestimonials();
      } else {
        alert("Hero update failed. Please try again.");
      }
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setTestimonialHeroBusyId(null);
    }
  };

  const bulkApproveTestimonials = async () => {
    if (selectedTestimonialIds.length === 0) return;
    setTestimonialBulkBusy(true);
    try {
      for (const id of selectedTestimonialIds) {
        await fetch("/api/v1/admin/testimonials/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, status: "APPROVED", reviewedBy: adminName }),
        });
      }
      setSelectedTestimonialIds([]);
      await fetchTestimonials();
    } finally {
      setTestimonialBulkBusy(false);
    }
  };

  const bulkSetHeroTestimonials = async (nextIsHero) => {
    if (selectedTestimonialIds.length === 0) return;
    setTestimonialBulkBusy(true);
    try {
      for (const id of selectedTestimonialIds) {
        await fetch("/api/v1/admin/testimonials/hero", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, isHero: nextIsHero }),
        });
      }
      setSelectedTestimonialIds([]);
      await fetchTestimonials();
    } finally {
      setTestimonialBulkBusy(false);
    }
  };

  const fetchApplications = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/admin/mentor-applications?status=${applicationFilter}`);
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      setApplicationsList(data);
    } catch (err) {
      console.error("Fetch mentor applications error:", err);
    }
  }, [applicationFilter]);

  const reviewApplication = async (id, status) => {
    setApplicationActionId(id);
    try {
      const res = await fetch("/api/v1/admin/mentor-applications/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, reviewedBy: adminName }),
      });
      if (res.ok) {
        setSelectedApplicationId((cur) => (cur === id ? null : cur));
        await fetchApplications();
      } else {
        alert("Action failed. Please try again.");
      }
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setApplicationActionId(null);
    }
  };

  const fetchInquiries = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/admin/institution-inquiries?status=${inquiryFilter}`);
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      setInquiriesList(data);
    } catch (err) {
      console.error("Fetch institution inquiries error:", err);
    }
  }, [inquiryFilter]);

  const reviewInquiry = async (id, status) => {
    setInquiryActionId(id);
    try {
      const res = await fetch("/api/v1/admin/institution-inquiries/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, reviewedBy: adminName }),
      });
      if (res.ok) {
        setSelectedInquiryId((cur) => (cur === id ? null : cur));
        await fetchInquiries();
      } else {
        alert("Action failed. Please try again.");
      }
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setInquiryActionId(null);
    }
  };

  const handleApproveAction = async (studentId, utr, isFinal) => {
    if (!window.confirm("Confirm this approval?")) return;
    try {
      const res = await fetch("/api/v1/admin/approve-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, utr, isFinal })
      });
      if (res.ok) {
        alert("Status Updated");
        fetchApprovals();
        fetchStats();
      }
    } catch (err) {
      console.error("Action failed:", err);
    }
  };

  const fetchAllocationPool = useCallback(async () => {
    setFetching(true);
    try {
      const res = await fetch("/api/v1/admin/allocation-pool");
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      setAllocationPool(data);
    } catch (err) {
      console.error("Fetch allocation pool error:", err);
      setAllocationPool([]);
    } finally {
      setFetching(false);
    }
  }, []);

  const fetchHoursClaims = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/hours-claims");
      const data = await res.json();
      setHoursClaims(data);
    } catch (err) { console.error(err); }
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/projects");
      const data = await res.json();
      setProjectsList(data);
    } catch (err) { console.error(err); }
  }, []);

  const fetchMentors = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/mentors");
      const data = await res.json();
      setMentorsList(data);
    } catch (err) { console.error(err); }
  }, []);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/alerts");
      const data = await res.json();
      setAlertData(data);
    } catch (err) { console.error(err); }
  }, []);
  
  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/payment/config");
      if (res.ok) {
        const d = await res.json();
        if (d) {
          const sec = d.gate2SecondsPerQuestion || d.gate2MinutesPerQuestion || "60";
          setConfig({ ...d, gate2SecondsPerQuestion: sec });
        }
      }
    } catch (err) {
      console.error(err);
    }
  }, []);
  

  const handleApproveHours = async (studentId, isoDate) => {
    try {
      const res = await fetch("/api/v1/admin/approve-hours", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, isoDate })
      });
      if (res.ok) {
        alert("Hours Approved");
        fetchHoursClaims();
      }
    } catch (err) { console.error(err); }
  };

  const handleAddProject = async () => {
    if (!newProject.name) return;
    try {
      const res = await fetch("/api/v1/admin/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newProject)
      });
      if (res.ok) {
        alert("Project Added");
        setNewProject({ 
          name: "", 
          domain: interestLOV[0], 
          subDomain: "", 
          description: "", 
          parentProject: "", 
          startDate: "",
          dueDate: "", 
          mentor: "",
          internWeeklyCommitment: projectLaunchDefaults.internWeeklyCommitment,
          batchSize: projectLaunchDefaults.batchSize,
          roles: ""
        });
        fetchProjects();
      }
    } catch (err) { console.error(err); }
  };

  const startProjectEdit = () => {
    if (!selectedProject) return;
    setEditProject({
      ...selectedProject,
      originalName: selectedProject.name,
      roles: Array.isArray(selectedProject.roles) ? selectedProject.roles.join(", ") : (selectedProject.roles || "")
    });
  };

  const handleUpdateProject = async () => {
    if (!editProject?.name) return alert("Project Name is required");
    setIsProjectSaving(true);
    try {
      const res = await fetch("/api/v1/admin/projects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editProject)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Project update failed");

      const updatedProject = {
        ...editProject,
        roles: (editProject.roles || "").split(",").map(r => r.trim()).filter(Boolean)
      };
      setSelectedProject(updatedProject);
      setEditProject(null);
      await fetchProjects();
      alert("Project updated");
    } catch (err) {
      console.error(err);
      alert(err.message || "Project update failed");
    } finally {
      setIsProjectSaving(false);
    }
  };

  const handleAddMentor = async () => {
    if (!newMentor.name) return;
    try {
      const res = await fetch("/api/v1/admin/mentors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newMentor)
      });
      if (res.ok) {
        alert("Mentor Added");
        setNewMentor({ 
          name: "", 
          role: "Mentor", 
          email: "", 
          mobile: "", 
          domain: interestLOV[0], 
          subDomain: "", 
          experience: "", 
          industryKnowledge: "", 
          picture: "",
          university: universityLOV[0] 
        });
        fetchMentors();
      }
    } catch (err) { console.error(err); }
  };

  useEffect(() => {
    const fetchData = async () => {
      // Basic data needed for various counts/overview
      await fetchStats();
      await fetchAllStudents();
      await fetchProjects();
      await fetchMentors();
      await fetchAlerts();

      if (section === "approvals") await fetchApprovals();
      if (section === "payments") await fetchAllPayments();
      if (section === "allocation") {
        await fetchAllocationPool();
      }
      if (section === "hours") await fetchHoursClaims();
      if (section === "settings") await fetchConfig();
      if (section === "testimonials") await fetchTestimonials();
      if (section === "mentorApplications") await fetchApplications();
      if (section === "institutionInquiries") await fetchInquiries();
    };
    fetchData();
  }, [section, fetchApprovals, fetchAllStudents, fetchAllPayments, fetchStats, fetchAllocationPool, fetchHoursClaims, fetchProjects, fetchMentors, fetchAlerts, fetchConfig, fetchTestimonials, fetchApplications, fetchInquiries]);

  // Re-fetch the testimonials queue when the status filter changes while
  // already on that tab (fetchData above only fires on section change).
  useEffect(() => {
    if (section === "testimonials") fetchTestimonials();
    setSelectedTestimonialIds([]); // clear stale bulk-selection when filter/section changes
  }, [testimonialFilter, section, fetchTestimonials]);

  // Same pattern for the Mentor Applications queue.
  useEffect(() => {
    if (section === "mentorApplications") fetchApplications();
  }, [applicationFilter, section, fetchApplications]);

  // Same pattern for the Institutional Inquiries queue.
  useEffect(() => {
    if (section === "institutionInquiries") fetchInquiries();
  }, [inquiryFilter, section, fetchInquiries]);

  



  // Guard
  useEffect(() => {
    if (localStorage.getItem("adminAuth") !== "true") navigate("/admin");
  }, [navigate]);
  
  // Confirm payment handler
  const confirmPayment = async (studentId, utr) => {
    handleApproveAction(studentId, utr, false);
  };

  const handleAllocate = async (studentId, projectName, role) => {
    if (!projectName) return alert("Select Project Name");
    const student = (allocationPool || []).find(s => s.studentId === studentId);
    const finalRole = role || student?.gate2RecommendedRole || student?.secondaryRecommendedRole || "";
    setAllocating(studentId);
    try {
      const res = await fetch("/api/v1/admin/allocate-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, projectName, role: finalRole })
      });
      if (res.ok) {
        alert("Project Allocated");
        await fetchAllocationPool();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setAllocating(null);
    }
  };

  const logout = useCallback(() => {
    localStorage.removeItem("adminAuth");
    localStorage.removeItem("adminName");
    localStorage.removeItem("adminRole");
    localStorage.removeItem("adminUid");
    localStorage.removeItem("adminUniversity");
    localStorage.removeItem("staffInfo");
    sessionStorage.removeItem("staffInfo");
    navigate("/admin", { replace: true });
  }, [navigate]);

  useEffect(() => {
    const handlePopState = () => {
      logout();
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [logout]);

  // ── SECTION: OVERVIEW ────────────────────────────────────────────────────────
  const renderOverview = () => {
    const displayKpis = liveStats ? [
      { label: "Total Registered", value: liveStats.totalStudents, delta: "Total Students in Registry", color: "#0F172A" },
      { label: "Active Interns", value: allStudents.filter(u => u.status === "On Track").length, delta: "Project Tracks Live", color: "#4f46e5" },
      { label: "Revenue Base", value: `₹${(liveStats.totalRevenue / 1000).toFixed(1)}k`, delta: "Sum of Stage 1 & Final Fees", color: "#10b981" },
      { label: "Pending Verification", value: liveStats.pendingApprovals, delta: "UTRs Awaiting Verification", color: "#f59e0b" },
      { label: "Project Tracks", value: liveStats.totalProjects || 0, delta: "Live Opportunity Paths", color: "#6366f1" },
      { label: "Expert Mentors", value: liveStats.totalMentors || 0, delta: "Industry Practitioners", color: "#8b5cf6" },
    ] : [];

    const domainEntries = liveStats?.domainCounts ? Object.entries(liveStats.domainCounts).map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / (allStudents.length || 1)) * 100),
      color: label.includes("Tech") ? "#4f46e5" : label.includes("Commerce") ? "#f59e0b" : label.includes("Humanities") ? "#10b981" : "#8b5cf6"
    })).sort((a, b) => b.count - a.count) : [];

    return (
      <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
        {/* KPI grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {displayKpis.map((k) => (
            <div key={k.label} className="bg-white border border-[var(--border)] rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
              <p className="text-[9px] font-black uppercase tracking-widest text-[var(--text-secondary)] mb-2">{k.label}</p>
              <p className="text-2xl font-black" style={{ color: k.color }}>{k.value}</p>
              <p className="text-[10px] text-[var(--text-secondary)] font-semibold mt-1 italic">{k.delta}</p>
            </div>
          ))}
        </div>

      {/* Domain breakdown */}
      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <SH icon={TrendingUp} title="Interest Domain Distribution" subtitle="Intern focus areas based on registration data" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4"> 
          {domainEntries.map((d) => (
            <div key={d.label} className="p-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex justify-between items-center mb-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-[var(--text-primary)] truncate pr-2" title={d.label}>{d.label}</p>
                <span className="text-lg font-black" style={{ color: d.color }}>{d.count}</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--border)] overflow-hidden">
                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${d.pct}%`, background: d.color || "#4f46e5" }} />
              </div>
              <p className="text-[10px] text-[var(--text-secondary)] font-semibold mt-1">{d.pct}% of cohort</p>
            </div>
          ))}
          {domainEntries.length === 0 && <p className="text-[10px] text-slate-400 italic">Awaiting intern registration data...</p>}
        </div>
      </div>

      {/* University Engagement Matrix */}
      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <SH icon={AlertTriangle} title={labels.universityMatrix.title} subtitle={labels.universityMatrix.subtitle}>
          <button onClick={() => navTo("alerts")} className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-[var(--text-secondary)] hover:text-red-500 transition-colors">
            Detailed Alerts <ChevronRight size={11} />
          </button>
        </SH>
        
        <TableWrap>
          <thead>
            <tr>
              <TH>Institutional Unit</TH>
              <TH align="center">Total Interns</TH>
              <TH align="center">At Critical Risk</TH>
              <TH align="center">Internship Completed</TH>
              <TH align="center">Payment Awaited</TH>
              <TH align="center">Detailed View</TH>
            </tr>
          </thead>
          <tbody>
           {(() => {
             const universityMap = {};
             allStudents.forEach(s => {
               const uni = s.university || "Other Centers";
               if (!universityMap[uni]) {
                 universityMap[uni] = { total: 0, critical: 0, completed: 0, paymentAwaited: 0 };
               }
               universityMap[uni].total++;
               if (s.isCompleted) universityMap[uni].completed++;
               if (s.status === "Payment Pending") universityMap[uni].paymentAwaited++;
             });
             
             alertData.forEach(a => {
               const uni = a.university || "Other Centers";
               if (universityMap[uni]) universityMap[uni].critical++;
             });

             const sortedEntries = Object.entries(universityMap).sort((a, b) => b[1].total - a[1].total);

             return sortedEntries.map(([uni, stats]) => (
               <tr key={uni} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                  <TD bold>{uni}</TD>
                  <TD align="center" bold>{stats.total}</TD>
                  <TD align="center" bold>
                    <span className={stats.critical > 0 ? "text-red-500" : "text-emerald-500"}>
                      {stats.critical}
                    </span>
                  </TD>
                  <TD align="center" bold>{stats.completed}</TD>
                  <TD align="center" bold>{stats.paymentAwaited}</TD>
                  <TD align="center">
                    <button 
                      onClick={() => setSelectedUniversity(uni)}
                      className="p-1.5 hover:bg-slate-100 rounded-lg text-indigo-600 transition-all"
                    >
                      <Eye size={16} />
                    </button>
                  </TD>
               </tr>
             ));
           })()}
          </tbody>
        </TableWrap>

        {/* University Detailed Popover/Modal Overlay */}
        {selectedUniversity && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
            <div className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-5xl max-h-[85vh] overflow-hidden flex flex-col border border-slate-200">
              <div className="p-8 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-black text-slate-900">{selectedUniversity}</h3>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Intern Recognition Registry</p>
                </div>
                <button 
                  onClick={() => setSelectedUniversity(null)}
                  className="p-3 hover:bg-slate-100 rounded-2xl transition-all"
                >
                  <X size={20} className="text-slate-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-8 pt-0">
                <TableWrap>
                  <thead>
                    <tr className="sticky top-0 bg-white z-10">
                      <TH>Institutional ID (Roll No)</TH>
                      <TH>Legal Name</TH>
                      <TH>Academic Stream</TH>
                      <TH>Field of Aspiration</TH>
                      <TH>Portal Status</TH>
                      <TH align="center">Progress</TH>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {allStudents.filter(s => (s.university || "Other Centers") === selectedUniversity).map(s => (
                      <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                        <TD bold>
                          <div className="flex flex-col">
                            <span className="text-[12px] font-black text-slate-900">{s.rollNo || "N/A"}</span>
                            <span className="text-[9px] font-bold text-slate-400 tracking-tighter uppercase">{s.id}</span>
                          </div>
                        </TD>
                        <TD bold>{s.name}</TD>
                        <TD>
                           <p className="text-[11px] font-bold text-slate-700">{s.stream}</p>
                           <p className="text-[9px] text-slate-400 uppercase font-black">{s.duration || "6 Weeks"}</p>
                        </TD>
                        <TD>
                           <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md text-[9px] font-black uppercase">
                             {s.fieldOfAspiration}
                           </span>
                        </TD>
                        <TD>{statusBadge(s.status)}</TD>
                        <TD align="center">
                          <div className="flex items-center gap-2 justify-center">
                            <div className="w-12 h-1 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-500" style={{ width: `${s.isCompleted ? 100 : 40}%` }} />
                            </div>
                            <span className="text-[9px] font-black text-slate-500">{s.isCompleted ? "DONE" : "ACTV"}</span>
                          </div>
                        </TD>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              </div>

              <div className="p-8 border-t border-slate-100 bg-slate-50 flex justify-between items-center">
                <p className="text-[10px] font-bold text-slate-400 uppercase">
                  End of Registry for {selectedUniversity}
                </p>
                <div className="flex gap-4">
                  <button className="px-6 py-2.5 bg-white border border-slate-200 text-slate-900 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-slate-50 transition-all flex items-center gap-2">
                    <LogOut size={12} className="rotate-180" /> Export List
                  </button>
                  <button onClick={() => setSelectedUniversity(null)} className="px-8 py-2.5 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-indigo-600 transition-all shadow-lg">
                    Close View
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {allStudents.length === 0 && <p className="text-center text-[10px] text-slate-400 py-4 font-bold uppercase">Registry Synchronization Required...</p>}
      </div>
      

      {/* Dual-gate pipeline status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
           <SH icon={ShieldCheck} title="Verification Queue" subtitle="Pending financial audits" />
           <div className="space-y-3">
              <div className="flex justify-between items-center p-3 rounded-xl bg-orange-50 border border-orange-100">
                 <span className="text-[11px] font-bold text-orange-700">Stage 1 (Initial Setup Fees)</span>
                 <span className="text-[14px] font-black text-orange-800">{liveStats?.pendingApprovals || 0} Awaiting</span>
              </div>
              <button onClick={() => navTo("approvals")} className="w-full py-3 bg-slate-900 text-white text-[9px] font-black uppercase tracking-widest rounded-xl hover:bg-orange-600 transition-colors">
                 Go to Verification Center
              </button>
           </div>
        </div>

        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
           <SH icon={ClipboardList} title="Work Log Queue" subtitle="Intern reported hours" />
           <div className="space-y-3">
              <div className="flex justify-between items-center p-3 rounded-xl bg-indigo-50 border border-indigo-100">
                 <span className="text-[11px] font-bold text-indigo-700">Daily Claims</span>
                 <span className="text-[14px] font-black text-indigo-800">{hoursClaims?.length || 0} Pending</span>
              </div>
              <button onClick={() => navTo("hours")} className="w-full py-3 bg-slate-900 text-white text-[9px] font-black uppercase tracking-widest rounded-xl hover:bg-indigo-600 transition-colors">
                 Audit Performance Logs
              </button>
           </div>
        </div>
      </div>
      {/* COMPUTER VISION PROCTOR DASHBOARD */ }
      <div className="mb-8">
        <ProctorDashboard />
      </div>
      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <SH icon={ShieldCheck} title={labels.dualGatePipeline.title} subtitle={labels.dualGatePipeline.subtitle} />
          <div className="bg-slate-900 text-white px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-[0.2em]">Batch: {allStudents.find(s => s.batch)?.batch || (() => {
            const d = new Date();
            const year = d.getFullYear();
            const month = d.getMonth() + 1;
            return month >= 4 ? `${year}-${(year + 1).toString().slice(-2)}` : `${year - 1}-${year.toString().slice(-2)}`;
          })()}</div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {[
            { label: "Gate 1 Completed", value: allStudents.filter(s => s.isGate1Done).length, color: "#10b981" },
            { label: "Gate 2 Completed", value: allStudents.filter(s => s.isGate2Done).length, color: "#4f46e5" },
            { label: "Gate 2 Awaited", value: allStudents.filter(s => s.isGate1Done && !s.isGate2Done).length, color: "#f59e0b" },
            { label: "Fully Allocated", value: allStudents.filter(s => (s.projectName || "").trim() !== "" ).length, color: "#8b5cf6" },
            { label: "Internship Completed", value: allStudents.filter(s => s.isCompleted).length, color: "#0F172A" },
          ].map((s) => (
            <div key={s.label} className="p-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-center">
              <p className="text-2xl font-black mb-1" style={{ color: s.color }}>{s.value}</p>
              <p className="text-[9px] font-black uppercase tracking-widest text-[var(--text-secondary)]">{s.label}</p>
            </div>
          ))}
        </div>
        {/* Gate 1 Google Form link */}
        <div className="mt-5 p-4 rounded-2xl border border-indigo-100 bg-indigo-50 flex items-center justify-between flex-wrap gap-3">
          <div>
            <p className="text-[11px] font-black text-indigo-800">Gate 1 Form — Official Profile Registration</p>
            <p className="text-[10px] text-indigo-600 font-semibold">Students complete this form as part of the aptitude &amp; identity filter</p>
          </div>
          <a
            href="https://docs.google.com/forms/d/e/1FAIpQLSfUI_D0heR32zVjWFHUl7AossW4WX3H9CBvAcdTi7XVNcibXg/viewform"
            target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-all"
            style={{ background: "#4f46e5" }}
          >
            <Eye size={12} /> View Form
          </a>
        </div>
      </div>
    </div>
  );
};

// ── SECTION: VERIFICATION CENTER ───────────────────────────────────────────
// ── SECTION: VERIFICATION CENTER ───────────────────────────────────────────
  const renderVerificationCenter = () => {
  
  // 1. Initial Loading
  if (approvalData === null || (fetching && approvalData.length === 0)) {
    return (
      <div className="flex flex-col items-center justify-center p-20 bg-white rounded-3xl border border-dashed border-[var(--border)]">
        <RefreshCw className="animate-spin text-indigo-600 mb-4" size={32} />
        <p className="text-[11px] font-black uppercase tracking-widest text-[var(--text-secondary)]">
          Syncing with Data Registry...
        </p>
      </div>
    );
  }

  // 2. Empty State (After Fetch)
  if (approvalData.length === 0) {
    return (
      <div className="bg-white border border-[var(--border)] rounded-3xl p-12 text-center shadow-sm">
        <div className="w-16 h-16 bg-green-50 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4">
           <CheckCircle size={32} />
        </div>
        <h3 className="text-[14px] font-black text-slate-900 mb-1">Queue Cleared</h3>
        <p className="text-[11px] text-slate-500 font-bold uppercase tracking-wider mb-6">No pending payment verifications found</p>
        <button 
          onClick={fetchApprovals}
          className="px-6 py-2 bg-indigo-50 text-indigo-600 text-[10px] font-black rounded-xl uppercase hover:bg-indigo-100 transition-all"
        >
          Force Refresh Sync
        </button>
      </div>
    );
  }

  // 2. The Main Table (Now wrapped in a return)
  return (
    <div className="space-y-6">
      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <div className="flex items-center gap-4 mb-8">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h2 className="text-[18px] font-black text-[var(--text-primary)]">Verification Center</h2>
            <p className="text-[11px] text-[var(--text-secondary)] font-bold uppercase tracking-wider">
              Reviewing {approvalData.length} Pending Records
            </p>
          </div>
          <button 
            onClick={fetchApprovals}
            className="ml-auto p-2 bg-indigo-50 text-indigo-600 rounded-lg hover:bg-indigo-100 transition-all border border-indigo-100"
            title="Refresh Data"
          >
            <RefreshCw size={14} className={fetching ? "animate-spin" : ""} />
          </button>
        </div>

        <TableWrap>
          <thead>
            <tr>
              <TH>Intern Details</TH>
              <TH>University / Aspiration</TH>
              <TH>Financials (UTR & Amount)</TH>
              <TH>Artifact / View Proof</TH>
              <TH>History (Grand Total)</TH>
              <TH align="center">Action</TH>
            </tr>
          </thead>
          <tbody>
            {(approvalData || []).map((item, idx) => (
              <tr key={idx} className="border-b border-[var(--border)] hover:bg-slate-50 transition-colors">
                <TD bold>
                  <p className="text-[12px] font-black text-slate-900 leading-tight">{item.studentId}</p>
                  <p className="text-[9px] font-bold text-slate-400 mt-1 uppercase">Stage 1 Pending</p>
                </TD>
                <TD>
                  <p className="text-[11px] font-semibold text-slate-700">{item.university}</p>
                  <p className="text-[10px] font-bold text-indigo-600 mt-0.5">{item.aspiration || "N/A"}</p>
                </TD>
                <TD>
                  <p className="text-[10px] font-mono font-bold text-indigo-600 mb-0.5">{item.utr}</p>
                  <p className="text-[13px] font-black text-emerald-600">₹{item.amount}</p>
                </TD>
                <TD>
                  {item.artifact ? (
                    <div className="flex items-center gap-2">
                       <a 
                        href={`/api/v1/admin/view/${item.artifact}`} 
                        target="_blank"  /* Opens in new tab */
                        rel="noreferrer"
                        className="flex items-center gap-2 text-[10px] font-black text-indigo-600 hover:bg-slate-900 hover:text-white px-3 py-1.5 rounded-xl border border-indigo-100 transition-all w-fit group"
                        title="View Artifact"
                      >
                        <Eye size={13} className="group-hover:scale-110 transition-transform" />
                        <span>VIEW PROOF</span>
                      </a>
                    </div>
                  ) : (
                    <span className="text-[9px] text-slate-400 italic">No Artifact</span>
                  )}
                </TD>
                <TD>
                  <div className="flex flex-col">
                    <span className="text-[14px] font-black text-slate-900 leading-tight">₹{item.grandTotal || item.amount}</span>
                    {(item.previousPaid || 0) > 0 && (
                      <span className="text-[8px] text-indigo-500 font-bold uppercase tracking-tighter mt-0.5">
                        Includes ₹{item.previousPaid} Prev.
                      </span>
                    )}
                  </div>
                </TD>
                <TD align="center">
                  <button 
                    onClick={() => handleApproveAction(item.studentId, item.utr, false)}
                    className="px-4 py-2 bg-slate-900 text-white text-[9px] font-black uppercase tracking-widest rounded-xl hover:bg-indigo-600 shadow-md transition-all active:scale-95"
                  >
                    Confirm Verif.
                  </button>
                </TD>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </div>
    </div>
  );
}; // End with };

  const renderMilestones = () => {
    const list = allStudents.filter(s => s.status !== "Payment Pending");
    const filtered = list.filter(s => 
      search === "" || 
      s.name.toLowerCase().includes(search.toLowerCase()) || 
      (s.id || s.studentId)?.toLowerCase().includes(search.toLowerCase())
    );

    const updateShip = (sid, field, val) => {
      const ship = internships.find(i => i.studentId === sid) || { studentId: sid };
      fetch("/api/v1/internships/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...ship, [field]: val })
      }).then(() => fetchInternships());
    };

    return (
      <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
        <SH icon={Award} title="Internship Milestones" subtitle="Performance, Certification, and Terminal Tracking" />
        
        <div className="relative mb-5">
          <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="text" placeholder="Search interns for milestone updates…" value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-[var(--border)] bg-white text-[12px] font-semibold outline-none focus:border-amber-400" />
        </div>

        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
          <TableWrap>
            <thead>
              <tr>
                <TH>Intern Details</TH>
                <TH>Status</TH>
                <TH>Performance Grade</TH>
                <TH>Certificate</TH>
                <TH>Transcript</TH>
                <TH>Scholarship</TH>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => {
                const sid = s.id || s.studentId;
                const ship = internships.find(i => i.studentId === sid);
                return (
                  <tr key={sid} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                    <TD bold>
                      <p className="text-[12px] leading-tight">{s.name}</p>
                      <p className="text-[9px] text-slate-400 font-mono">{sid}</p>
                    </TD>
                    <TD>{statusBadge(s.status)}</TD>
                    <TD>
                      <select 
                        value={ship?.grade || ""} 
                        onChange={(e) => updateShip(sid, "grade", e.target.value)}
                        className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[10px] font-black uppercase"
                      >
                        <option value="">N/A</option>
                        <option value="Distinction">Distinction</option>
                        <option value="Merit">Merit</option>
                        <option value="Pass">Pass</option>
                        <option value="Unsatisfactory">Unsatisfactory</option>
                      </select>
                    </TD>
                    <TD>
                      <button 
                        onClick={() => updateShip(sid, "certIssued", ship?.certIssued === "YES" ? "NO" : "YES")}
                        className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase border transition-all ${ship?.certIssued === "YES" ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-slate-50 text-slate-400 border-slate-200"}`}
                      >
                        {ship?.certIssued === "YES" ? "Issued" : "Pending"}
                      </button>
                    </TD>
                    <TD>
                      <button 
                        onClick={() => updateShip(sid, "transcriptIssued", ship?.transcriptIssued === "YES" ? "NO" : "YES")}
                        className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase border transition-all ${ship?.transcriptIssued === "YES" ? "bg-indigo-50 text-indigo-700 border-indigo-100" : "bg-slate-50 text-slate-400 border-slate-200"}`}
                      >
                        {ship?.transcriptIssued === "YES" ? "Issued" : "Pending"}
                      </button>
                    </TD>
                    <TD>
                      <button 
                        onClick={() => updateShip(sid, "scholarship", ship?.scholarship === "YES" ? "NO" : "YES")}
                        className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase border transition-all ${ship?.scholarship === "YES" ? "bg-amber-100 text-amber-700 border-amber-200" : "bg-slate-50 text-slate-400 border-slate-200"}`}
                      >
                        {ship?.scholarship === "YES" ? "Enabled" : "N/A"}
                      </button>
                    </TD>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        </div>
      </div>
    );
  };

  const renderPayments = () => {
    const list = allPayments.length > 0 ? allPayments : [];
    const filtered = list.filter((p) => {
      if (payFilter === "All") return true;
      if (payFilter === "Stage 1") return p.status === "Confirmed" && (p.phase === "enrollment" || p.phase === "Stage 1");
      if (payFilter === "No Dues") return p.status === "Confirmed" && (p.phase === "final" || p.phase === "No Dues");
      return p.status === payFilter;
    }).filter((p) =>
      search === "" ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.studentId.toLowerCase().includes(search.toLowerCase()) ||
      p.utr.toLowerCase().includes(search.toLowerCase())
    );

    const totals = {
      total: list.reduce((s, p) => s + p.amount, 0),
      confirmed: list.filter((p) => ["Confirmed", "Stage1", "No Dues"].includes(p.status)).reduce((s, p) => s + p.amount, 0),
      pending: list.filter((p) => p.status === "Initiated").length,
    };

    return (
      <div className="space-y-6">
        {/* Summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: "Total Submitted", value: `₹${(totals.total / 1000).toFixed(1)}k`, sub: `${list.length} transactions` },
          { label: "Confirmed Revenue", value: `₹${(totals.confirmed / 1000).toFixed(1)}k`, sub: "Successfully cleared", color: "#10b981" },
          { label: "Pending Verification", value: totals.pending, sub: "UTRs awaiting check", color: "#f59e0b" },
        ].map((c) => (
          <div key={c.label} className="bg-white border border-[var(--border)] rounded-2xl p-5 shadow-sm">
            <p className="text-[9px] font-black uppercase tracking-widest text-[var(--text-secondary)] mb-2">{c.label}</p>
            <p className="text-2xl font-black" style={{ color: c.color || "var(--text-primary)" }}>{c.value}</p>
            <p className="text-[10px] text-[var(--text-secondary)] font-semibold mt-1 italic">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <SH icon={CreditCard} title="Payment Records" subtitle="Verification & Audit">
          <div className="flex gap-2 flex-wrap">
            {["All", "Stage 1", "No Dues", "Initiated"].map((f) => (
              <button key={f} onClick={() => setPayFilter(f)}
                className="px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all"
                style={{
                  background: payFilter === f ? "var(--text-primary)" : "var(--surface)",
                  color: payFilter === f ? "white" : "var(--text-secondary)",
                  borderColor: payFilter === f ? "var(--text-primary)" : "var(--border)",
                }}>
                {f}
              </button>
            ))}
          </div>
        </SH>

          {/* Search */}
          <div className="relative mb-5">
            <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" placeholder="Search by name, ID or UTR…" value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[12px] font-semibold text-[var(--text-primary)] outline-none focus:border-amber-400 transition-all" />
          </div>

          <TableWrap>
            <thead>
              <tr>
                <TH>Intern ID</TH><TH>Name</TH><TH>University</TH>
                <TH>Phase</TH><TH>UTR</TH><TH align="right">Amount</TH>
                <TH>Date</TH><TH>Status</TH><TH>Action</TH>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.utr} style={{ background: "white" }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "var(--surface)"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "white"}>
                  <TD bold>{p.studentId}</TD>
                  <TD bold>{p.name}</TD>
                  <TD>{p.university}</TD>
                  <TD>{p.phase}</TD>
                  <TD><span style={{ fontFamily: "monospace", fontSize: "10px" }}>{p.utr}</span></TD>
                  <TD align="right" bold>₹{p.amount.toLocaleString()}</TD>
                  <TD>{p.date}</TD>
                  <TD>{statusBadge(p.status)}</TD>
                  <TD>
                    {p.status === "Initiated" ? (
                      <button
                        onClick={() => confirmPayment(p.studentId, p.utr)}
                        style={{
                          background: "#f0fdf4",
                          color: "#166534",
                          border: "1px solid #bbf7d0",
                          fontSize: "9px", fontWeight: 900,
                          textTransform: "uppercase", letterSpacing: "0.08em",
                          padding: "4px 10px", borderRadius: "8px", cursor: "pointer",
                          whiteSpace: "nowrap", transition: "all 0.2s",
                        }}>
                        ✓ Confirm
                      </button>
                    ) : (
                      <span style={{ fontSize: "10px", color: "#10b981", fontWeight: 700 }}>{p.status}</span>
                    )}
                  </TD>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={9} style={{ textAlign: "center", padding: "24px", color: "var(--text-secondary)", fontSize: "12px" }}>No records found.</td></tr>
              )}
            </tbody>
          </TableWrap>
        </div>
      </div>
    );
  };

  // ── SECTION: VERIFICATION OF WORK ──────────────────────────────────────────
  const renderVerificationOfWork = () => {
    const claims = hoursClaims || [];
    
    // Deduce filter options
    const uniqueProjects = Array.from(new Set(claims.map(c => c.projectName || "Unallocated")));
    
    const filteredByProject = claims.filter(c => {
      if (workFilterProject === "All") return true;
      if (workFilterProject === "Unallocated") return !c.projectName || c.projectName === "N/A" || c.projectName === "";
      return c.projectName === workFilterProject;
    });

    const uniqueInterns = Array.from(new Set(filteredByProject.map(c => c.name)));

    const finalFiltered = filteredByProject.filter(c => {
      if (workFilterIntern === "All") return true;
      return c.name === workFilterIntern;
    });

    return (
      <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
          <SH icon={ClipboardList} title="Verification of Work" subtitle="Review and approve daily intern stand-up logs for credit conversion">
            <div className="flex items-center gap-3">
              {/* Project Filter */}
              <div className="flex flex-col">
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1">Project</label>
                <select 
                  value={workFilterProject} 
                  onChange={(e) => { setWorkFilterProject(e.target.value); setWorkFilterIntern("All"); }}
                  className="px-3 py-1.5 bg-[var(--surface)] border border-[var(--border)] text-[10px] font-bold rounded-xl outline-none focus:border-amber-400"
                >
                  <option value="All">All Projects</option>
                  <option value="Unallocated">Unallocated / N/A</option>
                  {uniqueProjects.filter(p => p !== "N/A" && p !== "Unallocated").map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>

              {/* Intern Filter */}
              <div className="flex flex-col">
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1">Intern</label>
                <select 
                  value={workFilterIntern} 
                  onChange={(e) => setWorkFilterIntern(e.target.value)}
                  className="px-3 py-1.5 bg-[var(--surface)] border border-[var(--border)] text-[10px] font-bold rounded-xl outline-none focus:border-amber-400"
                >
                  <option value="All">All Interns</option>
                  {uniqueInterns.map(i => <option key={i} value={i}>{i}</option>)}
                </select>
              </div>

              <button 
                onClick={fetchHoursClaims}
                className="mt-4 px-3 py-1.5 bg-indigo-50 border border-indigo-100 text-[9px] font-black uppercase tracking-widest text-indigo-600 rounded-xl hover:bg-indigo-100 transition-all"
              >
                Refresh
              </button>
            </div>
          </SH>
          
          <TableWrap>
            <thead>
              <tr className="bg-slate-50 border-b border-[var(--border)]">
                <TH>Intern Details</TH>
                <TH>Date of Work</TH>
                <TH>Work Entry / Description</TH>
                <TH align="right">Hours</TH>
                <TH align="center">Action</TH>
              </tr>
            </thead>
            <tbody>
              {finalFiltered.map((hc, idx) => (
                <tr key={idx} className="border-b border-[var(--border)] hover:bg-slate-50 transition-colors">
                  <TD bold>
                    <p className="text-[12px] font-black text-slate-900 leading-tight">{hc.name}</p>
                    <p className="text-[10px] font-bold text-indigo-600 font-mono mt-0.5">{hc.studentId}</p>
                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter mt-1">{hc.projectName || "Unallocated"}</p>
                  </TD>
                  <TD>
                    <span className="text-[11px] font-semibold text-slate-600">
                      {new Date(hc.isoDate).toLocaleDateString("en-IN", { day: '2-digit', month: 'short', year: 'numeric' })}
                    </span>
                  </TD>
                  <TD wrap>
                    <p className="max-w-[400px] text-[11px] leading-relaxed text-slate-700 font-medium whitespace-pre-wrap" title={hc.logEntry}>
                      {hc.logEntry}
                    </p>
                  </TD>
                  <TD align="right">
                    <span className="bg-slate-900 text-white px-2.5 py-1 rounded-lg font-black text-[10px] shadow-sm">{hc.hours}h</span>
                  </TD>
                  <TD align="center">
                    <button onClick={() => handleApproveHours(hc.studentId, hc.isoDate)}
                      className="px-4 py-2 bg-emerald-600 text-white text-[9px] font-black uppercase tracking-widest rounded-xl hover:bg-emerald-700 transition-all shadow-md active:scale-95">
                      Approve Work
                    </button>
                  </TD>
                </tr>
              ))}
              {finalFiltered.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-20 text-center">
                    <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                      <CheckCircle size={24} className="text-slate-200" />
                    </div>
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">No matching work logs</p>
                    <button 
                      onClick={() => { setWorkFilterProject("All"); setWorkFilterIntern("All"); }}
                      className="mt-4 text-[10px] font-bold text-indigo-600 underline"
                    >
                      Clear Filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </TableWrap>
        </div>
      </div>
    );
  };

  // ── SECTION: STUDENTS ─────────────────────────────────────────────────────────
  const renderStudents = () => {
    const list = allStudents;
    const filtered = list.filter((s) => {
      const searchMatch = search === "" ||
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        (s.id || s.studentId)?.toLowerCase().includes(search.toLowerCase()) ||
        s.university.toLowerCase().includes(search.toLowerCase());
      
      const aspirationMatch = filterAspiration === "All" || s.fieldOfAspiration === filterAspiration;
      const streamMatch = filterStream === "All" || s.stream === filterStream;
      
      return searchMatch && aspirationMatch && streamMatch;
    });
    return (
      <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
        {/* Quick stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "Total Interns", value: list.length, color: "#0F172A" },
            { label: "Awaiting Gate 1", value: list.filter((s) => s.status === "Gate 1 Awaited").length, color: "#ef4444" },
            { label: "Allocation Queue", value: list.filter((s) => s.status === "Proj. Alloc. Pending").length, color: "#f59e0b" },
            { label: "Active Cohort", value: list.filter((s) => s.status === "On Track").length, color: "#10b981" },
          ].map((s) => (
            <div key={s.label} className="bg-white border border-[var(--border)] rounded-2xl p-5 shadow-sm">
              <p className="text-[9px] font-black uppercase tracking-widest text-[var(--text-secondary)] mb-1">{s.label}</p>
              <p className="text-2xl font-black" style={{ color: s.color }}>{s.value}</p>
            </div>
          ))}
        </div>

        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
          <SH icon={Users} title="Intern Roster" subtitle="Real-time status tracking: Gate 1/2 · Allocation · Payment">
            <div className="flex items-center gap-3 mt-4">
               <div className="flex flex-col">
                 <label className="text-[8px] font-black uppercase text-slate-400 mb-1">Stream</label>
                 <select value={filterStream} onChange={(e) => setFilterStream(e.target.value)} className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-400">
                    <option value="All">All Streams</option>
                    {Array.from(new Set(list.map(s => s.stream))).filter(Boolean).map(st => <option key={st} value={st}>{st}</option>)}
                 </select>
               </div>
               <div className="flex flex-col">
                 <label className="text-[8px] font-black uppercase text-slate-400 mb-1">Interest</label>
                 <select value={filterAspiration} onChange={(e) => setFilterAspiration(e.target.value)} className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-400">
                    <option value="All">All Interests</option>
                    {Array.from(new Set(list.map(s => s.fieldOfAspiration))).filter(Boolean).map(inf => <option key={inf} value={inf}>{inf}</option>)}
                 </select>
               </div>
            </div>
          </SH>
          <div className="relative mb-5">
            <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" placeholder="Search by name, ID, university…" value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[12px] font-semibold text-[var(--text-primary)] outline-none focus:border-amber-400 transition-all" />
          </div>
          <TableWrap>
            <thead>
              <tr>
                <TH>Intern ID</TH>
                <TH>Full Name</TH>
                <TH>University</TH>
                <TH>Stream</TH>
                <TH>Internship Timeline</TH>
                <TH>Project</TH>
                <TH align="right">Approved Hours</TH>
                <TH>Payment Status</TH>
                <TH>Core Status</TH>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id || s.studentId} className="border-b border-slate-50 hover:bg-[var(--surface)]">
                  <TD bold>{s.id || s.studentId}</TD>
                  <TD bold>
                    <p>{s.name}</p>
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Roll: {s.rollNo || "N/A"}</p>
                  </TD>
                  <TD>{s.university}</TD>
                  <TD>{s.stream}</TD>
                  <TD>
                    {(() => {
                      const ship = internships.find(i => i.studentId === (s.id || s.studentId));
                      return (
                        <div className="flex flex-col gap-1">
                          <p className="text-[9px] font-black uppercase text-slate-400">Pref: {ship?.preferredStart || "NOT SET"}</p>
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase border ${ship?.actualStart ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-amber-50 text-amber-700 border-amber-100"}`}>
                              Start: {ship?.actualStart || "PENDING"}
                            </span>
                            <button 
                              onClick={() => {
                                const d = prompt("Enter Actual Start Date (YYYY-MM-DD):", ship?.actualStart || "");
                                if (d !== null) {
                                  fetch("/api/v1/internships/update", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ studentId: (s.id || s.studentId), actualStart: d })
                                  }).then(() => fetchInternships());
                                }
                              }}
                              className="text-indigo-600 hover:text-indigo-800"
                            >
                              <RefreshCw size={10} />
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </TD>
                  <TD>
                    <p className="text-[10px] font-bold text-indigo-600">{s.projectName || "NOT ALLOCATED"}</p>
                    <p className="text-[9px] font-semibold text-slate-400">{s.role || "N/A"}</p>
                  </TD>
                  <TD align="right" bold>
                     <span className="px-2 py-1 bg-emerald-50 text-emerald-700 rounded-lg">{s.hours || 0}h</span>
                  </TD>
                  <TD>{statusBadge(s.rawStatus === "PENDING_PAYMENT" ? "Initiated" : "No Dues")}</TD>
                  <TD>{statusBadge(s.status)}</TD>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>

        {/* Gate 1 form embed box */}
        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
          <SH icon={ShieldCheck} title="Gate 1 — Official Profile Form" subtitle="Student aptitude & identity verification form" />
          <div className="p-5 rounded-2xl bg-indigo-50 border border-indigo-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <p className="text-[12px] font-black text-indigo-800 mb-1">Google Form (Gate 1)</p>
              <p className="text-[11px] text-indigo-600 font-semibold break-all">
                https://docs.google.com/forms/d/e/1FAIpQLSfUI_D0heR32zVjWFHUl7AossW4WX3H9CBvAcdTi7XVNcibXg/viewform
              </p>
            </div>
            <div className="flex gap-3">
              <a href="https://docs.google.com/forms/d/e/1FAIpQLSfUI_D0heR32zVjWFHUl7AossW4WX3H9CBvAcdTi7XVNcibXg/viewform"
                target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest text-white"
                style={{ background: "#4f46e5" }}>
                <Eye size={12} /> Open Form
              </a>
            </div>
          </div>
          <div className="mt-4 p-4 rounded-2xl bg-amber-50 border border-amber-100">
            <p className="text-[11px] text-amber-800 font-semibold">
              <span className="font-black">Gate 2 — Technical Assessment:</span> Domain-specific test module is currently being built.
              Students who have passed Gate 1 will be notified via email when Gate 2 goes live.
            </p>
          </div>
        </div>
      </div>
    );
  };

  // ── SECTION: UNIVERSITIES ─────────────────────────────────────────────────────
  const renderUniversities = () => (
    <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Partners", value: universities.length, color: "#0F172A" },
          { label: "MoU Signed", value: universities.filter((u) => u.moU === "Signed").length, color: "#10b981" },
          { label: "In Negotiation", value: universities.filter((u) => u.moU !== "Signed").length, color: "#f59e0b" },
          { label: "Total Interns", value: universities.reduce((s, u) => s + u.students, 0), color: "#4f46e5" },
        ].map((s) => (
          <div key={s.label} className="bg-white border border-[var(--border)] rounded-2xl p-5 shadow-sm">
            <p className="text-[9px] font-black uppercase tracking-widest text-[var(--text-secondary)] mb-1">{s.label}</p>
            <p className="text-2xl font-black" style={{ color: s.color }}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <SH icon={Building} title="Partner Universities" subtitle="MoU status, nodal officers, and intern distribution">
            <button onClick={() => navTo("mentors")} className="px-4 py-2 bg-indigo-600 text-white text-[9px] font-black uppercase rounded-xl hover:bg-slate-900 transition-all">
              Register Nodal Officer
            </button>
        </SH>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {universities.map((u) => (
            <div key={u.name} className="p-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:border-amber-300 hover:shadow-sm transition-all">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h4 className="text-[12px] font-black text-[var(--text-primary)]">{u.name}</h4>
                  <p className="text-[10px] text-[var(--text-secondary)] font-semibold">Nodal: {u.nodal}</p>
                </div>
                {statusBadge(u.moU === "Signed" ? "Signed" : "Negotiation")}
              </div>
              <div className="flex items-center gap-4 flex-wrap">
                <span className="text-[10px] font-black text-[var(--text-secondary)]">
                  <span className="text-xl font-black text-[var(--text-primary)]">{u.students}</span> interns
                </span>
                <div className="flex flex-wrap gap-1">
                  {u.domains.map((d) => (
                    <span key={d} style={{
                      fontSize: "9px", fontWeight: 900, textTransform:"uppercase",
                      letterSpacing: "0.06em", padding: "2px 7px", borderRadius: "6px",
                      background: "var(--surface)", border: "1px solid var(--border)",
                      color: "var(--text-secondary)",
                    }}>{d}</span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  // ── SECTION: PROJECTS ─────────────────────────────────────────────────────────
  const renderProjects = () => (
    <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ADD PROJECT FORM */}
        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm h-fit">
          <SH icon={RefreshCw} title="Define Track" subtitle="Map new project benchmarks" />
          <div className="space-y-4">
            <div>
              <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Field of Interest (Domain)</label>
              <select 
                value={newProject.domain} 
                onChange={(e) => setNewProject({...newProject, domain: e.target.value, subDomain: ""})}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400"
              >
                {interestLOV.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            
            <div>
              <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Area of Interest (Sub-Domain)</label>
              <select 
                value={newProject.subDomain} 
                onChange={(e) => setNewProject({...newProject, subDomain: e.target.value})}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400"
              >
                <option value="">Select Area</option>
                {(interestMap[newProject.domain] || []).map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>

            <div>
              <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Project Name</label>
              <input type="text" placeholder="e.g. Fintech Mobile App"
                value={newProject.name} onChange={(e) => setNewProject({...newProject, name: e.target.value})}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
            </div>

            <div>
              <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Description</label>
              <textarea placeholder="Scope of work..."
                value={newProject.description || ""} onChange={(e) => setNewProject({...newProject, description: e.target.value})}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400 h-20 resize-none" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Parent Project</label>
                <input type="text" placeholder="Internal Code"
                  value={newProject.parentProject || ""} onChange={(e) => setNewProject({...newProject, parentProject: e.target.value})}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
              </div>
              <div>
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Project Start Date</label>
                <input type="date"
                  value={newProject.startDate || ""} onChange={(e) => setNewProject({...newProject, startDate: e.target.value})}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Due Date</label>
                <input type="date"
                  value={newProject.dueDate || ""} onChange={(e) => setNewProject({...newProject, dueDate: e.target.value})}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
              </div>
              <div>
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Project Batch Size</label>
                <input type="text" placeholder="e.g. 20 Interns"
                  value={newProject.batchSize || ""} onChange={(e) => setNewProject({...newProject, batchSize: e.target.value})}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
              </div>
            </div>

            <div>
              <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Mentor / Lead</label>
              <select 
                value={newProject.mentor}
                onChange={(e) => setNewProject({...newProject, mentor: e.target.value})}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400"
              >
                <option value="">Select Mentor</option>
                {mentorsList.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
              </select>
            </div>

            <div>
              <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Roles Required</label>
              <textarea placeholder="Comma separated project roles, e.g. Development, Testing, Technical Writer"
                value={newProject.roles || ""} onChange={(e) => setNewProject({...newProject, roles: e.target.value})}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400 h-16 resize-none" />
            </div>

            <div>
              <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Intern Weekly Commitment</label>
              <input type="text" placeholder="e.g. 32 Hours/Week"
                value={newProject.internWeeklyCommitment || ""} onChange={(e) => setNewProject({...newProject, internWeeklyCommitment: e.target.value})}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
            </div>

            <button onClick={handleAddProject}
              className="w-full py-4 bg-[var(--text-primary)] text-white text-[10px] font-black uppercase tracking-widest rounded-2xl hover:bg-slate-800 transition-all shadow-xl active:scale-95">
              Launch Track
            </button>
          </div>
        </div>

        {/* PROJECT LIST */}
        <div className="lg:col-span-2 space-y-6">
          {selectedProject ? (
            <div className="bg-white border border-indigo-200 rounded-3xl p-7 shadow-lg animate-in fade-in slide-in-from-right-4 duration-300 relative group overflow-hidden">
               {/* Detail View Header */}
               <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-50 rounded-bl-full -z-10 group-hover:scale-110 transition-transform" />
               <div className="flex justify-between items-start mb-6">
                  <div>
                    <button onClick={() => { setSelectedProject(null); setEditProject(null); }} className="text-[10px] font-black text-indigo-600 mb-2 hover:underline flex items-center gap-1">
                      <X size={12}/> Back to List
                    </button>
                    <h2 className="text-xl font-black text-slate-900">{editProject ? "Edit Project Benchmarks" : selectedProject.name}</h2>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{selectedProject.domain} · {selectedProject.subDomain}</p>
                  </div>
                  {statusBadge(selectedProject.status)}
               </div>

               {editProject ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Field of Interest</label>
                      <select value={editProject.domain || ""} onChange={(e) => setEditProject({...editProject, domain: e.target.value, subDomain: ""})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400">
                        {interestLOV.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Area of Interest</label>
                      <select value={editProject.subDomain || ""} onChange={(e) => setEditProject({...editProject, subDomain: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400">
                        <option value="">Select Area</option>
                        {(interestMap[editProject.domain] || []).map(a => <option key={a} value={a}>{a}</option>)}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Project Name</label>
                    <input value={editProject.name || ""} onChange={(e) => setEditProject({...editProject, name: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
                  </div>

                  <div>
                    <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Description</label>
                    <textarea value={editProject.description || ""} onChange={(e) => setEditProject({...editProject, description: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400 h-24 resize-none" />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Parent Project</label>
                      <input value={editProject.parentProject || ""} onChange={(e) => setEditProject({...editProject, parentProject: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
                    </div>
                    <div>
                      <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Start Date</label>
                      <input type="date" value={editProject.startDate || ""} onChange={(e) => setEditProject({...editProject, startDate: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
                    </div>
                    <div>
                      <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Due Date</label>
                      <input type="date" value={editProject.dueDate || ""} onChange={(e) => setEditProject({...editProject, dueDate: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Mentor / Lead</label>
                      <select value={editProject.mentor || ""} onChange={(e) => setEditProject({...editProject, mentor: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400">
                        <option value="">Select Mentor</option>
                        {mentorsList.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Batch Size</label>
                      <input value={editProject.batchSize || ""} onChange={(e) => setEditProject({...editProject, batchSize: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
                    </div>
                    <div>
                      <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Intern Weekly Commitment</label>
                      <input value={editProject.internWeeklyCommitment || ""} onChange={(e) => setEditProject({...editProject, internWeeklyCommitment: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400" />
                    </div>
                  </div>

                  <div>
                    <label className="text-[8px] font-black uppercase text-slate-400 mb-1 block">Roles Tagged to Project</label>
                    <textarea value={editProject.roles || ""} onChange={(e) => setEditProject({...editProject, roles: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold outline-none focus:border-indigo-400 h-16 resize-none" />
                  </div>

                  <div className="flex gap-3">
                    <button onClick={handleUpdateProject} disabled={isProjectSaving} className="flex-1 py-3 bg-indigo-600 text-white text-[9px] font-black uppercase tracking-widest rounded-xl hover:bg-slate-900 transition-colors disabled:opacity-50">
                      {isProjectSaving ? "Saving..." : "Save Project Benchmarks"}
                    </button>
                    <button onClick={() => setEditProject(null)} className="px-6 py-3 bg-slate-100 text-slate-600 text-[9px] font-black uppercase tracking-widest rounded-xl hover:bg-slate-200 transition-colors">
                      Cancel
                    </button>
                  </div>
                </div>
               ) : (
               <>
  
               <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-4">
                     <div>
                        <h4 className="text-[9px] font-black uppercase text-indigo-600 mb-1">Scope & Benchmarks</h4>
                        <div className="text-[11px] text-slate-600 font-medium leading-relaxed bg-slate-50 p-4 rounded-2xl border border-slate-100 whitespace-pre-wrap">
                           {selectedProject.description || "Detailed scope documentation pending for this track."}
                        </div>
                     </div>
                     <div className="flex gap-6">
                        <div>
                           <h4 className="text-[9px] font-black uppercase text-slate-400 mb-1">Domain & Area</h4>
                           <p className="text-[11px] font-bold text-slate-900">{selectedProject.domain} / {selectedProject.subDomain}</p>
                        </div>
                        <div>
                           <h4 className="text-[9px] font-black uppercase text-slate-400 mb-1">Parent Project</h4>
                           <p className="text-[11px] font-bold text-slate-900">{selectedProject.parentProject || "NONE"}</p>
                        </div>
                        <div>
                           <h4 className="text-[9px] font-black uppercase text-slate-400 mb-1">Start Date</h4>
                           <p className="text-[11px] font-bold text-slate-900">{selectedProject.startDate || "Not Set"}</p>
                        </div>
                        <div>
                           <h4 className="text-[9px] font-black uppercase text-slate-400 mb-1">Due Date</h4>
                           <p className="text-[11px] font-bold text-slate-900">{selectedProject.dueDate || "Not Set"}</p>
                        </div>
                     </div>
                  </div>
            <div className="space-y-4">
               <div className="p-4 bg-indigo-50 rounded-2xl border border-indigo-100">
                  <h4 className="text-[9px] font-black uppercase text-indigo-800 mb-3">Lead Mentor Profile</h4>
                  <div className="flex items-center gap-3">
                     <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white font-black">
                        {(selectedProject.mentor || "M")[0]}
                     </div>
                     <div>
                        <p className="text-[11px] font-black text-slate-800">{selectedProject.mentor}</p>
                        <p className="text-[9px] font-semibold text-slate-500">Project Architect</p>
                     </div>
                  </div>
               </div>
               
               <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl border border-slate-100 bg-white">
                     <p className="text-[8px] font-black text-slate-400 uppercase mb-1">Intern Weekly Commitment</p>
                     <p className="text-[12px] font-bold text-slate-900">{selectedProject.internWeeklyCommitment || selectedProject.commitment || "Not Set"}</p>
                  </div>
                  <div className="p-4 rounded-2xl border border-slate-100 bg-white">
                     <p className="text-[8px] font-black text-slate-400 uppercase mb-1">Expected Batch Size</p>
                     <p className="text-[12px] font-bold text-slate-900">{selectedProject.batchSize || "15-20 Interns"}</p>
                  </div>
               </div>
               <div className="p-4 rounded-2xl border border-slate-100 bg-white">
                  <p className="text-[8px] font-black text-slate-400 uppercase mb-2">Roles Tagged to Project</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(selectedProject.roles || []).length > 0 ? selectedProject.roles.map(role => (
                      <span key={role} className="px-2 py-1 bg-slate-50 border border-slate-100 rounded-lg text-[8px] font-black uppercase text-slate-600">{role}</span>
                    )) : <span className="text-[10px] font-bold text-slate-400 italic">Roles pending</span>}
                  </div>
               </div>
            </div>
         </div>
         <button onClick={startProjectEdit} className="w-full py-3 bg-slate-900 text-white text-[9px] font-black uppercase tracking-widest rounded-xl hover:bg-indigo-600 transition-colors">
            Edit Performance Track
         </button>
         </>
               )}
      </div>
           ) : (
            <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm overflow-hidden">
              <SH icon={BookOpen} title="Live Project Inventory" subtitle="Current tracks and performance status — Click row for details" />
              <TableWrap>
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <TH>Interest Mapping</TH>
                    <TH>Project Name</TH>
                    <TH>Lead Mentor</TH>
                    <TH align="center">Status</TH>
                  </tr>
                </thead>
                <tbody>
                  {(projectsList).map((p, idx) => (
                    <tr key={idx} 
                      onClick={() => setSelectedProject(p)}
                      className="border-b border-slate-50 hover:bg-indigo-50/50 transition-colors cursor-pointer group"
                    >
                      <TD>
                        <p className="text-[11px] font-black text-slate-900">{p.domain}</p>
                        <p className="text-[9px] font-bold text-indigo-500 uppercase tracking-tight">{p.subDomain || "General"}</p>
                      </TD>
                      <TD bold>
                        <div className="flex items-center gap-2">
                           <p className="leading-tight group-hover:text-indigo-600 transition-colors">{p.name}</p>
                           <ChevronRight size={10} className="text-slate-200 group-hover:text-indigo-400 group-hover:translate-x-1 transition-all" />
                        </div>
                        {p.dueDate && <p className="text-[8px] font-black text-slate-400 uppercase mt-1">Due: {p.dueDate}</p>}
                      </TD>
                      <TD>
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 bg-indigo-100 rounded-full flex items-center justify-center text-[8px] font-black text-indigo-700">
                            {(p.mentor)?.[0]}
                          </div>
                          <span className="text-[10px] font-bold text-slate-600">{p.mentor}</span>
                        </div>
                      </TD>
                      <TD align="center">{statusBadge(p.status || "Active")}</TD>
                    </tr>
                  ))}
                  {projectsList.length === 0 && (
                    <tr>
                      <td colSpan={4} className="p-20 text-center text-slate-400 uppercase font-black tracking-widest text-[10px]">Project registry empty</td>
                    </tr>
                  )}
                </tbody>
              </TableWrap>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // ── SECTION: MENTORS ──────────────────────────────────────────────────────────
  const renderTestimonials = () => {
    const t = labels.testimonials;
    const pendingCount = testimonialFilter === "PENDING" ? testimonialsList.length : null;

    const statusStyle = (status) => ({
      background: status === "APPROVED" ? "#f0fdf4" : status === "REJECTED" ? "#fff1f2" : "#fffbeb",
      color: status === "APPROVED" ? "#166534" : status === "REJECTED" ? "#be123c" : "#92400e",
      border: `1px solid ${status === "APPROVED" ? "#bbf7d0" : status === "REJECTED" ? "#fecdd3" : "#fcd34d"}`,
    });

    const toggleSort = (key) => {
      setTestimonialSort((prev) =>
        prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }
      );
    };

    const sorted = [...testimonialsList].sort((a, b) => {
      const { key, dir } = testimonialSort;
      const mul = dir === "asc" ? 1 : -1;
      if (key === "rating") return (a.rating - b.rating) * mul;
      if (key === "isHero") return ((a.isHero ? 1 : 0) - (b.isHero ? 1 : 0)) * mul;
      if (key === "timestamp") return (new Date(a.timestamp) - new Date(b.timestamp)) * mul;
      const av = (a[key] || "").toString().toLowerCase();
      const bv = (b[key] || "").toString().toLowerCase();
      return av.localeCompare(bv) * mul;
    });

    const SortTH = ({ children, sortKey, align }) => (
      <th
        onClick={() => toggleSort(sortKey)}
        style={{
          textAlign: align || "left", padding: "10px 14px", background: "var(--surface)",
          fontSize: "9px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em",
          color: testimonialSort.key === sortKey ? "var(--text-primary)" : "var(--text-secondary)",
          whiteSpace: "nowrap", borderBottom: "1px solid var(--border)", cursor: "pointer", userSelect: "none",
        }}
      >
        <span className="inline-flex items-center gap-1">
          {children}
          {testimonialSort.key === sortKey ? (
            testimonialSort.dir === "asc" ? <ChevronUp size={11} /> : <ChevronDown size={11} />
          ) : null}
        </span>
      </th>
    );

    const selected = testimonialsList.find((it) => it.id === selectedTestimonialId) || null;
    const draft = selected ? (testimonialDrafts[selected.id] ?? selected.message) : "";
    const isDirty = selected ? draft.trim() !== selected.message.trim() : false;
    const busy = selected ? testimonialActionId === selected.id : false;

    return (
      <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
          <SH icon={MessageSquareQuote} title={t.title} subtitle={t.subtitle}>
            <div className="flex gap-2">
              {t.filters.map((f) => (
                <button
                  key={f}
                  onClick={() => setTestimonialFilter(f)}
                  className="px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all relative"
                  style={{
                    background: testimonialFilter === f ? "var(--text-primary)" : "var(--surface)",
                    color: testimonialFilter === f ? "white" : "var(--text-secondary)",
                    borderColor: testimonialFilter === f ? "var(--text-primary)" : "var(--border)",
                  }}
                >
                  {t.filterLabels[f] || f}
                  {f === "PENDING" && pendingCount > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[8px]">
                      {pendingCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </SH>

          {testimonialsList.length === 0 ? (
            <div className="py-16 text-center">
              <MessageSquareQuote size={32} className="mx-auto mb-3 text-slate-300" />
              <p className="text-[12px] font-bold text-slate-400">{t.emptyState}</p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
                <p className="text-[10px] font-bold text-slate-400">{t.tableHint}</p>
                {selectedTestimonialIds.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black text-slate-500">{selectedTestimonialIds.length} selected</span>
                    <button
                      onClick={bulkApproveTestimonials}
                      disabled={testimonialBulkBusy}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-[9px] font-black uppercase tracking-widest hover:bg-emerald-600 transition-all disabled:opacity-50"
                    >
                      <CheckCircle size={11} /> Approve Selected
                    </button>
                    <button
                      onClick={() => bulkSetHeroTestimonials(true)}
                      disabled={testimonialBulkBusy}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 text-white text-[9px] font-black uppercase tracking-widest hover:bg-amber-500 transition-all disabled:opacity-50"
                    >
                      <Star size={11} /> Mark Hero
                    </button>
                    <button
                      onClick={() => bulkSetHeroTestimonials(false)}
                      disabled={testimonialBulkBusy}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-500 text-[9px] font-black uppercase tracking-widest hover:bg-slate-50 transition-all disabled:opacity-50"
                    >
                      Remove Hero
                    </button>
                    <button
                      onClick={() => setSelectedTestimonialIds([])}
                      className="text-[9px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-600 px-2"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
              <TableWrap>
                <thead>
                  <tr>
                    <th style={{ padding: "10px 14px", background: "var(--surface)", borderBottom: "1px solid var(--border)", width: "36px" }}>
                      <input
                        type="checkbox"
                        checked={sorted.length > 0 && selectedTestimonialIds.length === sorted.length}
                        onChange={(e) => setSelectedTestimonialIds(e.target.checked ? sorted.map((it) => it.id) : [])}
                      />
                    </th>
                    <SortTH sortKey="studentName">{t.columns.student}</SortTH>
                    <SortTH sortKey="university">{t.columns.university}</SortTH>
                    <th style={{ textAlign: "left", padding: "10px 14px", background: "var(--surface)", fontSize: "9px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--text-secondary)", whiteSpace: "nowrap", borderBottom: "1px solid var(--border)" }}>
                      Testimonial
                    </th>
                    <SortTH sortKey="rating" align="center">{t.columns.rating}</SortTH>
                    <SortTH sortKey="isHero" align="center">Hero</SortTH>
                    <SortTH sortKey="status" align="center">{t.columns.status}</SortTH>
                    <SortTH sortKey="timestamp">{t.columns.date}</SortTH>
                    <th style={{ padding: "10px 14px", background: "var(--surface)", borderBottom: "1px solid var(--border)" }}></th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((item) => {
                    const isChecked = selectedTestimonialIds.includes(item.id);
                    const heroBusy = testimonialHeroBusyId === item.id;
                    const rowBusy = testimonialActionId === item.id;
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedTestimonialId(item.id)}
                        className="border-b border-slate-50 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <TD>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setSelectedTestimonialIds((prev) =>
                                e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                              )
                            }
                          />
                        </TD>
                        <TD bold>
                          {item.studentName || item.studentId}
                          <p className="text-[9px] font-mono text-indigo-500 mt-0.5">{item.wasEdited ? "Edited" : ""}</p>
                        </TD>
                        <TD wrap>{item.university || "—"}{item.projectName ? ` · ${item.projectName}` : ""}</TD>
                        <TD wrap>
                          <p className="max-w-[320px] leading-snug">
                            {item.message.length > 160 ? `${item.message.slice(0, 160).trim()}…` : item.message}
                          </p>
                        </TD>
                        <TD align="center">
                          <span className="inline-flex gap-0.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star key={n} size={11} fill={n <= item.rating ? "#f59e0b" : "none"} color={n <= item.rating ? "#f59e0b" : "var(--border)"} />
                            ))}
                          </span>
                        </TD>
                        <TD align="center">
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleHero(item.id, !item.isHero); }}
                            disabled={heroBusy}
                            title={item.isHero ? "Remove from Hero" : "Mark as Hero"}
                            className="p-1.5 rounded-lg hover:bg-amber-50 transition-all disabled:opacity-50"
                          >
                            <Star size={15} fill={item.isHero ? "#f59e0b" : "none"} color={item.isHero ? "#f59e0b" : "var(--border)"} />
                          </button>
                        </TD>
                        <TD align="center">
                          <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg" style={statusStyle(item.status)}>
                            {item.status}
                          </span>
                        </TD>
                        <TD>{item.timestamp}</TD>
                        <TD align="center">
                          {item.status !== "APPROVED" && (
                            <button
                              onClick={(e) => { e.stopPropagation(); reviewTestimonial(item.id, "APPROVED"); }}
                              disabled={rowBusy}
                              title="Quick Approve"
                              className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-500 transition-all disabled:opacity-50"
                            >
                              <CheckCircle size={15} />
                            </button>
                          )}
                        </TD>
                      </tr>
                    );
                  })}
                </tbody>
              </TableWrap>
            </>
          )}
        </div>

        {/* Detail / review modal */}
        {selected && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-xl max-h-[85vh] overflow-hidden flex flex-col border border-slate-200">
              <div className="p-7 border-b border-slate-100 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[15px] font-black text-slate-900">{selected.studentName || selected.studentId}</p>
                  <p className="text-[10.5px] font-bold text-slate-400 mt-0.5">
                    {selected.university || "—"} {selected.projectName ? `· ${selected.projectName}` : ""}
                  </p>
                  <div className="flex gap-0.5 mt-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} size={13} fill={n <= selected.rating ? "#f59e0b" : "none"} color={n <= selected.rating ? "#f59e0b" : "var(--border)"} />
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => toggleHero(selected.id, !selected.isHero)}
                    disabled={testimonialHeroBusyId === selected.id}
                    title={selected.isHero ? "Remove from Hero" : "Mark as Hero"}
                    className="p-2.5 hover:bg-amber-50 rounded-xl transition-all disabled:opacity-50"
                  >
                    <Star size={18} fill={selected.isHero ? "#f59e0b" : "none"} color={selected.isHero ? "#f59e0b" : "var(--border)"} />
                  </button>
                  <button onClick={() => setSelectedTestimonialId(null)} className="p-2.5 hover:bg-slate-100 rounded-xl transition-all">
                    <X size={18} className="text-slate-400" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-7 pt-5 space-y-4">
                <div>
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1 block">
                    {t.editLabel}
                  </label>
                  <textarea
                    rows={6}
                    value={draft}
                    onChange={(e) => setTestimonialDrafts((prev) => ({ ...prev, [selected.id]: e.target.value }))}
                    className="w-full p-3 rounded-xl border border-slate-200 text-[12.5px] font-medium text-[var(--text-primary)] leading-relaxed outline-none focus:border-indigo-400 bg-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg" style={statusStyle(selected.status)}>
                    {selected.status}{selected.wasEdited ? " · Edited" : ""}
                  </span>
                  <span className="text-[9px] font-bold text-slate-400">{selected.timestamp}</span>
                </div>
              </div>

              <div className="p-7 pt-0 flex gap-2">
                {selected.status !== "APPROVED" && (
                  <button
                    onClick={() => reviewTestimonial(selected.id, "APPROVED", isDirty ? draft : undefined)}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-500 text-white text-[10px] font-black uppercase tracking-widest hover:bg-emerald-600 transition-all disabled:opacity-50"
                  >
                    <CheckCircle size={12} /> {busy ? t.savingBtn : (isDirty ? "Save & Approve" : t.approveBtn)}
                  </button>
                )}
                {selected.status !== "REJECTED" && (
                  <button
                    onClick={() => reviewTestimonial(selected.id, "REJECTED")}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white border border-red-200 text-red-500 text-[10px] font-black uppercase tracking-widest hover:bg-red-50 transition-all disabled:opacity-50"
                  >
                    <X size={12} /> {t.rejectBtn}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMentorApplications = () => {
    const t = labels.mentorApplications;
    const newCount = applicationFilter === "NEW" ? applicationsList.length : null;

    const statusStyle = (status) => ({
      background: status === "ONBOARDED" ? "#f0fdf4" : status === "DECLINED" ? "#fff1f2" : status === "CONTACTED" ? "#eff6ff" : "#fffbeb",
      color: status === "ONBOARDED" ? "#166534" : status === "DECLINED" ? "#be123c" : status === "CONTACTED" ? "#1e40af" : "#92400e",
      border: `1px solid ${status === "ONBOARDED" ? "#bbf7d0" : status === "DECLINED" ? "#fecdd3" : status === "CONTACTED" ? "#bfdbfe" : "#fcd34d"}`,
    });

    const selected = applicationsList.find((it) => it.id === selectedApplicationId) || null;
    const busy = selected ? applicationActionId === selected.id : false;

    return (
      <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
          <SH icon={UserPlus} title={t.title} subtitle={t.subtitle}>
            <div className="flex gap-2 flex-wrap">
              {t.filters.map((f) => (
                <button
                  key={f}
                  onClick={() => setApplicationFilter(f)}
                  className="px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all relative"
                  style={{
                    background: applicationFilter === f ? "var(--text-primary)" : "var(--surface)",
                    color: applicationFilter === f ? "white" : "var(--text-secondary)",
                    borderColor: applicationFilter === f ? "var(--text-primary)" : "var(--border)",
                  }}
                >
                  {t.filterLabels[f] || f}
                  {f === "NEW" && newCount > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[8px]">
                      {newCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </SH>

          {applicationsList.length === 0 ? (
            <div className="py-16 text-center">
              <UserPlus size={32} className="mx-auto mb-3 text-slate-300" />
              <p className="text-[12px] font-bold text-slate-400">{t.emptyState}</p>
            </div>
          ) : (
            <>
              <p className="text-[10px] font-bold text-slate-400 mb-3">{t.tableHint}</p>
              <TableWrap>
                <thead>
                  <tr>
                    <TH>{t.columns.name}</TH>
                    <TH>{t.columns.role}</TH>
                    <TH>{t.columns.contact}</TH>
                    <TH align="center">{t.columns.status}</TH>
                    <TH>{t.columns.date}</TH>
                  </tr>
                </thead>
                <tbody>
                  {applicationsList.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedApplicationId(item.id)}
                      className="border-b border-slate-50 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <TD bold>{item.name}</TD>
                      <TD wrap>{item.roleCompany}</TD>
                      <TD wrap>{item.email || item.phone || "—"}</TD>
                      <TD align="center">
                        <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg" style={statusStyle(item.status)}>
                          {item.status}
                        </span>
                      </TD>
                      <TD>{item.timestamp}</TD>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </>
          )}
        </div>

        {/* Detail / review modal */}
        {selected && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-xl max-h-[85vh] overflow-hidden flex flex-col border border-slate-200">
              <div className="p-7 border-b border-slate-100 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[15px] font-black text-slate-900">{selected.name}</p>
                  <p className="text-[10.5px] font-bold text-slate-400 mt-0.5">{selected.roleCompany}</p>
                </div>
                <button onClick={() => setSelectedApplicationId(null)} className="p-2.5 hover:bg-slate-100 rounded-xl transition-all">
                  <X size={18} className="text-slate-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-7 pt-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11.5px]">
                  <p><span className="font-black text-slate-400 uppercase text-[9px] tracking-widest block mb-0.5">Email</span>{selected.email || "—"}</p>
                  <p><span className="font-black text-slate-400 uppercase text-[9px] tracking-widest block mb-0.5">Phone</span>{selected.phone || "—"}</p>
                  <p className="sm:col-span-2"><span className="font-black text-slate-400 uppercase text-[9px] tracking-widest block mb-0.5">LinkedIn</span>{selected.linkedin || "—"}</p>
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1 block">Message</label>
                  <p className="w-full p-3 rounded-xl border border-slate-200 text-[12.5px] font-medium text-[var(--text-primary)] leading-relaxed bg-slate-50 whitespace-pre-wrap">
                    {selected.message}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg" style={statusStyle(selected.status)}>
                    {selected.status}
                  </span>
                  <span className="text-[9px] font-bold text-slate-400">{selected.timestamp}</span>
                </div>
                {selected.reviewedBy && (
                  <p className="text-[9px] font-bold text-slate-400">Last actioned by {selected.reviewedBy} · {selected.reviewedAt}</p>
                )}
              </div>

              <div className="p-7 pt-0 flex gap-2 flex-wrap">
                {selected.status !== "CONTACTED" && (
                  <button
                    onClick={() => reviewApplication(selected.id, "CONTACTED")}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-blue-500 text-white text-[10px] font-black uppercase tracking-widest hover:bg-blue-600 transition-all disabled:opacity-50"
                  >
                    Mark Contacted
                  </button>
                )}
                {selected.status !== "ONBOARDED" && (
                  <button
                    onClick={() => reviewApplication(selected.id, "ONBOARDED")}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-500 text-white text-[10px] font-black uppercase tracking-widest hover:bg-emerald-600 transition-all disabled:opacity-50"
                  >
                    <CheckCircle size={12} /> Onboard
                  </button>
                )}
                {selected.status !== "DECLINED" && (
                  <button
                    onClick={() => reviewApplication(selected.id, "DECLINED")}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white border border-red-200 text-red-500 text-[10px] font-black uppercase tracking-widest hover:bg-red-50 transition-all disabled:opacity-50"
                  >
                    <X size={12} /> Decline
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderInstitutionInquiries = () => {
    const t = labels.institutionInquiries;
    const newCount = inquiryFilter === "NEW" ? inquiriesList.length : null;

    const statusStyle = (status) => ({
      background: status === "PARTNERED" ? "#f0fdf4" : status === "DECLINED" ? "#fff1f2" : status === "IN_DISCUSSION" ? "#faf5ff" : status === "CONTACTED" ? "#eff6ff" : "#fffbeb",
      color: status === "PARTNERED" ? "#166534" : status === "DECLINED" ? "#be123c" : status === "IN_DISCUSSION" ? "#6b21a8" : status === "CONTACTED" ? "#1e40af" : "#92400e",
      border: `1px solid ${status === "PARTNERED" ? "#bbf7d0" : status === "DECLINED" ? "#fecdd3" : status === "IN_DISCUSSION" ? "#e9d5ff" : status === "CONTACTED" ? "#bfdbfe" : "#fcd34d"}`,
    });

    const selected = inquiriesList.find((it) => it.id === selectedInquiryId) || null;
    const busy = selected ? inquiryActionId === selected.id : false;

    return (
      <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
          <SH icon={Building} title={t.title} subtitle={t.subtitle}>
            <div className="flex gap-2 flex-wrap">
              {t.filters.map((f) => (
                <button
                  key={f}
                  onClick={() => setInquiryFilter(f)}
                  className="px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all relative"
                  style={{
                    background: inquiryFilter === f ? "var(--text-primary)" : "var(--surface)",
                    color: inquiryFilter === f ? "white" : "var(--text-secondary)",
                    borderColor: inquiryFilter === f ? "var(--text-primary)" : "var(--border)",
                  }}
                >
                  {t.filterLabels[f] || f}
                  {f === "NEW" && newCount > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[8px]">
                      {newCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </SH>

          {inquiriesList.length === 0 ? (
            <div className="py-16 text-center">
              <Building size={32} className="mx-auto mb-3 text-slate-300" />
              <p className="text-[12px] font-bold text-slate-400">{t.emptyState}</p>
            </div>
          ) : (
            <>
              <p className="text-[10px] font-bold text-slate-400 mb-3">{t.tableHint}</p>
              <TableWrap>
                <thead>
                  <tr>
                    <TH>{t.columns.name}</TH>
                    <TH>{t.columns.role}</TH>
                    <TH>{t.columns.contact}</TH>
                    <TH align="center">{t.columns.status}</TH>
                    <TH>{t.columns.date}</TH>
                  </tr>
                </thead>
                <tbody>
                  {inquiriesList.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedInquiryId(item.id)}
                      className="border-b border-slate-50 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <TD bold>{item.institutionName}</TD>
                      <TD wrap>{item.contactPerson}</TD>
                      <TD wrap>{item.email || item.phone || "—"}</TD>
                      <TD align="center">
                        <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg" style={statusStyle(item.status)}>
                          {item.status}
                        </span>
                      </TD>
                      <TD>{item.timestamp}</TD>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </>
          )}
        </div>

        {/* Detail / review modal */}
        {selected && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-xl max-h-[85vh] overflow-hidden flex flex-col border border-slate-200">
              <div className="p-7 border-b border-slate-100 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[15px] font-black text-slate-900">{selected.institutionName}</p>
                  <p className="text-[10.5px] font-bold text-slate-400 mt-0.5">{selected.contactPerson} · {selected.designation || "—"}</p>
                </div>
                <button onClick={() => setSelectedInquiryId(null)} className="p-2.5 hover:bg-slate-100 rounded-xl transition-all">
                  <X size={18} className="text-slate-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-7 pt-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11.5px]">
                  <p><span className="font-black text-slate-400 uppercase text-[9px] tracking-widest block mb-0.5">Email</span>{selected.email || "—"}</p>
                  <p><span className="font-black text-slate-400 uppercase text-[9px] tracking-widest block mb-0.5">Phone</span>{selected.phone || "—"}</p>
                  <p className="sm:col-span-2"><span className="font-black text-slate-400 uppercase text-[9px] tracking-widest block mb-0.5">Estimated Student Cohort</span>{selected.studentCount || "—"}</p>
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1 block">Requirements / Timeline Notes</label>
                  <p className="w-full p-3 rounded-xl border border-slate-200 text-[12.5px] font-medium text-[var(--text-primary)] leading-relaxed bg-slate-50 whitespace-pre-wrap">
                    {selected.message || "—"}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg" style={statusStyle(selected.status)}>
                    {selected.status}
                  </span>
                  <span className="text-[9px] font-bold text-slate-400">{selected.timestamp}</span>
                </div>
                {selected.reviewedBy && (
                  <p className="text-[9px] font-bold text-slate-400">Last actioned by {selected.reviewedBy} · {selected.reviewedAt}</p>
                )}
              </div>

              <div className="p-7 pt-0 flex gap-2 flex-wrap">
                {selected.status !== "CONTACTED" && (
                  <button
                    onClick={() => reviewInquiry(selected.id, "CONTACTED")}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-blue-500 text-white text-[10px] font-black uppercase tracking-widest hover:bg-blue-600 transition-all disabled:opacity-50"
                  >
                    Mark Contacted
                  </button>
                )}
                {selected.status !== "IN_DISCUSSION" && (
                  <button
                    onClick={() => reviewInquiry(selected.id, "IN_DISCUSSION")}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-purple-500 text-white text-[10px] font-black uppercase tracking-widest hover:bg-purple-600 transition-all disabled:opacity-50"
                  >
                    In Discussion
                  </button>
                )}
                {selected.status !== "PARTNERED" && (
                  <button
                    onClick={() => reviewInquiry(selected.id, "PARTNERED")}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-500 text-white text-[10px] font-black uppercase tracking-widest hover:bg-emerald-600 transition-all disabled:opacity-50"
                  >
                    <CheckCircle size={12} /> Partnered
                  </button>
                )}
                {selected.status !== "DECLINED" && (
                  <button
                    onClick={() => reviewInquiry(selected.id, "DECLINED")}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white border border-red-200 text-red-500 text-[10px] font-black uppercase tracking-widest hover:bg-red-50 transition-all disabled:opacity-50"
                  >
                    <X size={12} /> Decline
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMentors = () => {
    const filteredMentors = mentorsList.filter(m => {
      if (mentorFilter === "All") return true;
      if (mentorFilter === "Nodal Officer") return isNodalRole(m.role);
      if (mentorFilter === "Expert Mentor") return !isNodalRole(m.role) && (m.role || "").toLowerCase().includes("mentor");
      return (m.role || "").trim().toLowerCase() === mentorFilter.toLowerCase();
    });

    return (
    <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <SH icon={Star} title="Expert Mentors & Nodal Officers" subtitle="Industry practitioners and University representatives">
           <div className="flex gap-2">
             {["Expert Mentor", "Nodal Officer", "All"].map(f => (
               <button key={f} onClick={() => setMentorFilter(f)}
                 className="px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all"
                 style={{
                   background: mentorFilter === f ? "var(--text-primary)" : "var(--surface)",
                   color: mentorFilter === f ? "white" : "var(--text-secondary)",
                   borderColor: mentorFilter === f ? "var(--text-primary)" : "var(--border)",
                 }}>
                 {f}
               </button>
             ))}
           </div>
        </SH>

        {/* Add Mentor Form */}
        <div className="mb-8 p-6 bg-white border border-indigo-100 rounded-3xl shadow-sm">
          <h4 className="text-[10px] font-black uppercase text-indigo-600 mb-4 flex items-center gap-2">
            <RefreshCw size={12}/> Profile Registration Center
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
            <div className="space-y-2">
              <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Official Name</label>
              <input type="text" value={newMentor.name} onChange={e=>setNewMentor({...newMentor, name:e.target.value})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400" placeholder="e.g. Dr. Sameer Phanse" />
            </div>
            <div className="space-y-2">
              <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Email ID</label>
              <input type="email" value={newMentor.email} onChange={e=>setNewMentor({...newMentor, email:e.target.value})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400" placeholder="mentor@domain.com" />
            </div>
            <div className="space-y-2">
              <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Mobile No</label>
              <input type="text" value={newMentor.mobile} onChange={e=>setNewMentor({...newMentor, mobile:e.target.value})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400" placeholder="+91 XXXX" />
            </div>
            <div className="space-y-2">
              <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Designated Role</label>
              <select value={newMentor.role} onChange={e => {
                const selectedRole = e.target.value;
                               // Use functional updater so `prev` is always the committed state,
                // not the stale closure value — this is what caused the role display
                // to appear frozen when switching between Nodal Officer ↔ Mentor.
                setNewMentor(prev => ({
                  ...prev,
                  role: selectedRole,
                  // Switching TO Nodal Officer → seed "Education" if blank
                  // Switching AWAY from Nodal Officer → clear back to free-text ""
                  // Switching between two non-nodal roles → keep whatever was typed
                  industryKnowledge: isNodalRole(selectedRole)
                    ? (prev.industryKnowledge || "Education")
                    : isNodalRole(prev.role)
                      ? ""
                      : prev.industryKnowledge,
                  // Clear domain/subDomain selections when switching TO Nodal Officer
                  // so stale mentor-domain values don't get saved for a campus rep
                  domain:     isNodalRole(selectedRole) ? "" : prev.domain,
                  subDomain:  isNodalRole(selectedRole) ? "" : prev.subDomain,
                  // Clear university when switching TO a non-nodal role
                  university: isNodalRole(selectedRole) ? prev.university : "",
                }));
              }} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400 bg-white">
                {mentorRolesLOV.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>

            {/* ── Role-conditional: Domain & Area of Expertise — hidden for Nodal Officers ── */}
            {!isNodalRole(newMentor.role) && (
              <>
                <div className="space-y-2">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Field of Interest (Domain)</label>
                  <select value={newMentor.domain} onChange={e=>setNewMentor({...newMentor, domain:e.target.value, subDomain: ""})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400 bg-white">
                    {interestLOV.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Area of Expertise</label>
                  <select value={newMentor.subDomain} onChange={e=>setNewMentor({...newMentor, subDomain:e.target.value})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400 bg-white">
                    <option value="">Select Area</option>
                    {(interestMap[newMentor.domain] || []).map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
              </>
            )}

            {/* ── University — required for Nodal Officers, optional for others ── */}
            {isNodalRole(newMentor.role) ? (
              <div className="space-y-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">
                  University Partnership <span className="text-red-500">*</span>
                </label>
                <select value={newMentor.university} onChange={e=>setNewMentor({...newMentor, university:e.target.value})} className="w-full p-3 rounded-xl border border-indigo-300 text-[12px] font-semibold outline-none focus:border-indigo-500 bg-indigo-50">
                  <option value="">— Select University —</option>
                  {universityLOV.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">University (Optional)</label>
                <select value={newMentor.university} onChange={e=>setNewMentor({...newMentor, university:e.target.value})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400 bg-white">
                  <option value="">— Not Applicable —</option>
                  {universityLOV.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            )}

            {/* ── Experience — optional label for Nodal Officers ── */}
            <div className="space-y-2">
              <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">
                Total Experience (Yrs){isNodalRole(newMentor.role) && <span className="text-slate-300 font-normal normal-case tracking-normal ml-1">— optional</span>}
              </label>
              <input type="text" value={newMentor.experience} onChange={e=>setNewMentor({...newMentor, experience:e.target.value})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400" placeholder={isNodalRole(newMentor.role) ? "e.g. 5+ (optional)" : "e.g. 10+"} />
            </div>

            {/* ── Industry Knowledge — defaults to "Education" for Nodal Officers ── */}
            <div className="space-y-2">
              <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Industry Knowledge</label>
              {isNodalRole(newMentor.role) ? (
                <select value={newMentor.industryKnowledge || "Education"} onChange={e=>setNewMentor({...newMentor, industryKnowledge:e.target.value})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400 bg-white">
                  {["Education", "Academic Administration", "Student Affairs", "Research", "Industry-Academia", "Other"].map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : (
                <input type="text" value={newMentor.industryKnowledge} onChange={e=>setNewMentor({...newMentor, industryKnowledge:e.target.value})} className="w-full p-3 rounded-xl border border-slate-200 text-[12px] font-semibold outline-none focus:border-indigo-400" placeholder="Brief tags..." />
              )}
            </div>

            <div className="md:col-span-3 flex items-center justify-between">
               <p className="text-[8px] text-slate-400 font-bold uppercase mt-2 italic flex items-center gap-1">
                 <CheckCircle size={10} className="text-emerald-500" /> Picture naming convention: &lt;Firstname&gt;||P will be applied automatically.
               </p>
                <div className="flex items-center gap-2">
                  <input 
                    type="file" 
                    id="mentor-pic" 
                    className="hidden" 
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setNewMentor({...newMentor, picture: file.name});
                    }}
                  />
                  <button 
                    onClick={() => document.getElementById('mentor-pic').click()}
                    className="px-3 py-2 bg-slate-100 text-slate-600 rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-slate-200 transition-colors"
                  >
                    <Upload size={12}/> {newMentor.picture ? "Re-upload" : "Upload Picture"}
                  </button>
                  {newMentor.picture && <span className="text-[8px] text-emerald-600 font-black">✓ {newMentor.picture}</span>}
                </div>
             </div>
             <button onClick={handleAddMentor} className="w-full py-4 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest rounded-2xl shadow-xl hover:bg-indigo-600 transition-all active:scale-95">
               Authorize Profile
             </button>
           </div>
         </div>

         <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
           {filteredMentors.map((m) => {
             const isNodal = isNodalRole(m.role);
             return (
             <div key={m.email} className={`p-6 rounded-3xl border bg-white hover:shadow-lg transition-all group relative overflow-hidden ${isNodal ? "border-emerald-100 hover:border-emerald-300" : "border-slate-100 hover:border-indigo-200"}`}>
               <div className="absolute top-0 right-0 p-3">
                  {statusBadge(m.role || "Mentor")}
               </div>
               <div className="flex items-center gap-4 mb-6">
                 <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center text-xl font-black group-hover:scale-110 transition-transform ${isNodal ? "bg-emerald-50 border-emerald-100 text-emerald-700" : "bg-indigo-50 border-indigo-100 text-indigo-600"}`}>
                   {m.name[0]}
                 </div>
                 <div>
                   <h4 className="text-[14px] font-black text-slate-900">{m.name}</h4>
                   <p className={`text-[10px] font-black uppercase tracking-tight ${isNodal ? "text-emerald-600" : "text-indigo-600"}`}>
                     {isNodal ? "Nodal Officer" : (m.role === "Expert Mentor" ? "Expert Mentor" : m.role)}
                   </p>
                 </div>
               </div>

               <div className="space-y-3">
                 {isNodal ? (
                   // ── Nodal Officer card layout ──────────────────────────────
                   <>
                     <div className="flex justify-between items-start text-[11px] font-bold">
                       <span className="text-slate-400 uppercase tracking-tighter shrink-0">University</span>
                       <span className="text-emerald-700 font-black text-right leading-tight ml-2">{m.university || "Not Assigned"}</span>
                     </div>
                     <div className="flex justify-between items-center text-[11px] font-bold">
                       <span className="text-slate-400 uppercase tracking-tighter">Industry</span>
                       <span className="text-slate-900">{m.industryKnowledge || "Education"}</span>
                     </div>
                     {m.experience && (
                       <div className="flex justify-between items-center text-[11px] font-bold">
                         <span className="text-slate-400 uppercase tracking-tighter">Experience</span>
                         <span className="text-slate-900">{m.experience} Yrs</span>
                       </div>
                     )}
                     <div className="flex justify-between items-center text-[11px] font-bold pt-3 border-t border-slate-50">
                       <span className="text-emerald-600 uppercase tracking-widest text-[9px]">Contact</span>
                       <span className="bg-emerald-50 px-2 py-0.5 rounded-lg text-emerald-700 text-[10px] truncate max-w-[140px]">{m.email || "N/A"}</span>
                     </div>
                   </>
                 ) : (
                   // ── Mentor / Expert Mentor card layout ────────────────────
                   <>
                     <div className="flex justify-between items-center text-[11px] font-bold">
                       <span className="text-slate-400 uppercase tracking-tighter">Domain</span>
                       <span className="text-slate-900">{m.domain || "General"}</span>
                     </div>
                     <div className="flex justify-between items-center text-[11px] font-bold">
                       <span className="text-slate-400 uppercase tracking-tighter">Expertise</span>
                       <span className="text-slate-900">{m.subDomain || "N/A"}</span>
                     </div>
                     <div className="flex justify-between items-center text-[11px] font-bold">
                       <span className="text-slate-400 uppercase tracking-tighter">Experience</span>
                       <span className="text-slate-900">{m.experience || "N/A"} Yrs</span>
                     </div>
                     {m.university && (
                       <div className="flex justify-between items-center text-[11px] font-bold">
                         <span className="text-slate-400 uppercase tracking-tighter">University</span>
                         <span className="text-indigo-600 font-black text-right leading-tight ml-2 truncate max-w-[140px]">{m.university}</span>
                       </div>
                     )}
                     <div className="flex justify-between items-center text-[11px] font-bold pt-3 border-t border-slate-50">
                       <span className="text-indigo-600 uppercase tracking-widest text-[9px]">Interns Managed</span>
                       <span className="bg-indigo-50 px-2 py-0.5 rounded-lg text-indigo-700">{m.studentsAssigned || m.students || 0}</span>
                     </div>
                   </>
                 )}
               </div>
             </div>
           )})}
           {filteredMentors.length === 0 && <p className="p-10 text-slate-400 italic text-[10px] uppercase font-black">No {mentorFilter}s registered</p>}
         </div>
       </div>
     </div>
     );
   };

   // ── SECTION: ALERTS ───────────────────────────────────────────────────────────
   const renderAlerts = () => {
     const list = alertData.length > 0 ? alertData : [];
     
     const filteredList = list.filter(a => 
       (alertUniversityFilter === "All" || a.university === alertUniversityFilter) &&
       (alertStreamFilter === "All" || a.stream === alertStreamFilter) &&
       (alertInterestFilter === "All" || a.aspiration === alertInterestFilter) &&
       (alertTypeFilter === "All" || 
         (alertTypeFilter === "Inactive" && a.streak >= 2) ||
         (alertTypeFilter === "Strategic" && a.isStrategic) ||
         (alertTypeFilter === "Transcript" && a.isTranscriptDue) ||
         (alertTypeFilter === "Ending" && a.isInternshipDue) ||
         (alertTypeFilter === "Deficit" && a.isHoursDeficit)
       )
     );

     const uniqueStreams = Array.from(new Set(list.map(a => a.stream))).filter(Boolean);
     const uniqueInterests = Array.from(new Set(list.map(a => a.aspiration))).filter(Boolean);

     const toggleSelectAll = () => {
       if (selectedAlerts.length === filteredList.length) {
         setSelectedAlerts([]);
       } else {
         setSelectedAlerts(filteredList.map(a => a.studentId));
       }
     };

     const toggleSelect = (id) => {
       setSelectedAlerts(prev => 
         prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
       );
     };

     const handleBatchNotify = () => {
        if (selectedAlerts.length === 0) return alert("Select at least one intern to notify.");
        
        // Group by university
        const selectedData = list.filter(a => selectedAlerts.includes(a.studentId));
        const byUni = {};
        selectedData.forEach(a => {
           if (!byUni[a.university]) byUni[a.university] = [];
           byUni[a.university].push(a);
        });

        // Generate report per university
        Object.entries(byUni).forEach(([uni, interns]) => {
           const nodal = mentorsList.find(m => (m.role === "Nodal" || m.role === "Nodal Officer") && (m.university === uni || m.email?.includes(uni.toLowerCase())));
           
           let report = `RE: Admin Attention Required - ${uni}\n`;
           report += `------------------------------------\n`;
           interns.forEach(i => {
              const customMsg = alertMessages[i.studentId] ? ` - Note: ${alertMessages[i.studentId]}` : "";
              let status = i.streak > 0 ? `${i.streak} Days Silent` : "Active/New";
              if (i.isInternshipDue) status = `ENDING SOON (${i.endDate})`;
              if (i.isHoursDeficit) status = `HOURS DEFICIT (${i.approvedHours}h)`;
              if (i.isStrategic) status = `HIGH PERFORMER`;
              
              report += `• ${i.name} (${i.rollNo || i.studentId}): ${status}${customMsg} [Stream: ${i.stream}, Interest: ${i.aspiration}, Batch: ${i.batch}]\n`;
           });
           report += `------------------------------------\n`;
           report += `Action Recommended: Please review these specific cases and discuss progress, extensions, or certification requirements.`;
           
           // Send persistent notification to nodal officer via API
           fetch("/api/v1/notifications/send", {
             method: "POST",
             headers: { "Content-Type": "application/json" },
             body: JSON.stringify({
               target: uni,
               message: report,
               type: "Admin Report",
               sender: "Core Admin Team"
             })
           }).catch(err => console.error("Notification sync failed:", err));

           alert(`Notification generated for Nodal Officer: ${nodal ? nodal.name : "Nodal at " + uni}\n\n${report}`);
        });

        // Logic to update backend could be added here
        setSelectedAlerts([]);
     };

     return (
    <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <SH icon={AlertTriangle} title="Absence Monitoring & Strategic Identification" subtitle="Inactivity Status: Filter by University, Stream or Interest Domain">
           <div className="flex items-center gap-3 flex-wrap">
              <div className="flex flex-col">
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1">University</label>
                <select 
                  value={alertUniversityFilter} 
                  onChange={(e) => setAlertUniversityFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-400"
                >
                  <option value="All">All Universities</option>
                  {universityLOV.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>

              <div className="flex flex-col">
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1">Academic Stream</label>
                <select 
                  value={alertStreamFilter} 
                  onChange={(e) => setAlertStreamFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-400"
                >
                  <option value="All">All Streams</option>
                  {uniqueStreams.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div className="flex flex-col">
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1">Aspiration</label>
                <select 
                  value={alertInterestFilter} 
                  onChange={(e) => setAlertInterestFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-400"
                >
                  <option value="All">All Interests</option>
                  {uniqueInterests.map(i => <option key={i} value={i}>{i}</option>)}
                </select>
              </div>

              <div className="flex flex-col">
                <label className="text-[8px] font-black uppercase text-slate-400 mb-1">Alert Category</label>
                <select 
                  value={alertTypeFilter} 
                  onChange={(e) => setAlertTypeFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-400"
                >
                  <option value="All">All Categories</option>
                  <option value="Inactive">Inactivity Alerts</option>
                  <option value="Strategic">Strategic Ident. (Top Perf.)</option>
                  <option value="Transcript">Transcript Due</option>
                  <option value="Ending">Internship Ending (2 Wks)</option>
                  <option value="Deficit">Hours Deficit (320h Target)</option>
                </select>
              </div>

              <button 
                onClick={handleBatchNotify}
                disabled={selectedAlerts.length === 0}
                className="mt-4 px-6 py-2 bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest border border-indigo-200 rounded-xl hover:bg-slate-900 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Notify Nodal Officer ({selectedAlerts.length})
              </button>
           </div>
        </SH>
        <TableWrap>
          <thead>
            <tr>
              <TH>
                 <input 
                   type="checkbox" 
                   checked={selectedAlerts.length === filteredList.length && filteredList.length > 0} 
                   onChange={toggleSelectAll}
                   className="w-3.5 h-3.5 accent-indigo-600"
                 />
              </TH>
              <TH>Intern</TH>
              <TH>Academic Meta</TH>
              <TH>Domain</TH>
              <TH>Status & Batch</TH>
              <TH>Last Active</TH>
              <TH>Engagement Msg</TH>
            </tr>
          </thead>
          <tbody>
            {filteredList.map((a) => (
              <tr key={a.studentId} className="border-b border-slate-50">
                <td className="px-4 py-3">
                   <input 
                     type="checkbox" 
                     checked={selectedAlerts.includes(a.studentId)} 
                     onChange={() => toggleSelect(a.studentId)}
                     className="w-3.5 h-3.5 accent-indigo-600"
                   />
                </td>
                <TD bold>
                  <p className="text-[12px] font-black text-slate-900">{a.name}</p>
                  <p className="text-[9px] font-bold text-slate-500 uppercase tracking-tighter mt-1">Roll: {a.rollNo || "N/A"}</p>
                  <p className="text-[8px] font-black text-indigo-500 font-mono">{a.studentId}</p>
                </TD>
                <TD>
                  <p className="text-[11px] font-bold text-slate-700">{a.university}</p>
                  <p className="text-[10px] text-slate-400 font-semibold">{a.stream}</p>
                </TD>
                <TD>
                   <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md text-[9px] font-black uppercase">
                     {a.aspiration}
                   </span>
                </TD>
                <TD>
                   <div className="flex flex-col gap-1">
                     {a.isInactivityAlert && a.streak >= 2 && (
                       <span className="px-2 py-1 bg-red-50 text-red-600 rounded-lg font-black text-[9px] uppercase tracking-tighter w-fit">
                         {a.streak} Days Silent (Project Assigned)
                       </span>
                     )}
                     {a.isGateOverdue && (
                       <span className="px-2 py-1 bg-rose-50 text-rose-600 rounded-lg font-black text-[9px] uppercase tracking-tighter w-fit border border-rose-100">
                         Gate 1/2 Overdue ({a.daysSinceJoin}d since joining)
                       </span>
                     )}
                     {a.isStrategic && (
                       <span className="px-2 py-1 bg-emerald-50 text-emerald-600 rounded-lg font-black text-[9px] uppercase tracking-tighter w-fit border border-emerald-100">
                         High Performer
                       </span>
                     )}
                     {a.isTranscriptDue && (
                       <span className="px-2 py-1 bg-amber-50 text-amber-600 rounded-lg font-black text-[9px] uppercase tracking-tighter w-fit border border-amber-100">
                         Transcript Due
                       </span>
                     )}
                     {a.isInternshipDue && (
                       <span className="px-2 py-1 bg-indigo-50 text-indigo-600 rounded-lg font-black text-[9px] uppercase tracking-tighter w-fit border border-indigo-100">
                         Internship Ending: {a.endDate}
                       </span>
                     )}
                     {a.isHoursDeficit && (
                       <span className="px-2 py-1 bg-red-50 text-red-600 rounded-lg font-black text-[9px] uppercase tracking-tighter w-fit border border-red-100 italic">
                         Hours Deficit: {a.approvedHours}h / 320h
                       </span>
                     )}
                     <span className="text-[9px] font-black uppercase text-slate-400 tracking-widest pl-1">Batch: {a.batch || "2026-27"}</span>
                   </div>
                </TD>
                <TD>{a.lastLog}</TD>
                <TD>
                   <input 
                     type="text" 
                     placeholder="Strategic note..." 
                     value={alertMessages[a.studentId] || ""}
                     onChange={(e) => setAlertMessages({...alertMessages, [a.studentId]: e.target.value})}
                     className="p-2 border border-slate-200 rounded-lg text-[10px] w-full outline-none focus:border-indigo-300"
                   />
                </TD>
              </tr>
            ))}
            {filteredList.length === 0 && (
               <tr><td colSpan={7} className="p-20 text-center text-slate-400 font-black uppercase text-[10px]">No critical inactivity alerts found</td></tr>
            )}
          </tbody>
        </TableWrap>
      </div>
    </div>
  );
  };

  // ── SECTION: PROJECT ALLOCATION ──────────────────────────────────────────
  const renderAllocation = () => {
    
    if (allocationPool === null || (fetching && allocationPool.length === 0)) {
      return (
        <div className="flex flex-col items-center justify-center p-20 bg-white rounded-3xl border border-dashed border-[var(--border)]">
          <RefreshCw className="animate-spin text-amber-600 mb-4" size={32} />
          <p className="text-[11px] font-black uppercase tracking-widest text-[var(--text-secondary)]">
            Fetching Allocation Pool...
          </p>
        </div>
      );
    }

    const handlePoolInput = (studentId, field, val) => {
      setProjectInputs(prev => ({
        ...prev,
        [studentId]: { ...(prev[studentId] || {}), [field]: val }
      }));
    };

    const filt = allocationPool.filter(s => {
      const matchSearch = search === "" || s.studentId.toLowerCase().includes(search.toLowerCase()) || s.name.toLowerCase().includes(search.toLowerCase());
      const matchAspiration = filterAspiration === "All" || s.aspiration === filterAspiration;
      
      let matchG2 = true;
      const score = parseFloat(s.gate2Score);
      if (filterGate2Range === "90+") matchG2 = score >= 90;
      else if (filterGate2Range === "75-90") matchG2 = score >= 75 && score < 90;
      else if (filterGate2Range === "below-75") matchG2 = score < 75;

      return matchSearch && matchAspiration && matchG2;
    });

    const roleOptions = Array.from(new Set(projectsList.flatMap(p => p.roles || []))).filter(Boolean);
    const projectResources = (projectName) => allStudents
      .filter(st => (st.projectName || "").toString().trim() === (projectName || "").toString().trim())
      .map(st => ({ name: st.name, studentId: st.id, role: st.role || "Role pending", university: st.university }));

    const scoreRows = (scores) => Object.entries(scores || {})
      .map(([label, data]) => {
        const pct = data && typeof data === "object" ? data.score : data;
        const earned = data && typeof data === "object" ? data.earned : undefined;
        const possible = data && typeof data === "object" ? data.possible : undefined;
        return { label, pct, earned, possible };
      })
      .sort((a, b) => (parseFloat(b.pct) || 0) - (parseFloat(a.pct) || 0));

    return (
      <div className="space-y-6">
        <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 flex items-center justify-center text-amber-600">
                <Briefcase size={24} />
              </div>
              <div>
                <h2 className="text-[18px] font-black text-[var(--text-primary)]">Project Allocation</h2>
                <p className="text-[11px] text-[var(--text-secondary)] font-bold uppercase tracking-wider">
                  Mapping Students at Stage 1 to Industry Projects
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
                <select 
                  value={filterAspiration} 
                  onChange={(e) => setFilterAspiration(e.target.value)}
                  className="bg-[var(--surface)] text-[10px] font-black uppercase tracking-widest border border-[var(--border)] rounded-xl px-4 py-2 outline-none"
                >
                  <option value="All">All Aspirations</option>
                  {[...new Set((allocationPool || []).filter(a => a.aspiration && a.aspiration !== "N/A").map(a => a.aspiration))].map(a => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>

              <select 
                value={filterGate2Range} 
                onChange={(e) => setFilterGate2Range(e.target.value)}
                className="bg-[var(--surface)] text-[10px] font-black uppercase tracking-widest border border-[var(--border)] rounded-xl px-4 py-2 outline-none"
              >
                <option value="All">All G2 Scores</option>
                <option value="90+">90+ Excellent</option>
                <option value="75-90">75-90 Good</option>
                <option value="below-75">Below 75</option>
              </select>
            </div>
          </div>

          <div className="relative mb-6">
             <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
             <input 
               type="text" 
               placeholder="Search Pool by ID or Name..." 
               value={search}
               onChange={(e) => setSearch(e.target.value)}
               className="w-full pl-10 pr-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[12px] font-semibold text-[var(--text-primary)] outline-none focus:border-amber-400 transition-all" 
             />
          </div>

          {filt.length === 0 ? (
            <div className="text-center py-20 bg-slate-50 rounded-3xl border border-dashed border-slate-200">
              <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">No students matching criteria in allocation pool</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1180px]">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-[var(--text-secondary)]">Student Detail</th>
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-[var(--text-secondary)]">Metrics (G1 & G2)</th>
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-[var(--text-secondary)]">Aspiration & Stream</th>
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-[var(--text-secondary)]">Allocation Inputs</th>
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-[var(--text-secondary)] text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filt.map((s) => {
                    const selectedProjectName = projectInputs[s.studentId]?.projectName || "";
                    const selectedProjectObj = projectsList.find(p => p.name === selectedProjectName);
                    const projectRoleOptions = selectedProjectObj?.roles?.length ? selectedProjectObj.roles : roleOptions;
                    const selectedRole = projectInputs[s.studentId]?.role ?? s.gate2RecommendedRole ?? "";
                    return (
                    <tr key={s.studentId} className="border-b border-[var(--border)] hover:bg-slate-50 transition-colors">
                      <td className="p-4">
                        <p className="text-[12px] font-black text-slate-900">{s.name}</p>
                        <p className="text-[10px] font-bold text-indigo-600 font-mono">{s.studentId}</p>
                        <p className="text-[10px] text-slate-500 italic mt-0.5">{s.university}</p>
                        <button
                          onClick={() => setAllocationDetail({ type: "scores", student: s })}
                          className="mt-2 inline-flex items-center gap-1 text-[8px] font-black uppercase tracking-widest text-amber-600 hover:text-slate-900"
                        >
                          <Eye size={11} /> Score Frame
                        </button>
						</td>
                      <td className="p-4">
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                          <p className="text-[9px] font-black uppercase text-slate-400">G2 Score:</p>
                          <div className="flex items-center gap-1">
                            <Star size={10} className="text-indigo-400"/>
                            <p className="text-[9px] font-black text-indigo-600">{s.gate2Score}</p>
                          </div>
                          {s.gate2RecommendedRole && s.gate2RecommendedRole !== "N/A" && (
                            <>
                              <p className="text-[9px] font-black uppercase text-slate-400">Primary Rec:</p>
                              <p className="text-[9px] font-black text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded text-[8px] font-mono leading-none truncate uppercase">{s.gate2RecommendedRole}</p>
                            </>
                          )}
                          {s.secondaryRecommendedRole && s.secondaryRecommendedRole !== "N/A" && (
                            <>
                              <p className="text-[9px] font-black uppercase text-slate-400">Secondary Rec:</p>
                              <p className="text-[9px] font-black text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded text-[8px] font-mono leading-none truncate uppercase">{s.secondaryRecommendedRole}</p>
                            </>
                          )}
                          {s.areaOfInterestScore && s.areaOfInterestScore !== "N/A" && (
                            <>
                              <p className="text-[9px] font-black uppercase text-slate-400">AoI Score:</p>
                              <p className="text-[9px] font-black text-emerald-700">{s.areaOfInterestScore}</p>
                            </>
                          )}
                          <p className="text-[9px] font-black uppercase text-slate-400">G1 Aptitude:</p>
                          <p className="text-[9px] font-black text-slate-700">{s.aptitude}</p>
                          <p className="text-[9px] font-black uppercase text-slate-400">Behavioural:</p>
                          <p className="text-[9px] font-bold text-slate-600">{s.behavioural}</p>
                        </div>
                        <div className="mt-2 text-[8px] bg-white border border-slate-100 p-1.5 rounded-lg">
                           <span className="text-green-600 font-black uppercase text-[7px]">Str:</span> {s.strength}
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="inline-block px-2 py-1 bg-indigo-50 border border-indigo-100 text-[9px] font-black text-indigo-700 rounded-md uppercase mb-1">
                          {s.aspiration}
                        </span>
                        <p className="text-[10px] font-bold text-slate-500 uppercase">{s.stream}</p>
                      </td>
                      <td className="p-4">
                        <div className="flex flex-col gap-2">
                           <select 
                             value={projectInputs[s.studentId]?.projectName || ""}
                             onChange={(e) => handlePoolInput(s.studentId, "projectName", e.target.value)}
                             className="text-[10px] font-black uppercase tracking-widest bg-[var(--surface)] border border-[var(--border)] rounded-lg px-3 py-2 outline-none focus:border-indigo-400"
                           >
                             <option value="">Select Project</option>
                             {Array.from(new Set(projectsList.map(p => p.name))).filter(Boolean).map(name => (
                               <option key={name} value={name}>{name}</option>
                             ))}
                             <option value="N/A">Not Applicable</option>
                           </select>
                           {projectRoleOptions.length > 0 ? (
                             <select
                               value={selectedRole}
                               onChange={(e) => handlePoolInput(s.studentId, "role", e.target.value)}
                               className="text-[10px] font-black uppercase tracking-widest bg-[var(--surface)] border border-[var(--border)] rounded-lg px-3 py-2 outline-none focus:border-indigo-400"
                             >
                               <option value="">Select Role</option>
                               {s.gate2RecommendedRole && s.gate2RecommendedRole !== "N/A" && <option value={s.gate2RecommendedRole}>Primary: {s.gate2RecommendedRole}</option>}
                               {s.secondaryRecommendedRole && s.secondaryRecommendedRole !== "N/A" && <option value={s.secondaryRecommendedRole}>Secondary: {s.secondaryRecommendedRole}</option>}
                               {projectRoleOptions.map(role => <option key={role} value={role}>{role}</option>)}
                             </select>
                           ) : (
                             <input 
                               placeholder={s.gate2RecommendedRole && s.gate2RecommendedRole !== "N/A" ? `ROLE (REC: ${s.gate2RecommendedRole.toUpperCase()})` : "ROLE IN PROJECT"}
                               value={selectedRole}
                               onChange={(e) => handlePoolInput(s.studentId, "role", e.target.value)}
                               className="text-[10px] font-black uppercase tracking-widest bg-[var(--surface)] border border-[var(--border)] rounded-lg px-3 py-2 outline-none focus:border-indigo-400"
                             />
                           )}
                           {selectedProjectName && selectedProjectName !== "N/A" && (
                             <button
                               onClick={() => setAllocationDetail({ type: "project", project: selectedProjectObj || { name: selectedProjectName } })}
                               className="text-[8px] font-black uppercase tracking-widest text-indigo-600 hover:text-slate-900 text-left"
                             >
                               Open Project Frame
                             </button>
                           )}
                        </div>
                      </td>
                      <td className="p-4 text-center">
                        <button 
                          onClick={() => handleAllocate(s.studentId, projectInputs[s.studentId]?.projectName, selectedRole)}
                          disabled={allocating === s.studentId}
                          className="w-full px-4 py-2 bg-indigo-600 text-white text-[9px] font-black uppercase rounded-xl hover:bg-slate-900 shadow-sm transition-all disabled:opacity-50"
                        >
                          {allocating === s.studentId ? "Processing..." : "Map Project"}
                        </button>
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {allocationDetail && (
          <div className="fixed inset-0 z-[80] bg-slate-950/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-4xl max-h-[88vh] overflow-y-auto bg-white border border-slate-200 rounded-3xl shadow-2xl p-7">
              <div className="flex items-start justify-between gap-4 mb-6">
                <div>
                  <p className="text-[9px] font-black uppercase tracking-[0.2em] text-indigo-500">
                    {allocationDetail.type === "project" ? "Project Allocation Frame" : "Intern Score Frame"}
                  </p>
                  <h3 className="text-lg font-black text-slate-900">
                    {allocationDetail.type === "project" ? allocationDetail.project?.name : `${allocationDetail.student?.name} (${allocationDetail.student?.studentId})`}
                  </h3>
                </div>
                <button onClick={() => setAllocationDetail(null)} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50">
                  <X size={16} />
                </button>
              </div>

              {allocationDetail.type === "project" ? (() => {
                const p = allocationDetail.project || {};
                const resources = projectResources(p.name);
                return (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      {[
                        ["Domain", p.domain || "N/A"],
                        ["Area", p.subDomain || "N/A"],
                        ["Start Date", p.startDate || "Not Set"],
                        ["Batch Size", p.batchSize || "Not Set"],
                      ].map(([label, value]) => (
                        <div key={label} className="p-4 rounded-2xl border border-slate-100 bg-slate-50">
                          <p className="text-[8px] font-black uppercase text-slate-400 mb-1">{label}</p>
                          <p className="text-[11px] font-black text-slate-900">{value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="p-4 rounded-2xl border border-slate-100">
                      <p className="text-[8px] font-black uppercase text-slate-400 mb-2">Roles Tagged</p>
                      <div className="flex flex-wrap gap-2">
                        {(p.roles || []).length ? p.roles.map(role => (
                          <span key={role} className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 text-[9px] font-black uppercase">{role}</span>
                        )) : <span className="text-[10px] font-bold text-slate-400 italic">Roles not defined for this project yet.</span>}
                      </div>
                    </div>
                    <TableWrap>
                      <thead>
                        <tr><TH>Assigned Resource</TH><TH>Role</TH><TH>University</TH></tr>
                      </thead>
                      <tbody>
                        {resources.map(r => (
                          <tr key={r.studentId}><TD bold>{r.name}<p className="text-[9px] font-mono text-indigo-500">{r.studentId}</p></TD><TD>{r.role}</TD><TD>{r.university}</TD></tr>
                        ))}
                        {resources.length === 0 && <tr><td colSpan={3} className="p-12 text-center text-[10px] font-black uppercase tracking-widest text-slate-400">No interns allocated to this project yet</td></tr>}
                      </tbody>
                    </TableWrap>
                  </div>
                );
              })() : (() => {
                const s = allocationDetail.student || {};
                const areaRows = scoreRows(s.areaScores);
                const roleRows = scoreRows(s.roleScores);
                return (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="p-4 rounded-2xl border border-slate-100">
                      <p className="text-[9px] font-black uppercase text-slate-400 mb-3">Recommendations</p>
                      <div className="space-y-2">
                        <p className="text-[11px] font-black text-slate-900">Primary: {s.gate2RecommendedRole || "N/A"}</p>
                        <p className="text-[11px] font-black text-slate-900">Secondary: {s.secondaryRecommendedRole || "N/A"}</p>
                        <p className="text-[11px] font-bold text-slate-600">Selected Area Score: {s.areaOfInterestScore || "N/A"}</p>
                      </div>
                    </div>
                    <div className="p-4 rounded-2xl border border-slate-100">
                      <p className="text-[9px] font-black uppercase text-slate-400 mb-3">Gate Summary</p>
                      <p className="text-[11px] font-bold text-slate-600">Gate 2: <span className="font-black text-indigo-600">{s.gate2Score || "N/A"}</span></p>
                      <p className="text-[11px] font-bold text-slate-600">Aptitude: <span className="font-black text-slate-900">{s.aptitude || "N/A"}</span></p>
                      <p className="text-[11px] font-bold text-slate-600">Behavioural: <span className="font-black text-slate-900">{s.behavioural || "N/A"}</span></p>
                    </div>
                    <div className="p-4 rounded-2xl border border-slate-100">
                      <p className="text-[9px] font-black uppercase text-slate-400 mb-3">Area Scores</p>
                      <div className="space-y-2">
                        {areaRows.map(row => <p key={row.label} className="flex justify-between text-[10px] font-bold text-slate-600"><span>{row.label}</span><span className="font-black text-slate-900">{row.pct}%</span></p>)}
                        {areaRows.length === 0 && <p className="text-[10px] font-bold text-slate-400 italic">No area score data available.</p>}
                      </div>
                    </div>
                    <div className="p-4 rounded-2xl border border-slate-100">
                      <p className="text-[9px] font-black uppercase text-slate-400 mb-3">Role Scores</p>
                      <div className="space-y-2">
                        {roleRows.map(row => <p key={row.label} className="flex justify-between text-[10px] font-bold text-slate-600"><span>{row.label}</span><span className="font-black text-slate-900">{row.pct}%</span></p>)}
                        {roleRows.length === 0 && <p className="text-[10px] font-bold text-slate-400 italic">No role score data available.</p>}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderSettings = () => (
    <div className="space-y-6" style={{ fontFamily: "'Urbanist', sans-serif" }}>
      <div className="bg-white border border-[var(--border)] rounded-3xl p-7 shadow-sm">
        <SH icon={RefreshCw} title="Organization Control Panel" subtitle="Configure payments & institutional banking" />
        <form onSubmit={handleConfigUpdate} className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-4">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-[#f59e0b]">UPI Gateway Config</h3>
            <div className="space-y-1">
              <label className="text-[8px] font-black uppercase text-slate-400 block">UPI ID</label>
              <input type="text" value={config.upiId} onChange={e => setConfig({...config, upiId: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold" />
            </div>
            <div className="space-y-1">
              <label className="text-[8px] font-black uppercase text-slate-400 block">UPI Display Name</label>
              <input type="text" value={config.upiName} onChange={e => setConfig({...config, upiName: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold" />
            </div>
            <div className="space-y-1">
              <label className="text-[8px] font-black uppercase text-slate-400 block">Base Enrollment Fee (INR)</label>
              <input type="number" value={config.baseFee} onChange={e => setConfig({...config, baseFee: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold" />
            </div>
          </div>

          <div className="space-y-4">
             <h3 className="text-[10px] font-black uppercase tracking-widest text-indigo-600">Institutional Bank A/C (NEFT/IMPS)</h3>
             <div className="space-y-1">
              <label className="text-[8px] font-black uppercase text-slate-400 block">Bank Name</label>
              <input type="text" value={config.bankName} onChange={e => setConfig({...config, bankName: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold" />
            </div>
            <div className="space-y-1">
              <label className="text-[8px] font-black uppercase text-slate-400 block">Account Number</label>
              <input type="text" value={config.accountNumber} onChange={e => setConfig({...config, accountNumber: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold" />
            </div>
            <div className="space-y-1">
              <label className="text-[8px] font-black uppercase text-slate-400 block">IFSC Code</label>
              <input type="text" value={config.ifsc} onChange={e => setConfig({...config, ifsc: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold" />
            </div>
          </div>

          <div className="md:col-span-2 border-t border-[var(--border)] pt-6 space-y-4">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Gate 2 Technical Assessment Configurations</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1">
                <label className="text-[8px] font-black uppercase text-slate-400 block">Maximum Questions served</label>
                <input type="number" value={config.gate2MaxQuestions} onChange={e => setConfig({...config, gate2MaxQuestions: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold" />
                <p className="text-[9px] text-slate-400 font-medium">Dynamic query limit. Slices matched Area-of-Interest active questions first, then tops up from general stream questions.</p>
              </div>
              <div className="space-y-1">
                <label className="text-[8px] font-black uppercase text-slate-400 block">Seconds per question (Time allowance)</label>
                  <input type="number" value={config.gate2SecondsPerQuestion} onChange={e => setConfig({...config, gate2SecondsPerQuestion: e.target.value})} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 text-[11px] font-bold" />
                <p className="text-[9px] text-slate-400 font-medium font-sans">Time limit for assessment is calculated automatically as index: <code>(questions served × seconds limit)</code>.</p>
              </div>
            </div>
          </div>

          <div className="md:col-span-2 flex justify-end">
            <button type="submit" disabled={isConfigSaving} className="px-8 py-3 bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-800 transition-all">
              {isConfigSaving ? "Saving..." : "Save Institutional Config"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  const sectionMap = {
    overview: renderOverview,
    approvals: renderVerificationCenter,
    hours: renderVerificationOfWork,
    allocation: renderAllocation,
    payments: renderPayments,
    students: renderStudents,
    universities: renderUniversities,
    projects: renderProjects,
    testimonials: renderTestimonials,
    mentorApplications: renderMentorApplications,
    institutionInquiries: renderInstitutionInquiries,
    mentors: renderMentors,
    alerts: renderAlerts,
    milestones: renderMilestones,
    settings: renderSettings,
  };

  const alertCount = (alertData?.length || 0) + (allPayments.filter((p) => p.status === "Pending" || p.status === "Initiated").length || 0);

  return (
    <div className="min-h-screen bg-[var(--surface)] flex flex-col" style={{ fontFamily: "'Urbanist','Inter',sans-serif" }}>

      {/* ── HEADER ────────────────────────────────────────────────────────── */}
      <header className="bg-white border-b border-[var(--border)] shadow-sm sticky top-0 z-50">
        <div className="max-w-[1600px] mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 cursor-pointer" onClick={() => navigate("/")}>
            <img src={siteConfig.logoPath} alt="Logo" className="h-12 w-auto object-contain opacity-90" />
            <div className="hidden md:block">
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-primary)]">
                {siteConfig.shortName} <span style={{ color: "var(--warning)" }}>{siteConfig.brandAccent}</span>
              </p>
              <p className="text-[9px] font-black uppercase tracking-[0.15em] text-[var(--text-secondary)]">
                Admin · Founder Dashboard
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Alert bell */}
            <div className="relative">
              <button className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-amber-300 transition-all">
                <Bell size={15} />
              </button>
              {alertCount > 0 && (
                <span style={{
                  position: "absolute", top: "-5px", right: "-5px",
                  width: "17px", height: "17px", borderRadius: "50%",
                  background: "#ef4444", color: "white",
                  fontSize: "8px", fontWeight: 900,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>{alertCount}</span>
              )}
            </div>

            {/* Admin name */}
            <div className="hidden md:flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-black text-white"
                style={{ background: "var(--text-primary)" }}>
                {adminName.split(" ").map((n) => n[0]).join("").slice(0, 2)}
              </div>
              <span className="text-[10px] font-black text-[var(--text-primary)]">{adminName}</span>
            </div>

            <button onClick={logout}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest text-red-500 border border-red-100 bg-red-50 hover:bg-red-500 hover:text-white transition-all">
              <LogOut size={12} /> Logout
            </button>
            <button className="md:hidden p-2 rounded-xl border border-[var(--border)]" onClick={() => setMobileOpen((v) => !v)}>
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex max-w-[1600px] mx-auto w-full">

        {/* ── SIDEBAR ───────────────────────────────────────────────────────── */}
        <aside className={`
          ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
          md:translate-x-0 fixed md:sticky top-[73px] left-0
          h-[calc(100vh-73px)] md:h-auto
          w-64 bg-white border-r border-[var(--border)] shadow-lg md:shadow-none
          z-40 transition-transform duration-300 flex flex-col overflow-y-auto
        `}>
          <div className="p-5 flex flex-col gap-1">
            {/* Founder profile chip */}
            <div className="px-4 py-4 rounded-2xl mb-4" style={{ background: "var(--text-primary)" }}>
              <div className="w-10 h-10 rounded-xl mb-2 flex items-center justify-center text-sm font-black text-slate-900"
                style={{ background: "var(--warning)" }}>
                {adminName.split(" ").map((n) => n[0]).join("").slice(0, 2)}
              </div>
              <p className="text-[11px] font-black text-white">{adminName}</p>
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mt-0.5">Founder & MD · AIT</p>
            </div>

            {NAV.map(({ id, label, icon: Icon }) => {
              const active = section === id;
              const isAlert = id === "alerts" && alertCount > 0;
              return (
                <button key={id} onClick={() => navTo(id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl font-black uppercase tracking-widest transition-all duration-200 group ${
                    active ? "bg-slate-900 text-white shadow-md" : "text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                  }`}
                  style={{ fontSize: "9px" }}
                >
                  <Icon size={14} className={active ? "text-amber-400" : "group-hover:text-amber-500 transition-colors"} />
                  <span className="truncate" title={label}>{label}</span>
                  {isAlert && !active && (
                    <span style={{
                      marginLeft: "auto", minWidth: "18px", height: "18px",
                      borderRadius: "9px", background: "#ef4444", color: "white",
                      fontSize: "8px", fontWeight: 900,
                      display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px",
                    }}>{alertCount}</span>
                  )}
                  {!isAlert && <ChevronRight size={12} className={`ml-auto transition-transform ${active ? "rotate-90 text-amber-400" : "opacity-40"}`} />}
                </button>
              );
            })}
          </div>

          {/* Bottom: regional offices */}
          <div className="mt-auto p-5">
            <div className="p-4 bg-[var(--surface)] border border-[var(--border)] rounded-2xl">
              <p className="text-[9px] font-black uppercase tracking-widest text-[var(--text-secondary)] mb-2">Regional Offices</p>
              {["Ambala"].map((o) => (
                <p key={o} className="text-[11px] font-black text-[var(--text-primary)]">· {o}</p>
              ))}
            </div>
          </div>
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setMobileOpen(false)} />
        )}

        {/* ── MAIN ──────────────────────────────────────────────────────────── */}
        <main className="flex-1 p-6 md:p-8 overflow-y-auto min-w-0">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-[var(--text-secondary)] mb-6">
            <span>Admin</span>
            <ChevronRight size={10} />
            <span className="text-[var(--text-primary)]">{NAV.find((n) => n.id === section)?.label}</span>
          </div>

          {(sectionMap[section] ?? renderOverview)()}
        </main>
      </div>

      <footer className="bg-white border-t border-[var(--border)] py-4 px-8 text-center">
        <p className="text-[9px] font-black uppercase tracking-[0.3em] text-[var(--text-secondary)]">
         © {siteConfig.copyrightYear} {siteConfig.instituteName} | Admin Management Console
        </p>
      </footer>
    </div>
  );
}
