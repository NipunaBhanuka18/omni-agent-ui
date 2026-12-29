import React, { useState } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutGrid,
  Code2,
  SlidersHorizontal,
  Bot,
  Settings,
  Users,
  Bell,
  Search,
  Building2,
  ShieldCheck,
  LogOut,
  MessageSquare,
  Menu,
  X,
  Sparkles,
  Headset,
  Command,
  Sun,
  Moon,
} from "lucide-react";
import { useAuthStore } from "../store/authStore";
import { useTheme } from "../context/ThemeContext";
import ChatBotWidget from "../components/ChatBotWidget";

export default function AdminLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useAuthStore((state) => state.logout);
  const user = useAuthStore((state) => state.user);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const searchContainerRef = React.useRef<HTMLDivElement>(null);

  const isAdminMode = location.pathname.startsWith("/admin");

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const searchItems = React.useMemo(() => {
    const items = [
      { title: "Dashboard", category: "Pages", path: isAdminMode ? "/admin/dashboard" : "/dashboard", icon: LayoutGrid, desc: "Real-time metrics & analytics" },
      { title: "Live Agent Console", category: "Pages", path: "/live-agent", icon: Headset, desc: "Customer conversations & human handoff queues" },
      { title: "Live ChatBot Playground", category: "Pages", path: isAdminMode ? "/admin/chat" : "/chat", icon: MessageSquare, desc: "Interactive customer chat interface" },
      { title: "AI Agents Fleet", category: "AI Agents", path: isAdminMode ? "/admin/agents" : "/agents", icon: Bot, desc: "Manage and configure specialist AI agents" },
      { title: "Tools & Forms", category: "Tools", path: isAdminMode ? "/admin/tools" : "/tools", icon: Command, desc: "APIs, AgentCore MCP tools, and forms" },
      { title: "Channels Management", category: "Pages", path: isAdminMode ? "/admin/channels" : "/channels", icon: SlidersHorizontal, desc: "WhatsApp, Messenger, SMS, and Web" },
      { title: "API Management", category: "Pages", path: isAdminMode ? "/admin/api" : "/api", icon: Code2, desc: "Access keys and developer webhook integrations" },
      { title: "Settings & Profile", category: "Pages", path: isAdminMode ? "/admin/settings" : "/settings", icon: Settings, desc: "Account preferences and configurations" },

      { title: "Omni Customer Assistant", category: "AI Agents", path: isAdminMode ? "/admin/agents" : "/agents", icon: Bot, desc: "amazon.nova-lite-v1:0 customer agent" },
      { title: "Nexus-1 Support Bot", category: "AI Agents", path: isAdminMode ? "/admin/agents" : "/agents", icon: Bot, desc: "SLT-LLM-v3.0 + RAG customer support agent" },
      { title: "Sentinel Guard", category: "AI Agents", path: isAdminMode ? "/admin/agents" : "/agents", icon: Bot, desc: "SLT-Guard-v1.5 security validation bot" },

      { title: "Create support ticket", category: "Tools", path: isAdminMode ? "/admin/tools" : "/tools", icon: Command, desc: "AgentCore MCP gateway action" },
      { title: "Check order status", category: "Tools", path: isAdminMode ? "/admin/tools" : "/tools", icon: Command, desc: "REST API order verification" },
      { title: "Sales interest form", category: "Tools", path: isAdminMode ? "/admin/tools" : "/tools", icon: Command, desc: "Inline customer interest capture form" },
    ];

    if (isAdminMode) {
      items.push(
        { title: "Organization Management", category: "Workspaces", path: "/admin/organizations", icon: Building2, desc: "Manage registered tenant companies" },
        { title: "Dialog Axiata PLC", category: "Workspaces", path: "/admin/organizations", icon: Building2, desc: "Active company workspace" },
        { title: "SLT Global (Telecom PLC)", category: "Workspaces", path: "/admin/organizations", icon: Building2, desc: "Active host company workspace" },
        { title: "ABC Company (pvt) Ltd", category: "Workspaces", path: "/admin/organizations", icon: Building2, desc: "Active enterprise company workspace" }
      );
    }

    return items;
  }, [isAdminMode]);

  const searchResults = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return searchItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q)
    );
  }, [searchQuery, searchItems]);

  const isSuperAdmin = Boolean(
    user?.role === "super_admin" ||
    user?.role === "superadmin" ||
    user?.isSuperAdmin === true ||
    (user?.email && user.email.toLowerCase().includes("superadmin"))
  );

  React.useEffect(() => {
    if (isAdminMode && !isSuperAdmin) {
      navigate("/dashboard", { replace: true });
    }
  }, [isAdminMode, isSuperAdmin, navigate]);

  const isActive = (path: string) => location.pathname === path;

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const displayName =
    user?.name ||
    (isAdminMode ? "Super Admin" : "Company Admin");

  const companyDisplayName =
    user?.companyName ||
    user?.organization ||
    user?.company ||
    (user?.email?.toLowerCase().includes("dialog") ||
    user?.tenantId?.toLowerCase().includes("dialog") ||
    user?.name?.toLowerCase().includes("dialog")
      ? "Dialog Axiata"
      : user?.tenantId === "slt" || user?.email?.toLowerCase().includes("slt")
      ? "SLT Global"
      : "Dialog Axiata");

  const workspaceLabel = isAdminMode ? "System Root" : `${companyDisplayName} Workspace`;

  const initials = (() => {
    if (isAdminMode) return "SA";
    const source = user?.name || companyDisplayName;
    if (source) {
      const parts = source.trim().split(/\s+/);
      if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
      return parts[0].slice(0, 2).toUpperCase();
    }
    return "DA";
  })();

  const companyNavItems = [
    { name: "Dash-Board", path: "/dashboard", icon: LayoutGrid },
    { name: "Live Agent Console", path: "/live-agent", icon: Headset },
    { name: "Live ChatBot", path: "/chat", icon: MessageSquare },
    { name: "Manage Customers", path: "/users", icon: Users },
    { name: "API", path: "/api", icon: Code2 },
    { name: "Channels", path: "/channels", icon: SlidersHorizontal },
    { name: "AI Agents", path: "/agents", icon: Bot },
    { name: "Tools & Forms", path: "/tools", icon: Command },
    { name: "Notifications", path: "/notifications", icon: Bell },
    { name: "Settings", path: "/settings", icon: Settings },
  ];

  const adminNavItems = [
    { name: "Super Admin Dashboard", path: "/admin/dashboard", icon: LayoutGrid },
    { name: "Live Agent Console", path: "/live-agent", icon: Headset },
    { name: "Live ChatBot", path: "/admin/chat", icon: MessageSquare },
    { name: "Organization Mgmt", path: "/admin/organizations", icon: Building2 },
    { name: "API Management", path: "/admin/api", icon: Code2 },
    { name: "Channels Management", path: "/admin/channels", icon: SlidersHorizontal },
    { name: "AI Agent Management", path: "/admin/agents", icon: Bot },
    { name: "Tools & Forms", path: "/admin/tools", icon: Command },
    { name: "Notifications", path: "/admin/notifications", icon: Bell },
    { name: "Settings", path: "/admin/settings", icon: Settings },
  ];

  const navList = isAdminMode ? adminNavItems : companyNavItems;

  return (
    <div className="flex min-h-screen bg-[var(--slate-canvas)] text-[var(--slate-text)] font-sans relative">
      {/* Mobile Overlay */}
      {isMobileSidebarOpen && (
        <div
          onClick={() => setIsMobileSidebarOpen(false)}
          className="fixed inset-0 bg-[var(--slate-canvas)]/80 backdrop-blur-sm z-30 md:hidden"
        />
      )}

      {/* === SIDEBAR === */}
      <aside
        className={`w-[264px] bg-[var(--slate-sidebar)] text-[var(--slate-text)] flex flex-col fixed h-full top-0 border-r border-[var(--slate-card-border)] z-40 transition-transform duration-300 shadow-[var(--slate-shadow)] ${
          isMobileSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Logo Header */}
        <div className="pt-5 pb-4 px-5 border-b border-[var(--slate-card-border)] flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-[var(--brand-blue)] rounded-xl flex items-center justify-center shrink-0 shadow-sm shadow-[0_0_20px_rgba(0,102,255,0.35)]">
              <Bot className="w-5 h-5 text-white" />
            </div>
            <div className="flex flex-col">
              <h1 className="text-base font-black text-[var(--slate-text)] tracking-tight leading-none">
                Omni<span className="text-[var(--brand-blue)]">AI</span>
              </h1>
              <p className="text-[9px] font-extrabold text-[var(--brand-blue)] tracking-widest uppercase mt-0.5 flex items-center gap-0.5">
                <Sparkles className="w-2 h-2" />
                {isAdminMode ? "SUPER ADMIN" : companyDisplayName.toUpperCase()}
              </p>
            </div>
          </Link>
          <button
            onClick={() => setIsMobileSidebarOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-[var(--slate-text-muted)] hover:bg-[var(--slate-bg-muted)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Portal Switcher Button */}
        {isSuperAdmin && (
          <div className="px-4 pt-4">
            <button
              onClick={() => {
                setIsMobileSidebarOpen(false);
                navigate(isAdminMode ? "/dashboard" : "/admin/dashboard");
              }}
              className="w-full py-2 px-3 rounded-lg bg-[var(--brand-blue)]/10 hover:bg-[var(--brand-blue)]/20 text-[var(--brand-blue)] text-xs font-bold border border-[var(--brand-blue)]/30 flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--brand-blue)]" />
              <span>Switch to {isAdminMode ? "Company Mode" : "Super Admin Mode"}</span>
            </button>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 px-2 pt-4 space-y-1 overflow-y-auto no-scrollbar">
          {navList.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <Link
                key={item.name}
                to={item.path}
                onClick={() => setIsMobileSidebarOpen(false)}
                className={`group flex items-center gap-3 h-10 w-full px-3 text-xs font-bold transition-all duration-200 rounded-lg cursor-pointer ${
                  active
                    ? "bg-[var(--brand-blue)]/10 text-[var(--brand-blue)] border-l-4 border-[var(--brand-blue)] shadow-[0_0_20px_rgba(0,102,255,0.35)] scale-[1.02]"
                    : "text-[var(--slate-text-muted)] hover:bg-[var(--slate-bg-muted)] hover:text-[var(--brand-blue)]"
                }`}
              >
                <div className={`w-7 h-7 flex items-center justify-center rounded-md shrink-0 transition-all ${
                  active
                    ? "bg-[var(--brand-blue)] text-white"
                    : "bg-[var(--slate-bg-muted)] text-[var(--slate-text-dim)] group-hover:bg-[var(--slate-bg-muted)] group-hover:text-[var(--brand-blue)]"
                }`}>
                  <Icon size={15} strokeWidth={2} />
                </div>
                <span className="truncate tracking-wide">{item.name}</span>
              </Link>
            );
          })}
        </nav>

        {/* Logout Button */}
        <div className="p-3 border-t border-[var(--slate-card-border)]">
          <button
            onClick={handleLogout}
            className="w-full py-2 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-sm shadow-red-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* === MAIN CONTENT AREA === */}
      <div className="flex-1 md:ml-[264px] flex flex-col min-h-screen w-full min-w-0 bg-[var(--slate-canvas)]">
        {/* Top Navbar Header */}
        <header className="h-16 flex items-center justify-between px-4 sm:px-8 z-10 sticky top-0 border-b border-[var(--slate-card-border)] bg-[var(--slate-card)]/90 backdrop-blur-md shadow-[var(--slate-shadow)]">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsMobileSidebarOpen(true)}
              className="md:hidden p-1.5 rounded-lg bg-[var(--slate-bg-muted)] hover:bg-[var(--slate-border)] text-[var(--slate-text-muted)] border border-[var(--slate-card-border)] cursor-pointer"
            >
              <Menu size={18} />
            </button>

            <div ref={searchContainerRef} className="relative w-48 sm:w-80">
              <Search
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[var(--slate-text-dim)]"
                size={16}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                onFocus={() => setIsSearchOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setIsSearchOpen(false);
                  } else if (e.key === "Enter" && searchResults.length > 0) {
                    navigate(searchResults[0].path);
                    setIsSearchOpen(false);
                    setSearchQuery("");
                  }
                }}
                placeholder="Search resources, agents, companies..."
                className="w-full h-9 pl-10 pr-8 bg-white dark:bg-[var(--slate-input-bg)] border border-slate-200 dark:border-[var(--slate-border)] rounded-lg text-xs text-slate-900 dark:text-[var(--slate-text)] placeholder-slate-400 dark:placeholder-[var(--slate-text-dim)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[var(--slate-text-dim)] hover:text-slate-600 dark:hover:text-[var(--slate-text-muted)] text-xs p-1"
                >
                  ✕
                </button>
              )}

              {isSearchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-11 bg-white dark:bg-[var(--slate-card)] border border-slate-200 dark:border-[var(--slate-card-border)] rounded-xl shadow-lg overflow-hidden z-50 max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-[var(--slate-border-soft)]">
                  {searchResults.length > 0 ? (
                    searchResults.map((item, idx) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={idx}
                          onClick={() => {
                            navigate(item.path);
                            setIsSearchOpen(false);
                            setSearchQuery("");
                          }}
                          className="p-3 hover:bg-indigo-50 dark:hover:bg-[rgba(99,102,241,0.10)] cursor-pointer flex items-center gap-3 transition-colors group"
                        >
                          <div className="p-2 rounded-lg bg-indigo-50 dark:bg-[rgba(99,102,241,0.15)] text-indigo-600 dark:text-[var(--brand-blue-2)] shrink-0">
                            <Icon size={14} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-slate-900 dark:text-[var(--slate-text)] group-hover:text-indigo-600 group-hover:dark:text-[var(--brand-blue-2)] truncate">
                                {item.title}
                              </span>
                              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-[rgba(99,102,241,0.18)] text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-[rgba(99,102,241,0.35)]">
                                {item.category}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-[var(--slate-text-dim)] truncate mt-0.5">
                              {item.desc}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-400 dark:text-[var(--slate-text-dim)] font-medium">
                      No matching resources found for "{searchQuery}"
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-5 text-xs font-semibold">
            <button className="p-1.5 rounded-lg bg-[var(--slate-bg-muted)] hover:bg-[var(--slate-border)] text-[var(--slate-text-muted)] border border-[var(--slate-card-border)] transition-all cursor-pointer">
              <Bell size={16} />
            </button>
            <button
              onClick={toggleTheme}
              className="p-1.5 rounded-lg bg-[var(--slate-bg-muted)] hover:bg-[var(--slate-border)] text-[var(--slate-text-muted)] border border-[var(--slate-card-border)] transition-all cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {/* AI & MCP Online status badge */}
            <span className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--brand-emerald)]/10 border border-[var(--brand-emerald)]/30 text-[var(--brand-emerald)] text-[10px] font-bold animate-pulse-glow">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand-emerald)] shadow-[0_0_10px_rgba(0,229,143,0.7)]" />
              AI &amp; MCP Online
            </span>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-[var(--brand-blue)]/20 text-[var(--brand-blue-2)] font-bold flex items-center justify-center text-xs shadow-sm ring-2 ring-[var(--brand-blue)]/30">
                {initials}
              </div>
              <div className="hidden sm:flex flex-col text-left">
                <span className="font-bold text-[var(--slate-text)] leading-tight">
                  {displayName}
                </span>
                <span className="text-[10px] text-[var(--brand-blue-2)] font-bold tracking-wider">
                  {workspaceLabel}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content Container */}
        <main className="flex-1 p-3 sm:p-6 md:p-8 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      {/* Floating ChatBot Assistant Widget */}
      <ChatBotWidget />
    </div>
  );
}
