import { useCallback, useEffect, useState } from "react";
import {
  Lock,
  Unlock,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Play,
  Square,
  Zap,
  ExternalLink,
  Search,
  ShieldCheck,
  Loader2,
  LogOut,
  Image as ImageIcon,
  Download,
  Github,
  Copy,
  Check,
  Smartphone,
} from "lucide-react";
import { PWAInstallButton } from "./PWAInstallButton";
import {
  LIVE_NEWS_REGIONS,
  THEME_PRESETS,
  type AdminFacebookSummary,
  type CardLayoutMode,
  type DiscoveredFacebookPage,
  type FacebookRecentPost,
  type LiveNewsRegion,
  type OutputLanguage,
  type StudioGlobalConfig,
  type ThemePresetId,
} from "../types";
import { safeFetchJson } from "../utils/safeFetchJson";

interface AdminPanelTabProps {
  adminSessionToken: string | null;
  onAdminSessionChange: (token: string | null) => void;
  studioConfig: StudioGlobalConfig;
  onStudioConfigChange: (config: StudioGlobalConfig) => void;
  onFacebookConfigChanged: (configured: boolean) => void;
  autoPostEnabled: boolean;
  autoPostRunning: boolean;
  autoPostStage: string | null;
  onToggleAutoPost: (next: boolean) => void;
  onTriggerAutoPostNow: () => void;
  onClearAutoPostHistory: () => void;
  onToast: (message: string) => void;
}

const INTERVAL_OPTIONS = [
  { minutes: 15, label: "15m" },
  { minutes: 30, label: "30m" },
  { minutes: 60, label: "1 hr" },
  { minutes: 120, label: "2 hr" },
] as const;

