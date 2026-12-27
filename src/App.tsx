import {
  Cloud,
  Database,
  LogIn,
  LogOut,
  Languages,
  Shield,
  UserRoundCheck,
  UserRound,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge, Button, Input, NativeSelect } from "./components/ui";
import { WorldClocks } from "./components/WorldClocks";
import { PlayerEditor } from "./features/players/PlayerEditor";
import { usePlannerStore } from "./store/usePlannerStore";
import type { Player } from "./types";
import { formatPower } from "./utils/format";
import { BattleMap } from "./features/battle-map/BattleMap";
import {
  initialModule,
  moduleUrl,
  PLANNER_MODULES,
  type PlannerModuleId,
} from "./app/moduleRegistry";
import { AllianceHub } from "./features/alliance/AllianceHub";
import { OfficerNotes } from "./features/officer-notes/OfficerNotes";
import { officerNotesAccess } from "./features/officer-notes/permissions";
import { StateHub } from "./features/state/StateHub";
import { MemberProfile } from "./features/profile/MemberProfile";
import { applySiteLocale, readSiteLocale, SITE_LOCALES, type SiteLocale } from "./i18n/siteLocale";
import { installSiteTranslations } from "./i18n/siteTranslations";
import "./features/profile/profile-nav.css";
import {
  applyCloudSnapshot,
  applyPublicState,
  collectCloudSnapshot,
  fetchCloudState,
  fetchPublicState,
  loginWithUid,
  saveCloudState,
  validateCloudSession,
  type CloudRole,
  type CloudSnapshot,
} from "./cloud/cloudClient";

type CloudAccess = {
  loading: boolean;
  entered: boolean;
  submitting: boolean;
  role: CloudRole;
  label: string;
  token: string;
  revision: number;
  hasData: boolean;
  error: string | null;
};

const authKeys = [
  "kvi-cloud-token",
  "kvi-cloud-role",
  "kvi-cloud-label",
  "kvi-cloud-user-uid",
  "kvi-cloud-remember",
  "kvi-officer-player-id",
] as const;
const readAuth = (key: (typeof authKeys)[number]) =>
  localStorage.getItem(key) ?? sessionStorage.getItem(key);
const clearAuth = (keys: readonly (typeof authKeys)[number][] = authKeys) =>
  keys.forEach((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });
const currentAuthStorage = (): Storage =>
  localStorage.getItem("kvi-cloud-remember") === "true" ||
  Boolean(localStorage.getItem("kvi-cloud-token"))
    ? localStorage
    : sessionStorage;

