import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type {
  EvidenceRecordItem,
  IncidentCategoryRecord,
  IncidentDetailRecord,
  IncidentStatusHistoryRecord,
} from '@trinetra/api-client';
import { MobileAuthProvider, useMobileAuth } from './auth/MobileAuthContext';
import { LoginScreen } from './screens/LoginScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { IncidentsScreen, IncidentDetailScreen } from './screens/IncidentsScreens';
import { ReportIncidentScreen } from './screens/ReportIncidentScreen';
import { FieldObservationScreen } from './screens/FieldObservationScreen';
import { EvidenceScreen, ProfileScreen } from './screens/EvidenceAndProfileScreens';
import { SyncDashboardScreen } from './screens/SyncDashboardScreen';
import type { QueuedSubmissionSummary, SyncDashboardSnapshot } from './repositories/FieldRepository';
import type { SyncRunSummary } from './offline/syncEngine';
import { FIELD_THEME } from './theme/tokens';

export type MobileTabId = 'Home' | 'Incidents' | 'Report' | 'Evidence' | 'Sync' | 'Profile';

function AuthenticatedFieldApp() {
  const { user, repository, canSubmitFieldReports, signOut } = useMobileAuth();
  const [activeTab, setActiveTab] = useState<MobileTabId>('Home');
  const [observing, setObserving] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);

  const [incidents, setIncidents] = useState<IncidentDetailRecord[]>([]);
  const [categories, setCategories] = useState<IncidentCategoryRecord[]>([]);
  const [evidence, setEvidence] = useState<EvidenceRecordItem[]>([]);
  const [pending, setPending] = useState<QueuedSubmissionSummary[]>([]);
  const [syncSnapshot, setSyncSnapshot] = useState<SyncDashboardSnapshot | null>(null);
  const [lastSyncRun, setLastSyncRun] = useState<SyncRunSummary | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailData, setDetailData] = useState<{
    incident: IncidentDetailRecord;
    history: IncidentStatusHistoryRecord[];
    evidence: EvidenceRecordItem[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!repository) return;
    setLoading(true);
    setError(null);
    try {
      const [catList, pendList, snap] = await Promise.all([
        repository.getCategories(),
        repository.getPendingSubmissions(),
        repository.getSyncDashboardSnapshot(),
      ]);
      setCategories(catList);
      setPending(pendList);
      setSyncSnapshot(snap);

      const [incList, evList] = await Promise.all([
        repository.getAssignedOrAccessibleIncidents(),
        repository.getEvidenceList(),
      ]);
      setIncidents(incList);
      setEvidence(evList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offline mode: showing cached local data');
    } finally {
      setLoading(false);
    }
  }, [repository]);

  const handleSyncNow = useCallback(async () => {
    if (!repository || syncing) return;
    setSyncing(true);
    const summary = await repository.triggerSync();
    setLastSyncRun(summary);
    await loadData();
    setSyncing(false);
  }, [repository, syncing, loadData]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Trigger sync when connectivity returns or app resumes to foreground
  useEffect(() => {
    const unsubNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected);
      setIsConnected(online);
      if (online) void handleSyncNow();
    });

    const subApp = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void handleSyncNow();
    });

    return () => {
      unsubNet();
      subApp.remove();
    };
  }, [handleSyncNow]);

  useEffect(() => {
    if (!repository || !selectedIncidentId) {
      setDetailData(null);
      return;
    }
    setDetailLoading(true);
    void repository
      .getIncidentById(selectedIncidentId)
      .then((res) => setDetailData(res))
      .catch(() => setDetailData(null))
      .finally(() => setDetailLoading(false));
  }, [repository, selectedIncidentId]);

  if (!user || !repository) return null;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <Text style={styles.topTitle}>TRINETRA FIELD</Text>
        <Text style={styles.topSub}>{activeTab}</Text>
      </View>

      <View style={styles.body}>
        {observing ? (
          <FieldObservationScreen
            officerId={user.userId}
            onSaveObservation={async (draft) => {
              const saved = await repository.submitFieldObservation(draft, user.userId);
              setPending(await repository.getPendingSubmissions());
              return saved;
            }}
            onBack={() => setObserving(false)}
          />
        ) : selectedIncidentId ? (
          <IncidentDetailScreen
            incident={detailData?.incident ?? null}
            history={detailData?.history ?? []}
            evidence={detailData?.evidence ?? []}
            loading={detailLoading}
            onBack={() => setSelectedIncidentId(null)}
          />
        ) : (
          <>
            {activeTab === 'Home' && (
              <DashboardScreen
                user={user}
                incidents={incidents}
                pending={pending}
                loading={loading}
                error={error}
                connectivityLabel={isConnected && !error ? 'Online' : 'Offline'}
                canReport={canSubmitFieldReports}
                onRefresh={() => void loadData()}
                onQuickReport={() => setActiveTab('Report')}
                onOpenObservation={() => setObserving(true)}
                onOpenIncident={(id) => setSelectedIncidentId(id)}
              />
            )}
            {activeTab === 'Incidents' && (
              <IncidentsScreen
                incidents={incidents}
                loading={loading}
                error={error}
                onRefresh={() => void loadData()}
                onSelectIncident={(id) => setSelectedIncidentId(id)}
              />
            )}
            {activeTab === 'Report' && (
              <ReportIncidentScreen
                categories={categories}
                canReport={canSubmitFieldReports}
                reporterName={user.fullName}
                onLookupAdmin={(lon, lat) => repository.lookupAdminByCoordinates(lon, lat)}
                onSubmitDraft={async (draft, clientUuid, meta) => {
                  await repository.submitIncident(draft, user.userId, clientUuid, meta);
                  await loadData();
                }}
                onUploadAttachment={async (incidentId, att, loc) => {
                  await repository.uploadMediaAttachment(incidentId, att, user.userId, loc);
                  await loadData();
                }}
                onOpenCreatedIncident={(id) => {
                  setActiveTab('Incidents');
                  setSelectedIncidentId(id);
                }}
              />
            )}
            {activeTab === 'Evidence' && (
              <EvidenceScreen
                evidence={evidence}
                pending={pending}
                loading={loading}
                error={error}
                onRefresh={() => void loadData()}
              />
            )}
            {activeTab === 'Sync' && (
              <SyncDashboardScreen
                isConnected={isConnected}
                snapshot={syncSnapshot}
                syncing={syncing}
                lastRun={lastSyncRun}
                onSyncNow={() => void handleSyncNow()}
                onRefresh={() => void loadData()}
                onOpenIncident={(id) => setSelectedIncidentId(id)}
              />
            )}
            {activeTab === 'Profile' && <ProfileScreen user={user} onSignOut={signOut} />}
          </>
        )}
      </View>

      <View style={styles.tabBar}>
        {(['Home', 'Incidents', 'Report', 'Evidence', 'Sync', 'Profile'] as MobileTabId[]).map((tab) => {
          const active = activeTab === tab && !observing && !selectedIncidentId;
          return (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                setObserving(false);
                setSelectedIncidentId(null);
                setActiveTab(tab);
              }}
              style={styles.tabItem}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

function MobileAuthGate() {
  const { status, authError, signIn } = useMobileAuth();
  if (status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={FIELD_THEME.primary} />
        <Text style={styles.loadingText}>Restoring officer session...</Text>
      </View>
    );
  }
  if (status === 'config_error' || status === 'unauthenticated') {
    return <LoginScreen initialError={authError} onSignIn={signIn} />;
  }
  return <AuthenticatedFieldApp />;
}

export default function App() {
  return (
    <MobileAuthProvider>
      <MobileAuthGate />
    </MobileAuthProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: FIELD_THEME.bg },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: FIELD_THEME.surface,
    borderBottomColor: FIELD_THEME.border,
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  topTitle: { color: '#38bdf8', fontSize: 15, fontWeight: '700', letterSpacing: 1 },
  topSub: { color: FIELD_THEME.textMuted, fontSize: 13, fontWeight: '600' },
  body: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: FIELD_THEME.surface,
    borderTopColor: FIELD_THEME.border,
    borderTopWidth: 1,
    paddingVertical: 8,
  },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  tabText: { color: FIELD_THEME.textMuted, fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#38bdf8' },
  center: { flex: 1, backgroundColor: FIELD_THEME.bg, justifyContent: 'center', alignItems: 'center', gap: 10 },
  loadingText: { color: FIELD_THEME.textMuted, fontSize: 13 },
});
