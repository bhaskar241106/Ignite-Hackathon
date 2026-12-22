import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SyncDashboardSnapshot } from '../repositories/FieldRepository';
import type { SyncRunSummary } from '../offline/syncEngine';
import { FIELD_THEME } from '../theme/tokens';

export interface SyncDashboardScreenProps {
  isConnected: boolean;
  snapshot: SyncDashboardSnapshot | null;
  syncing: boolean;
  lastRun: SyncRunSummary | null;
  onSyncNow: () => void;
  onRefresh: () => void;
  onOpenIncident: (incidentId: string) => void;
}

export function SyncDashboardScreen({
  isConnected,
  snapshot,
  syncing,
  lastRun,
  onSyncNow,
  onRefresh,
  onOpenIncident,
}: SyncDashboardScreenProps) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.title}>Offline & Synchronisation</Text>
            <Text style={styles.muted}>
              Connectivity: {isConnected ? 'Online' : 'Offline (Local SQLite Active)'}
            </Text>
            <Text style={styles.muted}>
              Last Sync:{' '}
              {snapshot?.lastSuccessfulSync
                ? new Date(snapshot.lastSuccessfulSync).toLocaleString()
                : 'Never'}
            </Text>
          </View>
          <Pressable onPress={onRefresh}>
            <Text style={styles.link}>Refresh</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={syncing}
          onPress={onSyncNow}
          style={[styles.syncBtn, syncing && { opacity: 0.6 }]}
        >
          {syncing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.syncBtnText}>Sync Now / Retry Failed</Text>
          )}
        </Pressable>

        {lastRun && (
          <View style={styles.statusBox}>
            <Text style={styles.statusText}>
              {lastRun.outcome.toUpperCase()}: {lastRun.message}
            </Text>
          </View>
        )}
      </View>

      {snapshot && (
        <>
          <View style={styles.grid}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Pending Incidents</Text>
              <Text style={styles.statValue}>{snapshot.pendingIncidents}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Pending Observations</Text>
              <Text style={styles.statValue}>{snapshot.pendingObservations}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Pending Media</Text>
              <Text style={styles.statValue}>{snapshot.pendingMedia}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Synced</Text>
              <Text style={[styles.statValue, { color: '#4ade80' }]}>{snapshot.syncedCount}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Failed</Text>
              <Text style={[styles.statValue, { color: '#fb7185' }]}>{snapshot.failedCount}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Needs Attention</Text>
              <Text style={[styles.statValue, { color: '#fbbf24' }]}>
                {snapshot.needsAttentionCount}
              </Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>
            Failed & Attention Items ({snapshot.failedItems.length})
          </Text>
          {snapshot.failedItems.length === 0 ? (
            <Text style={styles.muted}>No failed or conflicted submissions.</Text>
          ) : (
            snapshot.failedItems.map((item) => (
              <View key={item.localId} style={styles.card}>
                <Text style={styles.itemTitle}>
                  [{item.kind.toUpperCase()}] {item.title}
                </Text>
                <Text style={styles.errorText}>
                  State: {item.syncState} {item.lastError ? `— ${item.lastError}` : ''}
                </Text>
                {item.kind === 'incident' && (
                  <Pressable onPress={() => onOpenIncident(item.localId)}>
                    <Text style={styles.link}>Open Incident</Text>
                  </Pressable>
                )}
              </View>
            ))
          )}

          {snapshot.conflicts.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>
                Preserved Conflicts ({snapshot.conflicts.length})
              </Text>
              {snapshot.conflicts.map((c) => (
                <View key={c.id} style={styles.card}>
                  <Text style={styles.itemTitle}>Incident {c.incident_id.slice(0, 8)}</Text>
                  <Text style={styles.errorText}>
                    Conflicting fields: {c.conflicting_fields} ({c.resolution_state})
                  </Text>
                </View>
              ))}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: FIELD_THEME.bg },
  content: { padding: 16, gap: 12 },
  card: {
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    gap: 8,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontSize: 17, fontWeight: '700', color: FIELD_THEME.text },
  itemTitle: { fontSize: 14, fontWeight: '700', color: FIELD_THEME.text },
  muted: { fontSize: 12, color: FIELD_THEME.textMuted, marginTop: 2 },
  link: { fontSize: 13, color: '#38bdf8', fontWeight: '600' },
  syncBtn: {
    backgroundColor: FIELD_THEME.primary,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  syncBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  statusBox: {
    backgroundColor: FIELD_THEME.surfaceAlt,
    borderRadius: 6,
    padding: 10,
  },
  statusText: { color: FIELD_THEME.text, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    width: '48%',
    backgroundColor: FIELD_THEME.surface,
    borderColor: FIELD_THEME.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  statLabel: { fontSize: 11, color: FIELD_THEME.textMuted },
  statValue: { fontSize: 20, fontWeight: '700', color: FIELD_THEME.text, marginTop: 4 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: FIELD_THEME.textMuted, textTransform: 'uppercase' },
  errorText: { color: '#fda4af', fontSize: 12 },
});