export default function App() {
  const [siteLocale, setSiteLocale] = useState<SiteLocale>(readSiteLocale);
  const initialize = usePlannerStore((s) => s.initialize);
  const loaded = usePlannerStore((s) => s.loaded);
  const canEdit = usePlannerStore((s) => s.cloudCanEdit);
  const setCloudCanEdit = usePlannerStore((s) => s.setCloudCanEdit);
  const error = usePlannerStore((s) => s.error);
  const setError = usePlannerStore((s) => s.setError);
  const players = usePlannerStore((s) => s.players);
  const savePlayer = usePlannerStore((s) => s.savePlayer);
  const [activeModule, setActiveModule] = useState<PlannerModuleId | "member-profile">(() =>
    initialModule(window.location.search),
  );
  const [profileUid, setProfileUid] = useState("");
  const [editor, setEditor] = useState<Player | null | undefined>(undefined);
  const [gameDataOpen, setGameDataOpen] = useState(false);
  const [cloudSaveStatus, setCloudSaveStatus] = useState<"pending" | "saved" | "failed">();
  const [officerPlayerId, setOfficerPlayerId] = useState(
    () => readAuth("kvi-officer-player-id") ?? "",
  );
  const [cloud, setCloud] = useState<CloudAccess>({
    loading: true,
    entered: false,
    submitting: false,
    role: "viewer",
    label: "Visitor",
    token: "",
    revision: 0,
    hasData: false,
    error: null,
  });
  const notesAccess = officerNotesAccess(cloud.role, Boolean(cloud.token));
  const localSnapshotRef = useRef<CloudSnapshot | null>(null);
  const revisionRef = useRef(0);
  const openModule = (id: PlannerModuleId) => {
    setActiveModule(id);
    window.history.replaceState({}, "", moduleUrl());
  };
  useEffect(() => {
    window.history.replaceState({}, "", moduleUrl());
  }, []);
  useEffect(() => {
    applySiteLocale(siteLocale);
    return installSiteTranslations(siteLocale);
  }, [siteLocale]);
  useEffect(() => {
    void initialize();
  }, [initialize]);
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    void (async () => {
      try {
        const local = await collectCloudSnapshot();
        localSnapshotRef.current = local;
        const token = readAuth("kvi-cloud-token") ?? "",
          storedRole = readAuth("kvi-cloud-role") as CloudRole | null,
          label = readAuth("kvi-cloud-label") ?? "Alliance member";
        if (
          token &&
          (storedRole === "member" ||
            storedRole === "r4" ||
            storedRole === "r5")
        ) {
          const session = await validateCloudSession(token),
            remote = await fetchCloudState(token),
            editable = session.role === "r4" || session.role === "r5";
          if (remote.state) await applyCloudSnapshot(remote.state);
          setCloudCanEdit(editable);
          revisionRef.current = remote.revision;
          let revision = remote.revision,
            hasData = Boolean(remote.state);
          if (editable && !remote.state) {
            const saved = await saveCloudState(token, local, revision);
            revision = saved.revision;
            revisionRef.current = revision;
            hasData = true;
          }
          if (live)
            setCloud({
              loading: false,
              entered: true,
              submitting: false,
              role: session.role,
              label,
              token,
              revision,
              hasData,
              error: null,
            });
        } else {
          const publicState = await fetchPublicState();
          await applyPublicState(publicState.stateSnapshots);
          setCloudCanEdit(false);
          if (live)
            setCloud({
              loading: false,
              entered: false,
              submitting: false,
              role: "viewer",
              label: "Visitor",
              token: "",
              revision: 0,
              hasData: publicState.stateSnapshots.length > 0,
              error: null,
            });
        }
      } catch (err) {
        const status = (err as { status?: number } | null)?.status;
        if (status === 401 || status === 403)
          clearAuth(["kvi-cloud-token", "kvi-cloud-role", "kvi-cloud-label"]);
        setCloudCanEdit(false);
        let hasData = false;
        if (status === 401 || status === 403) {
          try {
            const publicState = await fetchPublicState();
            await applyPublicState(publicState.stateSnapshots);
            hasData = publicState.stateSnapshots.length > 0;
          } catch {
            // The original session error is shown below.
          }
        }
        if (live)
          setCloud((value) => ({
            ...value,
            loading: false,
            entered: false,
            role: "viewer",
            token: "",
            hasData,
            error:
              err instanceof Error
                ? err.message
                : "Cloud service is unavailable.",
          }));
      }
    })();
    return () => {
      live = false;
    };
  }, [loaded, setCloudCanEdit]);
  useEffect(() => {
    if (!canEdit || !cloud.token) return;
    setCloudSaveStatus(undefined);
    let active = true;
    let timer: number | undefined;
    let saving = false;
    let pending = false;
    let changeNumber = 0;
    const flushSave = async () => {
      if (saving) return;
      saving = true;
      try {
        while (pending && active) {
          pending = false;
          const savingChange = changeNumber;
          const snapshot = await collectCloudSnapshot();
          if (!active) return;
          const result = await saveCloudState(
            cloud.token,
            snapshot,
            revisionRef.current,
          );
          if (!active) return;
          revisionRef.current = result.revision;
          if (savingChange === changeNumber) setCloudSaveStatus("saved");
          setCloud((value) => ({
            ...value,
            revision: result.revision,
            hasData: true,
            error: null,
          }));
        }
      } catch (err) {
        if (!active) return;
        pending = false;
        setCloudSaveStatus("failed");
        const message = (err as { status?: number })?.status === 413
          ? "Cloud save failed. The workspace is too large. Your changes are saved in this browser."
          : err instanceof Error ? err.message : "Cloud save failed.";
        setCloud((value) => ({ ...value, error: message }));
        setError(message);
      } finally {
        saving = false;
      }
    };
    const save = () => {
      changeNumber++;
      setCloudSaveStatus("pending");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        pending = true;
        void flushSave();
      }, 350);
    };
    window.addEventListener("planner-local-change", save);
    return () => {
      active = false;
      window.removeEventListener("planner-local-change", save);
      window.clearTimeout(timer);
    };
  }, [canEdit, cloud.token, setError]);
  const login = async (uid: string, remember: boolean) => {
    setCloud((value) => ({ ...value, submitting: true, error: null }));
    try {
      const auth = await loginWithUid(uid),
        remote = await fetchCloudState(auth.token),
        editable = auth.role === "r4" || auth.role === "r5";
      if (remote.state) await applyCloudSnapshot(remote.state);
      clearAuth();
      setOfficerPlayerId("");
      const authStorage = remember ? localStorage : sessionStorage;
      authStorage.setItem("kvi-cloud-token", auth.token);
      authStorage.setItem("kvi-cloud-role", auth.role);
      authStorage.setItem("kvi-cloud-label", auth.label);
      authStorage.setItem("kvi-cloud-user-uid", uid);
      authStorage.setItem("kvi-cloud-remember", String(remember));
      const member = usePlannerStore
        .getState()
        .players.find((player) => player.uid === uid || player.id === uid);
      if (editable && member) {
        authStorage.setItem("kvi-officer-player-id", member.id);
        setOfficerPlayerId(member.id);
      }
      setCloudCanEdit(editable);
      revisionRef.current = remote.revision;
      let revision = remote.revision,
        hasData = Boolean(remote.state);
      if (editable && !hasData && localSnapshotRef.current) {
        const saved = await saveCloudState(
          auth.token,
          localSnapshotRef.current,
          revision,
        );
        revision = saved.revision;
        revisionRef.current = revision;
        hasData = true;
      }
      setCloud({
        loading: false,
        entered: true,
        submitting: false,
        role: auth.role,
        label: auth.label,
        token: auth.token,
        revision,
        hasData,
        error: null,
      });
    } catch (err) {
      setCloud((value) => ({
        ...value,
        submitting: false,
        error: err instanceof Error ? err.message : "Sign in failed.",
      }));
    }
  };
  const enterViewer = () => {
    setCloudCanEdit(false);
    openModule("state");
    setCloud((value) => ({
      ...value,
      entered: true,
      role: "viewer",
      label: "Visitor",
      token: "",
      error: null,
    }));
  };
  const logout = () => {
    const rememberedUid =
      localStorage.getItem("kvi-cloud-remember") === "true"
        ? localStorage.getItem("kvi-cloud-user-uid")
        : null;
    clearAuth();
    if (rememberedUid) {
      localStorage.setItem("kvi-cloud-user-uid", rememberedUid);
      localStorage.setItem("kvi-cloud-remember", "true");
    }
    setOfficerPlayerId("");
    setCloudCanEdit(false);
    setCloud((value) => ({
      ...value,
      loading: Boolean(value.token),
      entered: false,
      role: "viewer",
      label: "Visitor",
      token: "",
      error: null,
    }));
    if (!cloud.token) return;
    void (async () => {
      let hasData = false;
      let error: string | null = null;
      try {
        const publicState = await fetchPublicState();
        await applyPublicState(publicState.stateSnapshots);
        hasData = publicState.stateSnapshots.length > 0;
      } catch {
        error = "Public State data could not be loaded.";
        try {
          await applyPublicState([]);
        } catch {
          error = "Public State data could not be loaded and the local cache could not be cleared.";
        }
      }
      setCloud((value) => ({ ...value, loading: false, hasData, error }));
    })();
  };
  const selectOfficerPlayer = (playerId: string) => {
    currentAuthStorage().setItem("kvi-officer-player-id", playerId);
    setOfficerPlayerId(playerId);
  };
  useEffect(() => {
    if (!canEdit) return;
    const loginUid = readAuth("kvi-cloud-user-uid");
    if (!loginUid) return;
    const member = players.find(
      (player) => player.uid === loginUid || player.id === loginUid,
    );
    if (member && member.id !== officerPlayerId) {
      currentAuthStorage().setItem("kvi-officer-player-id", member.id);
      setOfficerPlayerId(member.id);
    }
  }, [canEdit, officerPlayerId, players]);
  if (!loaded || cloud.loading)
    return (
      <div className="splash">
        <div className="brand-mark">
          <Shield />
        </div>
        <h1>Preparing the war room</h1>
        <span>Loading shared alliance data…</span>
      </div>
    );
  if (!cloud.entered)
    return (
      <AccessScreen
        hasData={cloud.hasData}
        submitting={cloud.submitting}
        error={cloud.error}
        locale={siteLocale}
        onLocaleChange={setSiteLocale}
        onLogin={login}
        onViewer={enterViewer}
      />
    );
  const officerPlayer = players.find((player) => player.id === officerPlayerId);
  if (canEdit && !officerPlayer)
    return (
      <OfficerIdentityScreen
        players={players}
        role={cloud.role}
        onSelect={selectOfficerPlayer}
        onLogout={logout}
      />
    );
  const signedIn = cloud.role !== "viewer",
    sessionLabel = signedIn
      ? `${canEdit && officerPlayer ? officerPlayer.name : cloud.label} · ${cloud.role.toUpperCase()}`
      : "Visitor · Public data";
  const loginUid = readAuth("kvi-cloud-user-uid") ?? "";
  const currentMember = signedIn
    ? players.find((player) => player.uid === loginUid || player.id === loginUid) ??
      players.find((player) => player.name === cloud.label) ??
      (canEdit ? officerPlayer : undefined) ??
      (loginUid || cloud.label !== "Visitor"
        ? { id: loginUid || cloud.label, uid: loginUid || undefined, name: cloud.label }
        : undefined)
    : undefined;
  return (
      <div className={`app-shell ${canEdit ? "" : "app-read-only"}`}>
        <header className="topbar">
          <button
            className="brand brand-home"
            type="button"
            onClick={() =>
              openModule(cloud.role === "viewer" ? "state" : "alliance")
            }
            aria-label="Go to KVI Planner home"
          >
            <div className="brand-mark">
              <Shield />
            </div>
            <div>
              <p>KVI · DARK WAR: SURVIVAL</p>
              <h1>Planner</h1>
            </div>
          </button>
          <nav className="app-nav">
            {PLANNER_MODULES.filter(
              (module) => cloud.role !== "viewer" || module.id === "state" || module.id === "battle-map",
            ).map((module) => {
              const Icon = module.icon;
              return (
                <button
                  key={module.id}
                  className={activeModule === module.id ? "active" : ""}
                  onClick={() => openModule(module.id)}
                  title={module.description}
                >
                  <Icon />
                  {module.label}
                </button>
              );
            })}
          </nav>
          <WorldClocks />
          <div className="navbar-session">
            <label className="site-language" title="Site and export language">
              <Languages />
              <NativeSelect aria-label="Site language" value={siteLocale} onChange={(event) => setSiteLocale(event.target.value as SiteLocale)}>
                {SITE_LOCALES.map((locale) => <option key={locale.value} value={locale.value}>{locale.label}</option>)}
              </NativeSelect>
            </label>
            {signedIn ? (
              <button className={`session-profile-button ${activeModule === "member-profile" ? "active" : ""}`} type="button" onClick={() => { setProfileUid(loginUid); setActiveModule("member-profile") }} title="Open my profile">
                <UserRound />
                {sessionLabel}
              </button>
            ) : (
              <Badge tone="muted"><Cloud />{sessionLabel}</Badge>
            )}
            {canEdit && activeModule === "alliance" && (
              <Button
                variant="secondary"
                onClick={() => setGameDataOpen((value) => !value)}
              >
                <Database />
                Game data
              </Button>
            )}
            <Button variant="secondary" onClick={logout}>
              {signedIn ? (
                <>
                  <LogOut />
                  Logout
                </>
              ) : (
                <>
                  <LogIn />
                  Sign in
                </>
              )}
            </Button>
          </div>
        </header>
        {(error || cloud.error) && (
          <div className="toast" role="alert">
            <span>{error || cloud.error}</span>
            <button
              onClick={() => {
                setError(null);
                setCloud((value) => ({ ...value, error: null }));
              }}
            >
              ×
            </button>
          </div>
        )}
        {activeModule === "member-profile" && signedIn ? (
          <MemberProfile token={cloud.token} currentUid={loginUid} initialUid={profileUid || loginUid} players={players} onBack={() => openModule("alliance")} />
        ) : activeModule === "battle-map" ? (
          <BattleMap canEdit={canEdit} currentMember={currentMember} locale={siteLocale} publicViewer={!signedIn} />
        ) : activeModule === "state" ? (
          <StateHub signedIn={signedIn} />
        ) : activeModule === "officer-notes" ? (
          <OfficerNotes
            canEdit={notesAccess.canEdit}
            canRequest={notesAccess.canRequest}
            author={`${officerPlayer?.name ?? cloud.label} (${cloud.role.toUpperCase()})`}
            token={cloud.token}
          />
        ) : (
          <AllianceHub
            canEdit={canEdit}
            signedIn={signedIn}
            onOpenMemberProfile={(uid) => { setProfileUid(uid); setActiveModule("member-profile") }}
            onEdit={(player) => canEdit && setEditor(player)}
            gameDataOpen={gameDataOpen}
            cloudSaveStatus={cloudSaveStatus}
            onGameDataOpenChange={setGameDataOpen}
          />
        )}
        <PlayerEditor
          open={canEdit && editor !== undefined}
          onOpenChange={(v) => !v && setEditor(undefined)}
          player={editor ?? null}
          onSave={savePlayer}
        />
      </div>
  );
}

