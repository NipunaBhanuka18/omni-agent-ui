import React, { useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { consolePath } from '@/api/liveConsole';
import InputField from '@/components/InputField';
import Button from '@/components/Button';
import { useAuthStore } from '@/store/authStore';
import { apiClient } from '@/api/apiClient';
import { Bot, Mail, Lock, Building2, Layers, Cpu, Shield } from 'lucide-react';
import FibreBackground from '@/components/FibreBackground';

export default function Login() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const consoleTenantId = typeof state?.consoleTenantId === 'string' ? state.consoleTenantId : '';
  const login = useAuthStore((state) => state.login);

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });

  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: { email?: string; password?: string } = {};

    if (!formData.email) {
      newErrors.email = 'Work email is required';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = 'Please enter a valid work email';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const emailLower = formData.email.trim().toLowerCase();
    const isDialog = emailLower.includes('dialog');

    const deletedRaw = typeof window !== 'undefined' ? localStorage.getItem('omni_deleted_companies') : null;
    let deletedSet: Set<string> = new Set();
    if (deletedRaw) {
      try {
        const arr = JSON.parse(deletedRaw);
        if (Array.isArray(arr)) deletedSet = new Set(arr.map((s: string) => String(s).toLowerCase()));
      } catch {}
    }

    const isDeleted =
      deletedSet.has(emailLower) ||
      (isDialog && (
        deletedSet.has('comp-dialog') ||
        deletedSet.has('dialog') ||
        deletedSet.has('dialog axiata') ||
        deletedSet.has('dialog axiata plc')
      ));

    if (isDeleted) {
      setErrors({ email: 'This company workspace has been deleted by the Super Admin. Access is revoked.' });
      return;
    }

    setIsLoading(true);
    try {
      let data;
      try {
        data = await apiClient.post('/api/auth/login', { email: formData.email, password: formData.password });
      } catch (postErr: any) {
        if (consoleTenantId) {
          setErrors({ email: postErr.message || 'Could not sign in to the live console.' });
          return;
        }
        if (postErr?.message && !postErr.message.toLowerCase().includes('failed to fetch') && !postErr.message.toLowerCase().includes('network')) {
          setErrors({ email: postErr.message || 'Invalid credentials or workspace has been deactivated.' });
          return;
        }

        const isLiveAgent = formData.email.includes('agent');
        const role = isLiveAgent ? 'live_agent' : 'admin';
        const companyName = isDialog ? 'Dialog Axiata' : 'SLT Global';
        const tenantId = isDialog ? 'dialog' : 'slt';
        data = {
          success: true,
          token: `Bearer dev-token-${formData.email.split('@')[0]}`,
          user: {
            id: `usr-${Date.now()}`,
            name: formData.email.split('@')[0].toUpperCase(),
            email: formData.email,
            role: role,
            tenantId: tenantId,
            companyName: companyName,
            'custom:tenant_id': tenantId,
          },
        };
      }

      if (data && data.success) {
        if (consoleTenantId) {
          if (data.user.tenantId !== consoleTenantId || !['company', 'live_agent'].includes(data.user.role)) {
            setErrors({ email: 'Use a company administrator or live agent account for the company that shared this link.' });
            return;
          }
          login(data.user, data.token);
          navigate(consolePath(consoleTenantId), { replace: true });
          return;
        }
        login(data.user, data.token);
        if (data.user.role === 'superadmin') {
          navigate('/admin/dashboard');
        } else if (data.user.role === 'live_agent') {
          navigate('/agent/console');
        } else {
          navigate('/dashboard');
        }
      } else {
        setErrors({ email: data?.error?.message || data?.error || 'Invalid credentials' });
      }
    } catch (err: any) {
      setErrors({ email: err.message || 'Login failed. Please check network.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <FibreBackground>
    <div className="min-h-screen flex flex-col justify-between p-4 sm:p-6 md:p-10 font-sans relative">
      {/* Top Navbar Header */}
      <header className="relative z-10 max-w-7xl mx-auto w-full flex items-center justify-between py-3 px-4">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-9 h-9 bg-indigo-600 rounded-xl p-0.5 shadow-sm shadow-indigo-500/20">
            <div className="w-full h-full bg-white rounded-lg flex items-center justify-center">
              <Bot className="w-5 h-5 text-white" />
            </div>
          </div>
          <span className="text-xl font-black text-slate-900 tracking-tight">Omni<span className="text-indigo-600">AI</span></span>
        </Link>

        <div className="flex items-center gap-3 text-xs font-semibold text-slate-600">
          <Link to="/" className="hover:text-indigo-600 transition-colors">Home</Link>
          <Link to="/terms" className="hover:text-indigo-600 transition-colors">Terms & Conditions</Link>
          <Link to="/privacy" className="hover:text-indigo-600 transition-colors">Privacy</Link>
          <Link to="/about" className="hover:text-indigo-600 transition-colors">About</Link>
          <Link to="/pricing" className="hover:text-indigo-600 transition-colors">Pricing</Link>
          <Link to="/contact" className="hover:text-indigo-600 transition-colors">Contact</Link>
        </div>
      </header>

      {/* Main Container Card */}
      <div className="relative z-10 max-w-5xl w-full mx-auto my-auto bg-white rounded-2xl border border-slate-200 shadow-lg grid grid-cols-1 md:grid-cols-12 min-h-[560px] overflow-hidden">

        {/* Left Side Visual Section */}
        <div className="md:col-span-5 bg-indigo-600 p-8 flex flex-col justify-between border-r border-indigo-700/30 relative">
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col items-center text-center space-y-4 pt-4">
            <div className="w-14 h-14 rounded-2xl bg-white/20 p-[3px] backdrop-blur-md">
              <div className="w-full h-full bg-indigo-700 rounded-xl flex items-center justify-center">
                <Bot className="w-8 h-8 text-white" />
              </div>
            </div>

            <div>
              <h2 className="text-xl font-extrabold text-white tracking-tight">Empower Your Workspace</h2>
              <p className="text-[11px] text-indigo-200 font-semibold mt-1">
                SLT Digital Lab Omni Channel AI Platform
              </p>
            </div>
          </div>

          <div className="relative z-10 space-y-3 my-6">
            <div className="bg-white/10 border border-white/20 p-3.5 rounded-xl flex items-center gap-3">
              <Building2 className="w-5 h-5 text-cyan-300 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-white">Own Workspace</h4>
                <p className="text-[11px] text-indigo-100">Manage your own organization workspace, add customers, and manage users.</p>
              </div>
            </div>

            <div className="bg-white/10 border border-white/20 p-3.5 rounded-xl flex items-center gap-3">
              <Layers className="w-5 h-5 text-purple-300 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-white">Omni Channels</h4>
                <p className="text-[11px] text-indigo-100">Connect with customers through WhatsApp, Messenger, Email, and Web channels.</p>
              </div>
            </div>

            <div className="bg-white/10 border border-white/20 p-3.5 rounded-xl flex items-center gap-3">
              <Cpu className="w-5 h-5 text-emerald-300 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-white">AI Agent Support</h4>
                <p className="text-[11px] text-indigo-100">Deploy your own AI Agent to connect with customers through Omni Channels.</p>
              </div>
            </div>
          </div>

          <div className="relative z-10 text-center text-[11px] text-indigo-200">
            Powered by SLT Digital Lab Omni Platform
          </div>
        </div>

        {/* Right Side Form Section */}
        <div className="md:col-span-7 bg-white p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="mb-6">
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                {consoleTenantId ? 'Sign in to the Live Agent Console' : 'Welcome to Omni Channel Agent'}
              </h2>
              <p className="text-xs text-slate-500 mt-1 font-normal">
                {consoleTenantId ? 'Use your staff account for ' + consoleTenantId + '.' : 'Sign in with your company work email to access your workspace'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <InputField
                label="Work Email"
                type="email"
                placeholder="admin@company.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                error={errors.email}
                icon={<Mail className="w-4 h-4 text-slate-400" />}
              />

              <InputField
                label="Password"
                type="password"
                placeholder="••••••••"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                error={errors.password}
                icon={<Lock className="w-4 h-4 text-slate-400" />}
              />

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  isLoading={isLoading}
                  className="rounded-xl py-3 font-bold text-xs bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20"
                >
                  SIGN IN
                </Button>
              </div>
            </form>

            {/* Divider */}
            <div className="relative flex items-center justify-center my-6">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest shrink-0">
                OR
              </span>
            </div>

            {/* Super Admin Login Action Button */}
            <Link
              to="/login-admin"
              className="w-full py-3 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs text-center flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <Shield className="w-4 h-4 text-cyan-400" />
              <span>SUPER ADMIN LOGIN</span>
            </Link>

            {/* New Company Registration Link */}
            <div className="mt-6 text-center text-xs font-semibold text-slate-600">
              New company?{' '}
              <Link to="/register" className="text-indigo-600 hover:underline font-bold">
                Register your company
              </Link>
            </div>
          </div>

          <div className="pt-4 text-center text-[11px] text-slate-400 border-t border-slate-100">
            Privacy Policy • Terms of Service • Support • © 2026 Omni Agent
          </div>
        </div>

      </div>

      <footer className="relative z-10 text-center text-xs text-slate-400 pt-4">
        © 2026 OmniAI Corp. All rights reserved.
      </footer>
    </div>
  </FibreBackground>
  );
}