export function AdminPanelTab({
  adminSessionToken,
  onAdminSessionChange,
  studioConfig,
  onStudioConfigChange,
  onFacebookConfigChanged,
  autoPostEnabled,
  autoPostRunning,
  autoPostStage,
  onToggleAutoPost,
  onTriggerAutoPostNow,
  onClearAutoPostHistory,
  onToast,
}: AdminPanelTabProps) {
  // Auth state
  const [authLoading, setAuthLoading] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [envPasscodeActive, setEnvPasscodeActive] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  // Facebook integration state
  const [fbSummary, setFbSummary] = useState<AdminFacebookSummary | null>(null);
  const [pageIdInput, setPageIdInput] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [showTokenText, setShowTokenText] = useState(false);
  const [fbActionLoading, setFbActionLoading] = useState(false);
  const [fbStatusMsg, setFbStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [discoveredPages, setDiscoveredPages] = useState<DiscoveredFacebookPage[]>([]);
  const [discoveringPages, setDiscoveringPages] = useState(false);

  // Recent Facebook posts state
  const [recentPosts, setRecentPosts] = useState<FacebookRecentPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);

  // Studio config draft state
  const [draftConfig, setDraftConfig] = useState<StudioGlobalConfig>(studioConfig);
  const [savingSettings, setSavingSettings] = useState(false);

  // Change passcode state
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [newPasscode, setNewPasscode] = useState("");
  const [changingPasscode, setChangingPasscode] = useState(false);

  // GitHub & Android APK export state
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [githubRepoUrl, setGithubRepoUrl] = useState("");
  const [copiedGitCmds, setCopiedGitCmds] = useState(false);
  const [apkAppUrl, setApkAppUrl] = useState(() =>
    typeof window !== "undefined" ? window.location.origin : ""
  );
  const [copiedApkUrl, setCopiedApkUrl] = useState(false);

  useEffect(() => {
    setDraftConfig(studioConfig);
  }, [studioConfig]);

  const adminFetch = useCallback(
    async <T,>(url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (adminSessionToken) {
        headers.set("Authorization", `Bearer ${adminSessionToken}`);
      }
      const resp = await safeFetchJson<T>(url, { ...init, headers });
      if (resp.status === 401 && adminSessionToken) {
        onAdminSessionChange(null);
      }
      return resp;
    },
    [adminSessionToken, onAdminSessionChange]
  );

  // Check Admin auth status
  const checkAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const headers: HeadersInit = adminSessionToken
        ? { Authorization: `Bearer ${adminSessionToken}` }
        : {};
      const resp = await safeFetchJson<{
        authConfigured?: boolean;
        envPasscodeActive?: boolean;
        authenticated?: boolean;
      }>("/api/admin/auth/status", { headers });

      if (resp.ok) {
        setAuthConfigured(Boolean(resp.data.authConfigured));
        setEnvPasscodeActive(Boolean(resp.data.envPasscodeActive));
        if (adminSessionToken && !resp.data.authenticated) {
          onAdminSessionChange(null);
        }
      }
    } finally {
      setAuthLoading(false);
    }
  }, [adminSessionToken, onAdminSessionChange]);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const loadAdminOverview = useCallback(async () => {
    if (!adminSessionToken) return;
    const resp = await adminFetch<{
      facebook?: AdminFacebookSummary;
      studioConfig?: StudioGlobalConfig;
    }>("/api/admin/overview");

    if (resp.ok && resp.data) {
      if (resp.data.facebook) {
        setFbSummary(resp.data.facebook);
        setPageIdInput(resp.data.facebook.pageId || "");
        onFacebookConfigChanged(Boolean(resp.data.facebook.configured));
      }
      if (resp.data.studioConfig) {
        setDraftConfig(resp.data.studioConfig);
        onStudioConfigChange(resp.data.studioConfig);
      }
    }
  }, [adminFetch, adminSessionToken, onFacebookConfigChanged, onStudioConfigChange]);

  const loadRecentFbPosts = useCallback(async () => {
    if (!adminSessionToken) return;
    setLoadingPosts(true);
    try {
      const resp = await adminFetch<{ posts?: FacebookRecentPost[] }>(
        "/api/admin/facebook/posts"
      );
      if (resp.ok && Array.isArray(resp.data.posts)) {
        setRecentPosts(resp.data.posts);
      }
    } finally {
      setLoadingPosts(false);
    }
  }, [adminFetch, adminSessionToken]);

  useEffect(() => {
    if (adminSessionToken) {
      void loadAdminOverview();
      void loadRecentFbPosts();
    }
  }, [adminSessionToken, loadAdminOverview, loadRecentFbPosts]);

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcodeInput.trim().length < 6) {
      setAuthError("Admin Passcode must be at least 6 characters.");
      return;
    }
    if (passcodeInput.trim() !== confirmPasscodeInput.trim()) {
      setAuthError("Passcodes do not match.");
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const resp = await safeFetchJson<{ token?: string }>("/api/admin/auth/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      if (!resp.ok || !resp.data.token) {
        throw new Error(resp.data?.error || "Could not create Admin Passcode.");
      }
      setPasscodeInput("");
      setConfirmPasscodeInput("");
      setAuthConfigured(true);
      onAdminSessionChange(resp.data.token);
      onToast("Admin Passcode saved & Admin Panel unlocked");
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : "Failed to initialize Admin Panel.");
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLoginAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passcodeInput.trim()) {
      setAuthError("Enter your Admin Passcode.");
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const resp = await safeFetchJson<{ token?: string }>("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      if (!resp.ok || !resp.data.token) {
        throw new Error(resp.data?.error || "Incorrect Admin Passcode.");
      }
      setPasscodeInput("");
      onAdminSessionChange(resp.data.token);
      onToast("Admin Panel unlocked");
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleSaveFacebook = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbStatusMsg(null);
    const cleanId = pageIdInput.trim();
    const cleanToken = tokenInput.trim();

    if (!/^\d{5,30}$/.test(cleanId)) {
      setFbStatusMsg({
        type: "error",
        text: "Facebook Page ID must be 5 to 30 digits (numbers only).",
      });
      return;
    }
    if (!cleanToken && !fbSummary?.configured) {
      setFbStatusMsg({
        type: "error",
        text: "Paste a Facebook Page Access Token (or User Token with pages_manage_posts).",
      });
      return;
    }

    setFbActionLoading(true);
    try {
      const resp = await adminFetch<AdminFacebookSummary>("/api/admin/facebook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pageId: cleanId,
          pageAccessToken: cleanToken,
          keepExistingToken: cleanToken.length === 0,
        }),
      });
      if (!resp.ok) {
        throw new Error(resp.data?.error || "Could not verify Facebook Page credentials.");
      }
      setFbSummary(resp.data);
      setTokenInput("");
      setDiscoveredPages([]);
      onFacebookConfigChanged(true);
      setFbStatusMsg({
        type: "success",
        text: `Connected to ${resp.data.connectedPageName || `Page ${cleanId}`}!`,
      });
      onToast("Facebook Page connected & saved securely");
      void loadRecentFbPosts();
    } catch (err: unknown) {
      setFbStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Facebook verification failed.",
      });
    } finally {
      setFbActionLoading(false);
    }
  };

  const handleDiscoverPages = async () => {
    setFbStatusMsg(null);
    setDiscoveringPages(true);
    try {
      const resp = await adminFetch<{ pages?: DiscoveredFacebookPage[] }>(
        "/api/admin/facebook/discover-pages",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken: tokenInput.trim() }),
        }
      );
      if (!resp.ok) {
        throw new Error(resp.data?.error || "Could not fetch managed Pages from token.");
      }
      const list = Array.isArray(resp.data.pages) ? resp.data.pages : [];
      setDiscoveredPages(list);
      if (list.length === 0) {
        setFbStatusMsg({
          type: "error",
          text: "No Facebook Pages returned for this token. Ensure pages_show_list & pages_manage_posts permissions are enabled.",
        });
      } else {
        onToast(`Found ${list.length} Facebook Page${list.length > 1 ? "s" : ""}`);
      }
    } catch (err: unknown) {
      setFbStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Could not discover Pages.",
      });
    } finally {
      setDiscoveringPages(false);
    }
  };

  const handleTestFbConnection = async () => {
    setFbStatusMsg(null);
    setFbActionLoading(true);
    try {
      const resp = await adminFetch<AdminFacebookSummary>("/api/admin/facebook/test", {
        method: "POST",
      });
      if (!resp.ok) {
        throw new Error(resp.data?.error || "Connection test failed.");
      }
      setFbSummary(resp.data);
      onFacebookConfigChanged(Boolean(resp.data.configured));
      setFbStatusMsg({
        type: "success",
        text: `Verified live connection to ${resp.data.connectedPageName || resp.data.pageId}.`,
      });
      void loadRecentFbPosts();
    } catch (err: unknown) {
      setFbStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Test connection failed.",
      });
    } finally {
      setFbActionLoading(false);
    }
  };

  const handleDisconnectAdminFb = async () => {
    setFbStatusMsg(null);
    setFbActionLoading(true);
    try {
      const resp = await adminFetch<AdminFacebookSummary>("/api/admin/facebook", {
        method: "DELETE",
      });
      if (!resp.ok) {
        throw new Error(resp.data?.error || "Could not clear Admin Facebook settings.");
      }
      setFbSummary(resp.data);
      setPageIdInput(resp.data.pageId || "");
      setTokenInput("");
      setRecentPosts([]);
      onFacebookConfigChanged(Boolean(resp.data.configured));
      setFbStatusMsg({
        type: "success",
        text: resp.data.configured
          ? "Cleared Admin credentials. Reverted to Environment Secrets."
          : "Facebook Page disconnected.",
      });
      onToast("Admin Facebook credentials cleared");
    } catch (err: unknown) {
      setFbStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Disconnect failed.",
      });
    } finally {
      setFbActionLoading(false);
    }
  };

  const handleSaveStudioDefaults = async (overrideConfig?: StudioGlobalConfig) => {
    const payload: StudioGlobalConfig = overrideConfig ?? {
      ...draftConfig,
      autoPostEnabled,
    };
    setSavingSettings(true);
    try {
      const resp = await adminFetch<{ studioConfig?: StudioGlobalConfig }>("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!resp.ok || !resp.data.studioConfig) {
        throw new Error(resp.data?.error || "Failed to save studio settings.");
      }
      setDraftConfig(resp.data.studioConfig);
      onStudioConfigChange(resp.data.studioConfig);
      onToast("Studio & Admin controls saved");
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearCaches = async () => {
    onClearAutoPostHistory();
    const resp = await adminFetch<{ success?: boolean }>("/api/admin/cache/clear", {
      method: "POST",
    });
    if (resp.ok) {
      onToast("Cleared Auto-Post duplicate list & server news cache");
    }
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasscode.trim().length < 6) {
      onToast("New passcode must be at least 6 characters.");
      return;
    }
    setChangingPasscode(true);
    try {
      const resp = await adminFetch<{ success?: boolean }>("/api/admin/auth/change-passcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPasscode: currentPasscode.trim(),
          newPasscode: newPasscode.trim(),
        }),
      });
      if (!resp.ok) {
        throw new Error(resp.data?.error || "Could not update passcode.");
      }
      setCurrentPasscode("");
      setNewPasscode("");
      onToast("Admin passcode updated");
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : "Passcode update failed.");
    } finally {
      setChangingPasscode(false);
    }
  };

  const handleDownloadGitHubZip = async () => {
    if (!adminSessionToken) return;
    setDownloadingZip(true);
    try {
      const resp = await fetch("/api/admin/export-github-zip", {
        headers: { Authorization: `Bearer ${adminSessionToken}` },
      });

      if (resp.status === 401) {
        onAdminSessionChange(null);
        throw new Error("Admin session expired. Please unlock Admin Panel again.");
      }
      if (!resp.ok) {
        const errPayload = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload?.error || "Could not generate GitHub ZIP archive.");
      }

      const fileCount = resp.headers.get("X-Export-File-Count");
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = "viralnews-studio-github.zip";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);

      const kb = Math.max(1, Math.round(blob.size / 1024));
      onToast(
        fileCount
          ? `Downloaded GitHub ZIP (${fileCount} files · ${kb} KB)`
          : `Downloaded GitHub ZIP (${kb} KB)`
      );
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : "ZIP download failed.");
    } finally {
      setDownloadingZip(false);
    }
  };

  const buildGitPushCommands = () => {
    const cleanRepo = githubRepoUrl.trim();
    const safeRemote =
      /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/.test(cleanRepo)
        ? cleanRepo.endsWith(".git")
          ? cleanRepo
          : `${cleanRepo.replace(/\/+$/, "")}.git`
        : "https://github.com/YOUR_USERNAME/viralnews-studio.git";

    return [
      "git init",
      "git add .",
      'git commit -m "Initial commit: ViralNews Studio AI"',
      "git branch -M main",
      `git remote add origin ${safeRemote}`,
      "git push -u origin main",
    ].join("\n");
  };

  const handleCopyGitCommands = async () => {
    try {
      await navigator.clipboard.writeText(buildGitPushCommands());
      setCopiedGitCmds(true);
      onToast("GitHub push commands copied");
      window.setTimeout(() => setCopiedGitCmds(false), 2000);
    } catch {
      onToast("Could not access clipboard. Select and copy manually.");
    }
  };

  const sanitizedApkUrl = /^https:\/\/[A-Za-z0-9.-]+/.test(apkAppUrl.trim())
    ? apkAppUrl.trim().replace(/\/+$/, "")
    : typeof window !== "undefined"
      ? window.location.origin
      : "";

  const pwaBuilderUrl = `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(sanitizedApkUrl)}`;

  const handleCopyApkUrl = async () => {
    try {
      await navigator.clipboard.writeText(sanitizedApkUrl);
      setCopiedApkUrl(true);
      onToast("App URL copied for PWABuilder / GitHub APK");
      window.setTimeout(() => setCopiedApkUrl(false), 2000);
    } catch {
      onToast("Could not copy URL.");
    }
  };

  // Loading auth gate
  if (authLoading) {
    return (
      <section className="mx-auto max-w-lg rounded-2xl border border-[#1E2636] bg-[#111620] p-6 text-center">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#FACC15]" aria-hidden="true" />
        <p className="mt-3 text-sm text-[#94A3B8]">Checking Admin Panel security status...</p>
      </section>
    );
  }

  // First-run Admin Setup OR Passcode Unlock Gate
  if (!adminSessionToken) {
    return (
      <section className="mx-auto max-w-lg rounded-2xl border border-[#1E2636] bg-[#111620] p-6 sm:p-7">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#DC2626]/15 text-[#EF4444]">
            {authConfigured ? (
              <Lock className="h-5 w-5" aria-hidden="true" />
            ) : (
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
              {authConfigured ? "Unlock Admin Panel" : "Setup Admin Passcode"}
            </h1>
            <p className="text-xs text-[#94A3B8]">
              {authConfigured
                ? "Enter your Admin Passcode to manage Facebook Page ID, Token & Studio controls."
                : "Create an Admin Passcode (6+ chars) to secure Facebook Page credentials and automation controls."}
            </p>
          </div>
        </div>

        <form
          onSubmit={authConfigured ? handleLoginAdmin : handleBootstrapAdmin}
          className="mt-6 space-y-4"
        >
          <div>
            <label htmlFor="admin-passcode-input" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              {authConfigured ? "Admin Passcode" : "Create Admin Passcode (min 6 characters)"}
            </label>
            <input
              id="admin-passcode-input"
              type="password"
              autoComplete={authConfigured ? "current-password" : "new-password"}
              value={passcodeInput}
              onChange={(e) => {
                setPasscodeInput(e.target.value);
                if (authError) setAuthError(null);
              }}
              placeholder="••••••••"
              className="h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3.5 text-sm text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
            />
          </div>

          {!authConfigured && (
            <div>
              <label htmlFor="admin-passcode-confirm" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                Confirm Passcode
              </label>
              <input
                id="admin-passcode-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPasscodeInput}
                onChange={(e) => {
                  setConfirmPasscodeInput(e.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="••••••••"
                className="h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3.5 text-sm text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
              />
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-3 text-xs text-[#FCA5A5]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmittingAuth}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC2626] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60"
          >
            {isSubmittingAuth ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Unlock className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{authConfigured ? "Unlock Admin Panel" : "Create Passcode & Open Admin"}</span>
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Admin Control Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Admin Control Center
          </h1>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Manage Facebook Page ID, encrypted Access Token, Auto-Post automation, and global studio defaults from one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadAdminOverview()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2A364F] bg-[#161E2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E293E] whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sync State</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onAdminSessionChange(null);
              onToast("Admin Panel locked");
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/12 px-3.5 py-2 text-xs font-semibold text-[#FCA5A5] hover:bg-[#DC2626]/20 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lock Admin</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Admin Console */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Facebook Page Credentials, Discovery & Live Feed */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white sm:text-lg">
                  Facebook Page Connection
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Tokens are encrypted server-side and auto-upgraded to Page Access Tokens.
                </p>
              </div>
              <span
                className={`text-xs font-bold ${
                  fbSummary?.configured ? "text-[#34D399]" : "text-[#FACC15]"
                }`}
              >
                {fbSummary?.configured
                  ? fbSummary.source === "admin"
                    ? "Connected · Admin Vault"
                    : "Connected · Secrets"
                  : "Not Connected"}
              </span>
            </div>

            {/* Active Connected Facebook Page Card */}
            {fbSummary?.configured && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#10B981]/30 bg-[#0B0F17] p-4">
                <div className="flex items-center gap-3 min-w-0">
                  {fbSummary.connectedPagePicture ? (
                    <img
                      src={fbSummary.connectedPagePicture}
                      alt={fbSummary.connectedPageName || "Facebook Page"}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 shrink-0 rounded-full border border-[#242E42] object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#1877F2]/20 text-[#60A5FA]">
                      <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-white">
                      {fbSummary.connectedPageName || `Facebook Page ${fbSummary.pageId}`}
                    </div>
                    <div className="font-mono-num flex flex-wrap items-center gap-1.5 text-[11px] text-[#94A3B8]">
                      <span>ID: {fbSummary.pageId}</span>
                      {fbSummary.connectedPageFollowers !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{fbSummary.connectedPageFollowers.toLocaleString("en-IN")} followers</span>
                        </>
                      )}
                      {fbSummary.tokenPreview && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Token: {fbSummary.tokenPreview}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={fbActionLoading}
                    onClick={() => void handleTestFbConnection()}
                    className="min-h-[38px] rounded-lg border border-[#2A364F] bg-[#161E2E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293E] disabled:opacity-60 whitespace-nowrap"
                  >
                    Test Live
                  </button>
                  {fbSummary.source === "admin" && (
                    <button
                      type="button"
                      disabled={fbActionLoading}
                      onClick={() => void handleDisconnectAdminFb()}
                      className="min-h-[38px] rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-1.5 text-xs font-semibold text-[#FCA5A5] hover:bg-[#DC2626]/20 disabled:opacity-60 whitespace-nowrap"
                    >
                      Disconnect
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Page ID & Token Inputs */}
            <form onSubmit={handleSaveFacebook} className="mt-5 space-y-4">
              <div>
                <label htmlFor="admin-fb-page-id" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                  Facebook Page ID (Numeric)
                </label>
                <input
                  id="admin-fb-page-id"
                  type="text"
                  inputMode="numeric"
                  value={pageIdInput}
                  onChange={(e) => setPageIdInput(e.target.value)}
                  placeholder="e.g. 102938475612345"
                  className="font-mono-num h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3.5 text-sm text-white placeholder-[#475569] focus:border-[#1877F2] focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="admin-fb-token" className="text-xs font-semibold text-[#CBD5E1]">
                    Facebook Page / User Access Token
                  </label>
                  {fbSummary?.tokenPreview && (
                    <span className="font-mono-num text-[11px] text-[#64748B]">
                      Saved: {fbSummary.tokenPreview}
                    </span>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    id="admin-fb-token"
                    type={showTokenText ? "text" : "password"}
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={
                      fbSummary?.configured
                        ? "Leave empty to keep existing saved token, or paste new EAA... token"
                        : "Paste Meta Graph API Token (EAA...)"
                    }
                    className="font-mono-num h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] pl-3.5 pr-11 text-sm text-white placeholder-[#475569] focus:border-[#1877F2] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTokenText((prev) => !prev)}
                    aria-label={showTokenText ? "Hide token" : "Show token"}
                    className="absolute right-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:text-white"
                  >
                    {showTokenText ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {fbStatusMsg && (
                <div
                  role={fbStatusMsg.type === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2 rounded-xl border p-3.5 text-xs leading-relaxed ${
                    fbStatusMsg.type === "success"
                      ? "border-[#10B981]/40 bg-[#10B981]/10 text-[#A7F3D0]"
                      : "border-[#DC2626]/40 bg-[#DC2626]/10 text-[#FCA5A5]"
                  }`}
                >
                  {fbStatusMsg.type === "success" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
                  )}
                  <span>{fbStatusMsg.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="submit"
                  disabled={fbActionLoading}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#166FE5] disabled:opacity-60 whitespace-nowrap"
                >
                  {fbActionLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Verify &amp; Save Page</span>
                </button>

                <button
                  type="button"
                  disabled={discoveringPages}
                  onClick={() => void handleDiscoverPages()}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#2A364F] bg-[#161E2E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E293E] disabled:opacity-60 whitespace-nowrap"
                >
                  {discoveringPages ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Find My Pages</span>
                </button>
              </div>
            </form>

            {/* Discovered Pages Picker */}
            {discoveredPages.length > 0 && (
              <div className="mt-5 border-t border-[#1E2636] pt-4">
                <h3 className="mb-2.5 text-xs font-bold text-[#CBD5E1]">
                  Select a Managed Page ({discoveredPages.length})
                </h3>
                <div className="space-y-2">
                  {discoveredPages.map((pg) => (
                    <div
                      key={pg.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#1E2636] bg-[#0B0F17] p-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {pg.pictureUrl ? (
                          <img
                            src={pg.pictureUrl}
                            alt={pg.name}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 rounded-full object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#161E2E] text-[#94A3B8]">
                            <ImageIcon className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">{pg.name}</div>
                          <div className="font-mono-num text-[11px] text-[#94A3B8]">
                            {pg.id}
                            {pg.category ? ` · ${pg.category}` : ""}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPageIdInput(pg.id);
                          setDraftConfig((prev) => ({ ...prev, pageName: pg.name.slice(0, 40) }));
                          onToast(`Selected Page ID ${pg.id} — click Verify & Save Page`);
                        }}
                        className="min-h-[36px] rounded-lg bg-[#EAB308] px-3 py-1.5 text-xs font-bold text-[#090C11] hover:bg-[#FACC15] whitespace-nowrap shrink-0"
                      >
                        Use Page
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Live Recent Facebook Posts Monitor */}
          <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">Recent Page Posts</h2>
                <p className="text-xs text-[#94A3B8]">
                  Live feed directly from your connected Facebook Page.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingPosts || !fbSummary?.configured}
                onClick={() => void loadRecentFbPosts()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2A364F] bg-[#161E2E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293E] disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingPosts ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>

            {!fbSummary?.configured ? (
              <p className="rounded-xl border border-dashed border-[#242E42] bg-[#0B0F17]/60 p-5 text-center text-xs text-[#94A3B8]">
                Connect a Facebook Page above to view your live published posts.
              </p>
            ) : loadingPosts ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-16 animate-pulse rounded-xl border border-[#1E2636] bg-[#0B0F17]"
                  />
                ))}
              </div>
            ) : recentPosts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#242E42] bg-[#0B0F17]/60 p-5 text-center text-xs text-[#94A3B8]">
                No recent posts returned for this Page yet.
              </p>
            ) : (
              <div className="divide-y divide-[#1E2636]">
                {recentPosts.map((post) => {
                  const dateLabel = post.createdTime
                    ? new Intl.DateTimeFormat("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      }).format(new Date(post.createdTime))
                    : "Recent";
                  return (
                    <div key={post.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                      {post.imageUrl ? (
                        <img
                          src={post.imageUrl}
                          alt="Published news card"
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 shrink-0 rounded-lg border border-[#242E42] object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[#242E42] bg-[#0B0F17] text-[#64748B]">
                          <ImageIcon className="h-5 w-5" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-devanagari line-clamp-2 text-xs font-medium leading-relaxed text-[#E2E8F0]">
                          {post.message}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                          <span className="font-mono-num">{dateLabel}</span>
                          {post.permalinkUrl && (
                            <>
                              <span aria-hidden="true">·</span>
                              <a
                                href={post.permalinkUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#60A5FA] hover:underline"
                              >
                                <span>Open Post</span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Auto-Post Remote Control, Studio Defaults & Passcode */}
        <div className="space-y-6 lg:col-span-5">
          {/* Auto-Post Remote Controller */}
          <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
            <h2 className="text-base font-bold text-white">Auto-Post Scheduler Control</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Start, stop, or immediately trigger automated news posting across the studio.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const next = !autoPostEnabled;
                  onToggleAutoPost(next);
                  void handleSaveStudioDefaults({ ...draftConfig, autoPostEnabled: next });
                }}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                  autoPostEnabled
                    ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                    : "bg-[#10B981] text-[#052E16] hover:bg-[#34D399]"
                }`}
              >
                {autoPostEnabled ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Stop Auto-Post</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Start Auto-Post</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={autoPostRunning}
                onClick={onTriggerAutoPostNow}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#2A364F] bg-[#161E2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293E] disabled:opacity-60 whitespace-nowrap"
              >
                {autoPostRunning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Zap className="h-3.5 w-3.5 text-[#FACC15]" aria-hidden="true" />
                )}
                <span>{autoPostRunning ? "Running..." : "Post Now"}</span>
              </button>
            </div>

            {autoPostRunning && autoPostStage && (
              <p className="mt-3 text-xs font-medium text-[#FDE047]">{autoPostStage}</p>
            )}

            <div className="mt-4 space-y-3 border-t border-[#1E2636] pt-4">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                  Auto-Post Interval
                </span>
                <div className="grid grid-cols-4 gap-1 rounded-lg border border-[#1E2636] bg-[#0B0F17] p-1">
                  {INTERVAL_OPTIONS.map((opt) => (
                    <button
                      key={opt.minutes}
                      type="button"
                      onClick={() =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          autoPostIntervalMinutes: opt.minutes,
                        }))
                      }
                      className={`min-h-[36px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        draftConfig.autoPostIntervalMinutes === opt.minutes
                          ? "bg-[#DC2626] text-white"
                          : "text-[#94A3B8] hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleClearCaches()}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-xs font-semibold text-[#CBD5E1] hover:border-[#334155] hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Duplicate Filter &amp; News Cache</span>
              </button>
            </div>
          </section>

          {/* Studio & Global Defaults */}
          <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
            <h2 className="text-base font-bold text-white">Studio &amp; Content Controls</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Control default branding, region, script, card style, and feed refresh globally.
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="admin-page-name" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                  Brand / News Page Name
                </label>
                <input
                  id="admin-page-name"
                  type="text"
                  maxLength={40}
                  value={draftConfig.pageName}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({ ...prev, pageName: e.target.value }))
                  }
                  className="h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3.5 text-sm font-semibold text-white focus:border-[#EF4444] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="admin-default-region" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                    Default News Region
                  </label>
                  <select
                    id="admin-default-region"
                    value={draftConfig.defaultRegion}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        defaultRegion: e.target.value as LiveNewsRegion,
                      }))
                    }
                    className="h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 text-xs font-semibold text-white focus:border-[#EF4444] focus:outline-none"
                  >
                    {LIVE_NEWS_REGIONS.map((reg) => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                    Default Language
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#1E2636] bg-[#0B0F17] p-1">
                    {(["hindi", "hinglish"] as OutputLanguage[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() =>
                          setDraftConfig((prev) => ({ ...prev, defaultLanguage: lang }))
                        }
                        className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          draftConfig.defaultLanguage === lang
                            ? "bg-[#EAB308] text-[#090C11]"
                            : "text-[#94A3B8] hover:text-white"
                        }`}
                      >
                        {lang === "hindi" ? "हिन्दी" : "Hinglish"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                    Default Card Layout
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#1E2636] bg-[#0B0F17] p-1">
                    {(
                      [
                        { id: "split", label: "Photo Frame" },
                        { id: "overlay", label: "Full Overlay" },
                      ] as Array<{ id: CardLayoutMode; label: string }>
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() =>
                          setDraftConfig((prev) => ({ ...prev, defaultCardLayout: mode.id }))
                        }
                        className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                          draftConfig.defaultCardLayout === mode.id
                            ? "bg-[#DC2626] text-white"
                            : "text-[#94A3B8] hover:text-white"
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="admin-default-theme" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                    Default Theme Color
                  </label>
                  <select
                    id="admin-default-theme"
                    value={draftConfig.defaultThemeId}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        defaultThemeId: e.target.value as ThemePresetId,
                      }))
                    }
                    className="h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 text-xs font-semibold text-white focus:border-[#EF4444] focus:outline-none"
                  >
                    {THEME_PRESETS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  aria-pressed={draftConfig.showWatermark}
                  onClick={() =>
                    setDraftConfig((prev) => ({ ...prev, showWatermark: !prev.showWatermark }))
                  }
                  className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    draftConfig.showWatermark
                      ? "border-[#EAB308]/45 bg-[#EAB308]/12 text-[#FACC15]"
                      : "border-[#242E42] bg-[#0B0F17] text-[#94A3B8]"
                  }`}
                >
                  Watermark: {draftConfig.showWatermark ? "On" : "Off"}
                </button>

                <button
                  type="button"
                  aria-pressed={draftConfig.liveFeedAutoRefresh}
                  onClick={() =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      liveFeedAutoRefresh: !prev.liveFeedAutoRefresh,
                    }))
                  }
                  className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    draftConfig.liveFeedAutoRefresh
                      ? "border-[#10B981]/45 bg-[#10B981]/12 text-[#6EE7B7]"
                      : "border-[#242E42] bg-[#0B0F17] text-[#94A3B8]"
                  }`}
                >
                  News Feed Sync: {draftConfig.liveFeedAutoRefresh ? "10m" : "Off"}
                </button>
              </div>

              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSaveStudioDefaults()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#EAB308] px-4 py-2.5 text-sm font-bold text-[#090C11] transition-colors hover:bg-[#FACC15] disabled:opacity-60"
              >
                {savingSettings && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{savingSettings ? "Saving..." : "Apply & Save All Controls"}</span>
              </button>
            </div>
          </section>

          {/* GitHub Download & Repository Export */}
          <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#161E2E] text-white">
                  <Github className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">GitHub Download &amp; Export</h2>
                  <p className="text-xs text-[#94A3B8]">
                    Clean source code ZIP ready for GitHub (secrets &amp; tokens automatically excluded).
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={downloadingZip}
                  onClick={() => void handleDownloadGitHubZip()}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap"
                >
                  {downloadingZip ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{downloadingZip ? "Building ZIP..." : "Download GitHub ZIP"}</span>
                </button>

                <a
                  href="https://github.com/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#2A364F] bg-[#161E2E] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E293E] whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create GitHub Repo</span>
                </a>
              </div>

              <div>
                <label htmlFor="admin-github-repo-url" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                  Optional GitHub Repository URL (for Git Push Commands)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="admin-github-repo-url"
                    type="url"
                    value={githubRepoUrl}
                    onChange={(e) => setGithubRepoUrl(e.target.value)}
                    placeholder="https://github.com/username/viralnews-studio"
                    className="h-10 flex-1 rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 text-xs text-white placeholder-[#475569] focus:border-[#3B82F6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyGitCommands()}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#2A364F] bg-[#161E2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E293E] whitespace-nowrap"
                  >
                    {copiedGitCmds ? (
                      <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedGitCmds ? "Copied Commands" : "Copy Git Push"}</span>
                  </button>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-[#64748B]">
                Includes <span className="text-[#CBD5E1]">src/</span>,{" "}
                <span className="text-[#CBD5E1]">server.ts</span>,{" "}
                <span className="text-[#CBD5E1]">package.json</span>,{" "}
                <span className="text-[#CBD5E1]">.gitignore</span>,{" "}
                <span className="text-[#CBD5E1]">.env.example</span>,{" "}
                <span className="text-[#CBD5E1]">.github/workflows/build-android-apk.yml</span>, and{" "}
                <span className="text-[#CBD5E1]">README.md</span>. Excludes{" "}
                <span className="text-[#CBD5E1]">node_modules/</span>,{" "}
                <span className="text-[#CBD5E1]">.env</span>, and encrypted vault tokens.
              </p>
            </div>
          </section>

          {/* Android APK & Mobile App Builder */}
          <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#10B981]/15 text-[#34D399]">
                <Smartphone className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Android APK &amp; Mobile App</h2>
                <p className="text-xs text-[#94A3B8]">
                  Install directly on Android or generate a real downloadable .apk file.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="admin-apk-app-url" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                  Live App URL (Use Shared App URL for public APK)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="admin-apk-app-url"
                    type="url"
                    value={apkAppUrl}
                    onChange={(e) => setApkAppUrl(e.target.value)}
                    placeholder="https://ais-pre-....run.app"
                    className="h-10 flex-1 rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 text-xs text-white placeholder-[#475569] focus:border-[#10B981] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyApkUrl()}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#2A364F] bg-[#161E2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E293E] whitespace-nowrap"
                  >
                    {copiedApkUrl ? (
                      <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedApkUrl ? "Copied URL" : "Copy URL"}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <a
                  href={pwaBuilderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs font-bold text-[#052E16] transition-colors hover:bg-[#34D399] whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Build APK via PWABuilder</span>
                </a>

                <button
                  type="button"
                  disabled={downloadingZip}
                  onClick={() => void handleDownloadGitHubZip()}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#2A364F] bg-[#161E2E] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E293E] disabled:opacity-60 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download GitHub APK ZIP</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1E2636] bg-[#0B0F17] p-3">
                <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                  <strong className="text-white">3 Ways to Get APK:</strong> (1) Tap{" "}
                  <span className="text-[#34D399]">Install App</span> or Chrome ⋮ → Add to Home
                  Screen for instant Android app, (2) paste your Shared App URL in{" "}
                  <span className="text-[#34D399]">PWABuilder</span> to download a signed{" "}
                  <span className="text-white">.apk</span> in 1 min, or (3) push the{" "}
                  <span className="text-white">GitHub ZIP</span> to auto-build{" "}
                  <span className="text-white">ViralNews-Studio.apk</span> via GitHub Actions.
                </p>
                <PWAInstallButton />
              </div>
            </div>
          </section>

          {/* Admin Passcode Management */}
          {!envPasscodeActive && (
            <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
              <h2 className="text-base font-bold text-white">Change Admin Passcode</h2>
              <form onSubmit={handleChangePasscode} className="mt-3 space-y-3">
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPasscode}
                  onChange={(e) => setCurrentPasscode(e.target.value)}
                  placeholder="Current passcode"
                  className="h-10 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 text-xs text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
                />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="New passcode (min 6 chars)"
                  className="h-10 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 text-xs text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={changingPasscode}
                  className="min-h-[40px] w-full rounded-xl border border-[#2A364F] bg-[#161E2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293E] disabled:opacity-60"
                >
                  {changingPasscode ? "Updating..." : "Update Passcode"}
                </button>
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