function OfficerIdentityScreen({
  players,
  role,
  onSelect,
  onLogout,
}: {
  players: Player[];
  role: CloudRole;
  onSelect: (playerId: string) => void;
  onLogout: () => void;
}) {
  const [selected, setSelected] = useState("");
  const sorted = [...players].sort((a, b) => a.name.localeCompare(b.name));
  const player = players.find((item) => item.id === selected);
  return (
    <main className="access-screen">
      <section className="access-card officer-identity-card">
        <div className="brand-mark">
          <UserRoundCheck />
        </div>
        <p className="eyebrow">Officer identity · {role.toUpperCase()}</p>
        <h1>Select your player</h1>
        <p>
          Choose your own in-game name from the alliance roster. This name will
          identify your changes and officer notes.
        </p>
        <label>
          Alliance member
          <NativeSelect
            autoFocus
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">Select your player…</option>
            {sorted.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} · {formatPower(member.totalPower)}
              </option>
            ))}
          </NativeSelect>
        </label>
        {player && (
          <div className="identity-preview">
            <UserRoundCheck />
            <span>
              <strong>{player.name}</strong>
              <small>
                {formatPower(player.totalPower)} · {role.toUpperCase()}
              </small>
            </span>
          </div>
        )}
        <Button disabled={!selected} onClick={() => onSelect(selected)}>
          Continue as {player?.name ?? "officer"}
        </Button>
        <Button variant="secondary" onClick={onLogout}>
          Back to login
        </Button>
        {!players.length && (
          <small>
            No alliance members are available. Add members to the shared roster
            before selecting an officer identity.
          </small>
        )}
        <div className="access-security">
          <Shield />
          <span>
            The selected name is used for attribution only. Editing permission
            still comes from your verified User ID.
          </span>
        </div>
      </section>
    </main>
  );
}
function AccessScreen({
  hasData,
  submitting,
  error,
  locale,
  onLocaleChange,
  onLogin,
  onViewer,
}: {
  hasData: boolean;
  submitting: boolean;
  error: string | null;
  locale: SiteLocale;
  onLocaleChange: (locale: SiteLocale) => void;
  onLogin: (uid: string, remember: boolean) => Promise<void>;
  onViewer: () => void;
}) {
  const [uid, setUid] = useState(() => readAuth("kvi-cloud-user-uid") ?? "");
  const [remember, setRemember] = useState(
    () => readAuth("kvi-cloud-remember") !== "false",
  );
  return (
    <main className="access-screen">
      <section className="access-card">
        <label className="site-language access-language" title="Site and export language">
          <Languages />
          <NativeSelect aria-label="Site language" value={locale} onChange={(event) => onLocaleChange(event.target.value as SiteLocale)}>
            {SITE_LOCALES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </NativeSelect>
        </label>
        <div className="brand-mark">
          <Shield />
        </div>
        <p className="eyebrow">KVI · DARK WAR: SURVIVAL</p>
        <h1>Alliance War Room</h1>
        <p>
          Alliance members can sign in with their in-game User ID. R4 and R5 can
          edit shared plans; R1–R3 receive read-only access.
        </p>
        <label>
          User ID
          <Input
            autoFocus
            inputMode="numeric"
            value={uid}
            onChange={(event) => setUid(event.target.value.replace(/\D/g, ""))}
            placeholder="Enter your User ID"
          />
        </label>
        <label className="access-remember">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          <span>
            <strong>Remember me</strong>
            <small>Keep this account signed in on this browser.</small>
          </span>
        </label>
        {error && <div className="access-error">{error}</div>}
        <Button
          disabled={submitting || uid.length < 8}
          onClick={() => void onLogin(uid, remember)}
        >
          <LogIn />
          {submitting ? "Signing in…" : "Alliance member login"}
        </Button>
        <Button
          variant="secondary"
          disabled={submitting}
          onClick={onViewer}
        >
          Visitor login
        </Button>
        {!hasData && (
          <small>
            State data has not been published yet. The Season 1 Game Map is
            still available.
          </small>
        )}
        <div className="access-security">
          <Shield />
          <span>
            Your User ID is used only to verify current alliance membership and
            rank. External visitors can access read-only data only.
          </span>
        </div>
      </section>
    </main>
  );
}
